"""
Catalogue local des cartes One Piece et de leurs prix.

Une passe par jour suffit pour chacune des deux sources : la liste des
cartes (collectors/onepiece_cards.py) et les prix Cardmarket
(collectors/cardmarket_files.py). Quelques fichiers en tout, jamais une
requete par carte.
"""
import logging
import re
import threading
from collections import defaultdict
from datetime import datetime, timedelta
from typing import Dict, List, Optional

from sqlalchemy import String, case, func, insert, nullslast, or_, update
from sqlalchemy.orm import Session, joinedload

from app.collectors.cardmarket_files import CardmarketFiles, match_products, price_values
from app.collectors.onepiece_cards import COLORS, CardListClient, slugify
from app.matching.onepiece import find_codes, find_set_code, find_version, plain
from app.models import AppSettings, CatalogCard, CatalogSet
from app.services import profitability

logger = logging.getLogger(__name__)

_cards_client = CardListClient()
_prices_client = CardmarketFiles()

CARDS_MAX_AGE = timedelta(hours=24)
PRICES_MAX_AGE = timedelta(hours=12)
# A augmenter quand les regles de lecture ou de rapprochement changent : le
# prochain demarrage relit tout, au lieu de garder les anciens prix un jour.
_RULES = 4
CARDS_KEY, PRICES_KEY = f"onepiece_cards_at_{_RULES}", f"onepiece_prices_at_{_RULES}"

SEARCH_LIMIT = 60
FAMILIES = ("booster", "extra", "deck", "promo")

VERSION_LABELS = {
    "normale": "Normale", "reedition": "Réédition", "alternative": "Alternative", "speciale": "SP",
    "tresor": "Treasure Rare", "wanted": "Wanted", "manga": "Manga", "manga_rouge": "Manga rouge",
}
RARITY_LABELS = {
    "C": "Commune", "UC": "Peu commune", "R": "Rare", "SR": "Super Rare", "SEC": "Secrète",
    "L": "Leader", "SP": "Spéciale", "TR": "Treasure Rare", "P": "Promo",
}
RARE_VERSIONS = {"alternative", "speciale", "tresor", "wanted", "manga", "manga_rouge"}
# Une « belle carte » : version speciale, secrete, ou simplement chere.
RARE_PRICE = 10.0


def is_rare(card: CatalogCard) -> bool:
    return (
        card.version in RARE_VERSIONS or card.rarity in ("SEC", "SP", "TR")
        or (card.price_eur or 0) >= RARE_PRICE
    )


def card_label(card: CatalogCard) -> str:
    """« OP09-093 Manga » : ce qui distingue deux cartes du meme nom."""
    return card.code if card.version == "normale" else f"{card.code} {VERSION_LABELS[card.version]}"


# --------------------------------------------------------------------------
# Synchronisation
# --------------------------------------------------------------------------

def _is_due(db: Session, key: str, max_age: timedelta) -> bool:
    row = db.get(AppSettings, key)
    if row is None:
        return True
    return datetime.utcnow() - datetime.fromisoformat(str(row.value)) > max_age


def _mark_done(db: Session, key: str) -> None:
    db.merge(AppSettings(key=key, value=datetime.utcnow().isoformat()))


def _upsert(db: Session, model, rows: List[dict], columns: List[str]) -> int:
    """Insere les nouveautes et ne met a jour que ce qui a change : ecrire
    cinq mille lignes identiques chaque jour userait la base pour rien."""
    known = {
        row[0]: tuple(row[1:])
        for row in db.query(model.id, *(getattr(model, c) for c in columns))
    }
    new, changed = [], []
    for row in rows:
        values = tuple(row[c] for c in columns)
        if row["id"] not in known:
            new.append(row)
        elif known[row["id"]] != values:
            changed.append({"id": row["id"], **dict(zip(columns, values))})
    if new:
        db.execute(insert(model), new)
    if changed:
        db.execute(update(model), changed)
    return len(new)


_SET_COLUMNS = ["code", "name", "family", "number", "language", "position", "count_total", "count_base"]
_CARD_COLUMNS = [
    "set_id", "code", "number", "rank", "name", "character", "search", "image", "rarity",
    "version", "category", "colors", "types", "cost", "power",
]
_PRICE_COLUMNS = [
    "product_id", "price_eur", "trend_eur", "price_low_eur", "avg7_eur", "avg30_eur",
    "price_asia_eur",
]


def refresh_cards(db: Session, client=None) -> Optional[int]:
    """Met a jour la liste des cartes. Rend le nombre de nouvelles, ou None
    si la source n'a pas repondu."""
    data = (client or _cards_client).fetch()
    if data is None:
        return None
    total, base = defaultdict(int), defaultdict(int)
    for card in data["cards"]:
        total[card["set_id"]] += 1
        base[card["set_id"]] += card["version"] not in RARE_VERSIONS
    sets = [
        {
            **row,
            "position": FAMILIES.index(row["family"]) * 1000 + 999 - row["number"],
            "count_total": total[row["id"]], "count_base": base[row["id"]],
        }
        for row in data["sets"]
    ]
    _upsert(db, CatalogSet, sets, _SET_COLUMNS)
    db.flush()
    added = _upsert(db, CatalogCard, data["cards"], _CARD_COLUMNS)
    _mark_done(db, CARDS_KEY)
    db.commit()
    logger.info("Catalogue : %d cartes dont %d nouvelles", len(data["cards"]), added)
    return added


def refresh_prices(db: Session, client=None) -> Optional[int]:
    """Met a jour les prix. Rend le nombre de cartes cotees, ou None si
    Cardmarket n'a pas repondu."""
    files = (client or _prices_client).fetch()
    if files is None:
        return None
    columns = ("id", "set_id", "code", "rank", "version")
    cards = [
        dict(zip(columns, row))
        for row in db.query(*(getattr(CatalogCard, c) for c in columns))
    ]
    matches, sealed = match_products(cards, files)
    _upsert(db, CatalogSet, [{"id": set_id, "sealed": found} for set_id, found in sealed.items()], ["sealed"])
    # Un prix absent aujourd'hui garde le dernier connu : une absence
    # passagere ne doit pas faire fondre la valeur de la collection.
    known = {
        row[0]: dict(zip(_PRICE_COLUMNS, row[1:]))
        for row in db.query(CatalogCard.id, *(getattr(CatalogCard, c) for c in _PRICE_COLUMNS))
    }
    rows = []
    for card_id, match in matches.items():
        old, new = known[card_id], price_values(match, files["prices"])
        # Des ventes mais pas de prix retenu : la cote est perimee, on l'efface.
        outdated = not new["price_eur"] and any(new[c] for c in ("trend_eur", "avg7_eur", "avg30_eur"))
        if not new["price_eur"] and not outdated:
            new = {**old, "price_asia_eur": new["price_asia_eur"]}
        if not new["price_asia_eur"]:
            new["price_asia_eur"] = old["price_asia_eur"]
        if new["price_eur"] or new["price_asia_eur"] or outdated:
            rows.append({"id": card_id, **new})
    _upsert(db, CatalogCard, rows, _PRICE_COLUMNS)
    # Une carte rattachee a une autre fiche change de prix sans que le marche
    # ait bouge : son point de comparaison repart de zero, sans alerte.
    rematched = [
        {"id": row["id"], "alert_price_eur": None} for row in rows
        if known[row["id"]]["product_id"] not in (None, row["product_id"])
    ]
    if rematched:
        db.execute(update(CatalogCard), rematched)
    _upsert(db, CatalogSet, profitability.all_sets(db), ["profit"])
    _mark_done(db, PRICES_KEY)
    db.commit()
    logger.info("Cardmarket : %d cartes cotees sur %d", len(rows), len(cards))
    return len(rows)


# Le bouton « Actualiser » et la tache de fond ne telechargent pas en double.
_sync_lock = threading.Lock()
MIN_REFRESH_GAP = timedelta(minutes=10)


def refresh_prices_now(db: Session, client=None) -> Optional[int]:
    """
    A la demande : relit les prix sans attendre l'echeance. Rend le nombre de
    prix qui ont change, ou None si Cardmarket n'a pas repondu. Les fichiers ne
    changent qu'une fois par jour : deux demandes rapprochees n'en font qu'une.
    """
    with _sync_lock:
        db.rollback()   # relire ce qu'un passage precedent vient d'enregistrer
        if not _is_due(db, PRICES_KEY, MIN_REFRESH_GAP):
            return 0
        before = dict(db.query(CatalogCard.id, CatalogCard.price_eur).tuples())
        if refresh_prices(db, client) is None:
            return None
        return sum(before.get(card_id) != price for card_id, price in db.query(CatalogCard.id, CatalogCard.price_eur))


def run_catalog_sync(db: Session, cards_client=None, prices_client=None) -> dict:
    """Un passage de la tache de fond. Ne telecharge que ce qui a vieilli."""
    done = {"cards": None, "prices": None}
    with _sync_lock:
        if _is_due(db, CARDS_KEY, CARDS_MAX_AGE):
            done["cards"] = refresh_cards(db, cards_client)
        # De nouvelles cartes attendent leur prix : on n'attend pas l'echeance.
        if done["cards"] or _is_due(db, PRICES_KEY, PRICES_MAX_AGE):
            done["prices"] = refresh_prices(db, prices_client)
    return done


def prices_at(db: Session) -> Optional[str]:
    """Derniere lecture des prix."""
    row = db.get(AppSettings, PRICES_KEY)
    return row.value if row else None


# --------------------------------------------------------------------------
# Lecture
# --------------------------------------------------------------------------

def set_order(card: CatalogCard) -> tuple:
    """Ordre d'un classeur : extension recente d'abord, puis numeros."""
    return (card.set.position, *in_set_order(card))


def in_set_order(card: CatalogCard) -> tuple:
    # Dans un booster, les cartes d'autres extensions (SP, reeditions) suivent.
    own = (card.set.code or "").split("+")
    prefix = card.code.split("-")[0]
    return (own.index(prefix) if prefix in own else len(own), prefix, card.number, card.rank)


def set_to_dict(row: CatalogSet) -> dict:
    return {
        "id": row.id, "code": row.code, "name": row.name, "family": row.family,
        "language": row.language, "count_total": row.count_total, "count_base": row.count_base,
    }


def set_ref(card_set: CatalogSet) -> dict:
    """L'extension telle que chaque carte la porte."""
    return {key: getattr(card_set, key) for key in ("id", "code", "name", "language", "position")}


def card_to_dict(card: CatalogCard) -> dict:
    trend = None
    if card.price_eur is not None and card.avg30_eur:
        trend = round(100 * (card.price_eur - card.avg30_eur) / card.avg30_eur, 1)
    return {
        "id": card.id,
        "code": card.code,
        "name": card.name,
        "character": card.character,
        "image": card.image,
        "rarity": card.rarity,
        "version": card.version,
        "category": card.category,
        "colors": card.colors,
        "types": card.types,
        "cost": card.cost,
        "power": card.power,
        "rare": is_rare(card),
        "price_eur": card.price_eur,
        "price_low_eur": card.price_low_eur,
        "avg7_eur": card.avg7_eur,
        "avg30_eur": card.avg30_eur,
        "price_asia_eur": card.price_asia_eur,
        "trend_30d_percent": trend,
        "product_id": card.product_id,
        "set": set_ref(card.set),
    }


def set_covers(db: Session) -> Dict[str, str]:
    """Image de la carte la plus chere de chaque extension."""
    ranked = db.query(
        CatalogCard.set_id, CatalogCard.image,
        func.row_number().over(
            partition_by=CatalogCard.set_id,
            order_by=(nullslast(CatalogCard.price_eur.desc()), CatalogCard.number),
        ).label("place"),
    ).subquery()
    return {row[0]: row[1] for row in db.query(ranked).filter(ranked.c.place == 1)}


def versions_of(db: Session, codes: List[str]) -> Dict[str, List[CatalogCard]]:
    """Toutes les versions des codes donnes, en une requete."""
    out: Dict[str, List[CatalogCard]] = defaultdict(list)
    if codes:
        rows = (
            db.query(CatalogCard).options(joinedload(CatalogCard.set))
            .filter(CatalogCard.code.in_(codes))
        )
        for card in sorted(rows, key=lambda c: (c.set.language != "fr", c.version != "normale", c.set.position, c.rank)):
            out[card.code].append(card)
    return out


_COLOR_WORDS = {**{c: c for c in COLORS.values()}, **{k.lower(): v for k, v in COLORS.items()}}
_COLOR_WORDS.update({"verte": "vert", "bleue": "bleu", "violette": "violet", "noire": "noir"})
_RARITY_WORDS = {
    "sec": "SEC", "secrete": "SEC", "secret": "SEC", "sr": "SR", "uc": "UC", "leader": "L",
    "leaders": "L", "promo": "P",
}
_VERSION_WORDS = re.compile(
    r"\b(manga|comic|rouge manga|red|wanted|treasure|rare|tr|sp|alt|alter|alternat\w*|parallel\w*|aa|"
    r"reedition|reprint|art)\b"
)


# Surnoms et orthographes que le catalogue officiel n'emploie pas.
_ALIASES = (
    (re.compile(r"\b(barbe noire|blackbeard)\b"), "teach"),
    (re.compile(r"\b(barbe blanche|whitebeard)\b"), "newgate"),
    (re.compile(r"\bbig mom\b"), "linlin"),
    (re.compile(r"\bzorro\b"), "zoro"),
    (re.compile(r"\bpipo\b"), "usopp"),
    (re.compile(r"\bsandy\b"), "sanji"),
    (re.compile(r"\bdoffy\b"), "doflamingo"),
    (re.compile(r"\bgear \d\w*\b"), " "),
)


def official_names(text: str) -> str:
    """Texte simplifie, surnoms remplaces par les noms du catalogue."""
    text = plain(text)
    for pattern, name in _ALIASES:
        text = pattern.sub(name, text)
    return text


def search_cards(db: Session, query: str, limit: int = SEARCH_LIMIT) -> List[CatalogCard]:
    """
    Recherche dans tout le catalogue : « OP05-119 », « luffy manga »,
    « nami op09 », « leader rouge », « 119 ».
    """
    base = db.query(CatalogCard).join(CatalogSet).options(joinedload(CatalogCard.set))
    order = [nullslast(CatalogCard.price_eur.desc()), CatalogSet.position, CatalogCard.number]
    filters = []

    codes = find_codes(query)
    if codes:
        filters.append(CatalogCard.code.in_(codes))
        order.insert(0, case((CatalogCard.version == "normale", 0), else_=1))
        text = ""
    else:
        text = official_names(query)
        set_code = find_set_code(query)
        if set_code:
            filters.append(or_(
                CatalogCard.code.startswith(f"{set_code}-"), CatalogSet.code == set_code,
            ))
            text = re.sub(r"\b(op|st|eb|prb) ?\d{1,2}\b", " ", text)

    version = find_version(query)
    if version:
        accepted = {"speciale": ["speciale"], "manga": ["manga", "manga_rouge"]}.get(version, [version])
        filters.append(CatalogCard.version.in_(accepted))
        text = _VERSION_WORDS.sub(" ", text)

    for word in text.split():
        if word in _COLOR_WORDS:
            # La couleur est stockee en JSON : on filtre sur son texte.
            filters.append(func.lower(CatalogCard.colors.cast(String)).contains(_COLOR_WORDS[word]))
        elif word in _RARITY_WORDS:
            filters.append(CatalogCard.rarity == _RARITY_WORDS[word])
        elif word.isdigit():
            filters.append(CatalogCard.number == int(word))
        else:
            filters.append(CatalogCard.search.contains(word))
    if not filters:
        return []
    exact = slugify(text)
    if exact:   # « ace » : Portgas D. Ace avant Place forte
        order.insert(0, case((CatalogCard.search.contains(f"-{exact}-"), 0), else_=1))
    return base.filter(*filters).order_by(*order).limit(limit).all()


def catalog_status(db: Session) -> dict:
    return {
        "sets": db.query(CatalogSet).count(),
        "cards": db.query(CatalogCard).count(),
        "cards_priced": db.query(CatalogCard).filter(CatalogCard.price_eur.isnot(None)).count(),
        "prices_at": prices_at(db),
    }
