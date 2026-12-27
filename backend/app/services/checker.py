"""
« Elle vaut combien, cette annonce ? » : lit un lien ou un titre partage
depuis Vinted et retrouve la carte.

Rien n'est demande a Vinted : tout vient du texte recu et de l'adresse de
l'annonce, qui contient son titre. Cela marche donc meme quand Vinted refuse
le serveur. Sans code imprime, on propose des cartes au lieu d'en deviner une.
"""
import re
from typing import List, Optional
from urllib.parse import unquote

from sqlalchemy.orm import Session

from app.matching.onepiece import accepted_versions, find_codes, find_version, looks_fake, looks_like_lot, plain
from app.models import CatalogCard
from app.services import binders
from app.services.catalog import official_names, search_cards, versions_of
from app.services.collection import with_ownership

_URL = re.compile(r"https?://[^\s<>\"]+")
_ITEM = re.compile(r"/items/\d+-?([^/?#]*)")
_PRICE = re.compile(r"(\d{1,5}(?:[ .]\d{3})*(?:[.,]\d{1,2})?)\s?(?:€|eur\b)", re.IGNORECASE)
_SHOWN = 24

# Mots des noms du catalogue qui, dans un titre d'annonce, veulent dire autre
# chose que le personnage.
_NOT_A_NAME = {
    "carte", "cartes", "one", "piece", "card", "cards", "game", "vinted", "les", "des", "the", "and", "avec",
    "bon", "neuf", "etat", "rare", "super", "roi", "king", "red", "black", "art", "sur",
}
_JAPANESE = re.compile(r"\b(jap|jp|jpn|japonais\w*|japanese|japan)\b")
_CHINESE = re.compile(r"\b(chinois\w*|chinese|cn)\b")


def _address(text: str) -> tuple:
    """(adresse de l'annonce, titre lu dedans)."""
    for url in _URL.findall(text):
        item = _ITEM.search(url)
        if item:
            return url.split("?")[0], unquote(item[1]).replace("-", " ")
    urls = _URL.findall(text)
    return (urls[0], unquote(urls[0]).replace("-", " ")) if urls else (None, "")


def _price(text: str) -> Optional[float]:
    found = _PRICE.search(text)
    if not found:
        return None
    raw = found[1].replace(" ", "")
    if re.fullmatch(r"\d{1,3}(\.\d{3})+", raw):   # « 1.200 € »
        raw = raw.replace(".", "")
    return float(raw.replace(",", "."))


def _by_name(db: Session, title: str) -> List[CatalogCard]:
    known = {
        word for (search,) in db.query(CatalogCard.search).filter(CatalogCard.character.isnot(None)).distinct()
        for word in search.split("-")
    }
    names = [w for w in official_names(title).split() if len(w) > 2 and w in known and w not in _NOT_A_NAME]
    if not names:
        return []
    version = find_version(title)
    hint = {"speciale": "sp", "manga_rouge": "red manga", "tresor": "treasure"}.get(version, version or "")
    query = " ".join(dict.fromkeys(names))
    return search_cards(db, f"{query} {hint}", _SHOWN) or search_cards(db, query, _SHOWN)


def check(db: Session, text: str) -> dict:
    url, address_title = _address(text)
    typed = _URL.sub(" ", text).strip()
    # Le texte partage contient souvent une formule de Vinted : le titre de
    # l'adresse le complete, il ne le remplace pas.
    title = f"{typed} {address_title}".strip()

    codes = find_codes(title)
    version = find_version(title)
    certain = False
    if len(codes) == 1:
        found = versions_of(db, codes)[codes[0]]
        wanted = accepted_versions(version)
        exact = [c for c in found if c.version in wanted]
        # Les versions annoncees d'abord : le reste suit, au cas ou.
        cards = exact + [c for c in found if c not in exact]
        certain = len(exact) == 1 and (version is not None or len(found) == 1)
    elif codes:
        found = versions_of(db, codes)
        cards = [card for code in codes for card in found[code]][:_SHOWN]
    else:
        cards = _by_name(db, title)

    return {
        "url": url,
        "title": typed or address_title,
        "asked_eur": _price(typed),
        "codes": codes,
        "version": version,
        "certain": certain,
        "fake": looks_fake(title),
        "lot": looks_like_lot(title),
        "asian": bool(_JAPANESE.search(plain(title)) or _CHINESE.search(plain(title))),
        "cards": [
            {**card, "place": binders.place_of(db, card["id"]) if card["owned"] else None}
            for card in with_ownership(db, cards)
        ],
    }
