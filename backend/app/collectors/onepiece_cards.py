"""
Liste des cartes One Piece, lue dans « punk-records »
(https://github.com/buhbbl/punk-records), une copie versionnee du catalogue
officiel de Bandai, mise a jour a chaque sortie.

Deux particularites de ce catalogue :
- le francais n'existe qu'a partir de l'OP-09 : les extensions plus anciennes
  sont donc prises en anglais ;
- le suffixe des versions alternatives (`_p1`, `_p2`) n'a pas le meme sens
  d'une langue a l'autre. OP05-119_p1 est une reedition en francais mais la
  premiere version alternative en anglais. Les identifiants anglais portent
  donc le prefixe `en-`.
"""
import html
import logging
import re
import unicodedata
from collections import defaultdict
from typing import Dict, List, Optional

import requests

logger = logging.getLogger(__name__)

BASE_URL = "https://raw.githubusercontent.com/buhbbl/punk-records/main"
USER_AGENT = "onepiece-collection/1.0 (usage personnel)"
TIMEOUT = 60

EDITIONS = (("fr", "french"), ("en", "english"))

CARD_CODE = re.compile(r"\b((?:OP|ST|EB|PRB)\d{2}-\d{3}|P-\d{3})\b")
_SUFFIX = re.compile(r"_([pr])(\d+)$")

RARITIES = {
    "Common": "C", "Uncommon": "UC", "Rare": "R", "SuperRare": "SR", "SecretRare": "SEC",
    "Leader": "L", "Special": "SP", "TreasureRare": "TR", "Promo": "P",
}
COLORS = {
    "Red": "rouge", "Green": "vert", "Blue": "bleu", "Purple": "violet", "Black": "noir",
    "Yellow": "jaune",
}
CATEGORIES = {"Leader": "leader", "Character": "personnage", "Event": "evenement", "Stage": "lieu"}

# Le catalogue officiel ne dit pas quelles versions alternatives sont des
# « manga » (fond en planches). Liste etablie en regardant les images.
MANGA = {
    "en-EB01-006_p2", "en-OP01-120_p2", "en-OP02-013_p2", "en-OP03-122_p2", "en-OP04-083_p2",
    "en-OP05-069_p2", "en-OP05-074_p2", "en-OP05-119_p2", "en-OP06-118_p2", "en-OP07-051_p2",
    "en-OP08-118_p2", "OP09-004_p2", "OP09-051_p2", "OP09-093_p2", "OP09-118_p2", "OP09-119_p2",
    "OP10-119_p2", "OP11-118_p2", "OP12-118_p2", "OP13-118_p2", "OP13-119_p2", "OP13-120_p2",
    "OP14-119_p2", "OP15-118_p2", "OP16-063_p2", "OP16-065_p2", "OP16-073_p2", "OP17-005_p2",
    "OP17-022_p2", "OP17-062_p2", "OP17-079_p2", "OP17-112_p2", "OP17-118_p2", "OP18-031_p2",
    "OP18-060_p2", "OP18-065_p2", "EB02-061_p2", "EB03-061_p2", "EB04-044_p2", "EB05-010_p2",
    "EB05-014_p2",
    # Reeditions manga de « The Best » (PRB-01)
    "OP01-016_p1", "OP01-120_p3", "OP02-013_p1", "OP03-122_p1", "OP04-083_p1", "OP05-069_p1",
    "OP05-074_p3", "OP05-119_p4", "OP06-118_p1", "OP06-119_p3", "EB01-006_p1",
}
RED_MANGA = {"OP13-118_p3", "OP13-119_p3", "OP13-120_p3"}
WANTED = {"OP13-118_p4", "OP13-119_p4", "OP13-120_p4"}

# Le meme personnage sous un autre nom : un classeur « Roronoa Zoro » doit
# aussi accueillir Zorojuro.
SAME_CHARACTER = {
    "Luffytaro": "Monkey D. Luffy", "Zorojuro": "Roronoa Zoro", "O-Nami": "Nami",
    "Sniperking": "Usopp", "Miss Allsunday": "Nico Robin", "Miss Wednesday": "Nefertari Vivi",
    "Sanji Vinsmoke": "Sanji", "Chopperman": "Tony-Tony Chopper", "Brookichi": "Brook",
}

# Du plus courant au plus recherche.
VERSIONS = ("normale", "reedition", "alternative", "speciale", "tresor", "wanted", "manga", "manga_rouge")


def slugify(text: str) -> str:
    """« Boa Hancock » -> « boa-hancock », sans accents ni ponctuation."""
    plain = unicodedata.normalize("NFKD", text or "").encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", plain).strip("-")


_SMALL_WORDS = {
    "de", "du", "des", "la", "le", "les", "et", "sur", "au", "aux", "comme", "plus", "en", "dans",
    "of", "the", "in", "into", "a", "and",
}
_DECK_COLOR = re.compile(r"^((?:ROUGE|VERT|BLEU|VIOLET|NOIR|JAUNE)(?:/[A-Z]+)?) (.+)$")


def _readable(title: str) -> str:
    """« SUCCESSEURS DE LA MER D'AZUR » -> « Successeurs de la Mer d'Azur »."""
    if not title.isupper():
        return title
    words = []
    for word in title.lower().split():
        elided = re.match(r"([ld])'(.+)", word)
        if words and word in _SMALL_WORDS:
            words.append(word)
        elif elided:
            words.append((elided.group(1) if words else elided.group(1).upper()) + "'" + elided.group(2).capitalize())
        else:
            words.append(word.capitalize())
    return " ".join(words)


def suffix_order(card_id: str) -> tuple:
    """Ordre officiel des versions d'une meme carte : normale, _r1, _p1, _p2..."""
    found = _SUFFIX.search(card_id)
    if not found:
        return (0, 0)
    return (1 if found.group(1) == "r" else 2, int(found.group(2)))


def _pack_values(raw: dict, language: str) -> dict:
    """Code court, nom lisible et famille d'une extension."""
    parts = raw["title_parts"]
    label = html.unescape(parts.get("label") or "")
    title = html.unescape(parts.get("title") or raw["raw_title"]).strip(" -")
    code = label.replace("-EB", "+EB").replace("-", "") if re.match(r"(OP|ST|EB|PRB)-?\d", label) else None
    if code is None:
        promo = "promo" in (label + title).lower()
        name = "Cartes promo" if promo else "Autres produits"
        if language == "en":
            name += " (anglais)"
        return {
            "id": ("promo" if promo else "autres") + f"-{language}", "code": None, "name": name,
            "family": "promo", "number": 0,
        }
    family = {"OP": "booster", "EB": "extra", "PR": "extra", "ST": "deck"}[code[:2]]
    deck = _DECK_COLOR.match(title)
    name = f"{deck.group(2)} ({deck.group(1).lower()})" if deck else _readable(title)
    return {
        "id": code.lower().replace("+", "-"), "code": code, "name": name, "family": family,
        "number": int(re.search(r"\d+", code).group(0)),
    }


def _version(card_id: str, code: str, rarity: str, pack_code: Optional[str]) -> str:
    for version, ids in (("manga", MANGA), ("manga_rouge", RED_MANGA), ("wanted", WANTED)):
        if card_id in ids:
            return version
    if rarity == "SP":
        return "speciale"
    if rarity == "TR":
        return "tresor"
    if pack_code and code.split("-")[0] not in pack_code.split("+"):
        # Une carte d'une autre extension : simple reedition dans un deck ou
        # dans « The Best », version de collection a l'illustration refaite
        # dans un booster (les Leaders de l'EB-02 valent des centaines d'euros).
        return "alternative" if pack_code.startswith(("OP", "EB")) else "reedition"
    return "alternative" if "_" in card_id.replace("en-", "") else "normale"


def _mark_best_versions(cards: List[dict]) -> None:
    """
    « The Best » (PRB) reprend une meme carte jusqu'a quatre fois, dans un
    ordre constant : la reedition simple, la meme en brillant, l'illustration
    etendue a toute la carte, une illustration inedite. Les deux premieres
    valent quelques centimes, les suivantes sont de vraies alternatives. Les
    cartes rares en deux exemplaires sautent la version brillante. Regle
    etablie en comparant les images des deux premiers volumes.
    """
    groups = defaultdict(list)
    for card in cards:
        if card["set_id"].startswith("prb") and card["version"] == "reedition":
            groups[card["set_id"], card["code"]].append(card)
    for group in groups.values():
        group.sort(key=lambda card: card["rank"])
        plain = 1 if len(group) == 2 and group[0]["rarity"] in ("R", "SR", "SEC") else 2
        for card in group[plain:]:
            card["version"] = "alternative"


def _card_values(raw: dict, language: str, pack: dict) -> dict:
    prefix = "en-" if language == "en" else ""
    card_id = prefix + raw["card_id"]
    code = raw["card_id"].split("_")[0]
    rarity = RARITIES.get(raw["rarity"], raw["rarity"])
    return {
        "id": card_id,
        "set_id": pack["id"],
        "code": code,
        "number": int(code.rsplit("-", 1)[1]),
        "rank": suffix_order(raw["card_id"])[0] * 100 + suffix_order(raw["card_id"])[1],
        "name": html.unescape(raw["name"]).strip(),
        "rarity": rarity,
        "version": _version(card_id, code, rarity, pack["code"]),
        "category": CATEGORIES.get(raw["category"], raw["category"].lower()),
        "colors": [COLORS.get(c, c.lower()) for c in raw.get("colors") or []],
        "types": [html.unescape(t) for t in raw.get("types") or []],
        "cost": raw.get("cost"),
        "power": raw.get("power"),
        "image": f"{language}/{raw['card_id']}",
    }


def build_catalog(sources: Dict[str, dict]) -> dict:
    """
    Fusionne les editions : tout le francais, puis les extensions qui
    n'existent qu'en anglais. `sources` = {"fr": {"packs", "cards"}, "en": ...}.
    """
    sets: Dict[str, dict] = {}
    cards: List[dict] = []
    english_names = {
        c["card_id"].split("_")[0]: html.unescape(c["name"]) for c in sources["en"]["cards"].values()
    }
    french_names: Dict[str, str] = {}

    for language, _ in EDITIONS:
        source = sources[language]
        raw_packs = source["packs"]
        raw_packs = raw_packs if isinstance(raw_packs, list) else list(raw_packs.values())
        packs = {}
        for raw in raw_packs:
            pack = _pack_values(raw, language)
            if pack["id"] not in sets:
                sets[pack["id"]] = {**pack, "language": language}
                packs[raw["id"]] = pack
        for raw in source["cards"].values():
            pack = packs.get(raw["pack_id"])
            if pack is None:
                continue
            values = _card_values(raw, language, pack)
            english = english_names.get(values["code"], values["name"])
            if language == "fr":
                french_names.setdefault(slugify(english), values["name"])
            values["english_name"] = english
            cards.append(values)

    for card in cards:
        english = card.pop("english_name")
        # Un seul nom par personnage, quelle que soit l'edition : sans ca,
        # Baggy (francais) et Buggy (anglais) rempliraient deux classeurs.
        french = card["name"] if card["set_id"] and sets[card["set_id"]]["language"] == "fr" \
            else french_names.get(slugify(english), card["name"])
        is_person = card["category"] in ("leader", "personnage")
        card["character"] = SAME_CHARACTER.get(french, french) if is_person else None
        card["search"] = f"-{slugify(french)}-{slugify(english)}-{slugify(card['name'])}-"
    _mark_best_versions(cards)
    counts: Dict[str, int] = {}
    for card in cards:
        counts[card["set_id"]] = counts.get(card["set_id"], 0) + 1
    return {"sets": [s for s in sets.values() if counts.get(s["id"])], "cards": cards}


class CardListClient:
    def __init__(self, session: Optional[requests.Session] = None):
        self.session = session or requests.Session()
        self.session.headers["User-Agent"] = USER_AGENT

    def _json(self, path: str):
        response = self.session.get(f"{BASE_URL}/{path}", timeout=TIMEOUT)
        response.raise_for_status()
        return response.json()

    def fetch(self) -> Optional[dict]:
        """Catalogue complet, ou None si la source ne repond pas."""
        try:
            return build_catalog({
                language: {
                    "packs": self._json(f"{folder}/packs.json"),
                    "cards": self._json(f"{folder}/index/cards_by_id.json"),
                }
                for language, folder in EDITIONS
            })
        except (requests.RequestException, ValueError, KeyError) as exc:
            logger.error("Catalogue One Piece : telechargement echoue (%s)", exc)
            return None
