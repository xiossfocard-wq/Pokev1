"""
Catalogue local des cartes, construit depuis TCGdex.

Trois etages, du moins cher au plus cher :
1. la liste des extensions (une requete) ;
2. les cartes d'une extension (une requete par extension) ;
3. le prix d'une carte (une requete par CARTE).

Les deux premiers sont faits d'un bloc en tache de fond. Le troisieme est
etale : d'abord les cartes possedees ou recherchees, puis celles jamais vues,
puis les plus anciennes. Ouvrir une extension passe devant tout le monde.

Chaque prix obtenu alimente aussi `market_card_prices`, l'index dont se sert
le radar pour evaluer les annonces.
"""
import logging
import re
import threading
from datetime import datetime, timedelta
from typing import List, Optional

from sqlalchemy import and_, case, func, nullslast, or_, true
from sqlalchemy.orm import Session, joinedload

from app.collectors.tcgdex import DIGITAL_SERIES, TCGdexClient, card_number
from app.collectors.zebradex_prices import slugify_name
from app.config import settings
from app.database import SessionLocal
from app.models import (
    AppSettings, CatalogCard, CatalogSet, CollectionItem, MarketCardPrice, WishlistEntry,
)

logger = logging.getLogger(__name__)

_client = TCGdexClient()

SETS_MAX_AGE = timedelta(hours=24)
# Une extension recente recoit encore des cartes et des images ; une ancienne
# ne bouge plus guere.
RECENT_SET_DAYS = 120
RECENT_SET_MAX_AGE = timedelta(days=1)
OLD_SET_MAX_AGE = timedelta(days=60)

PRICE_MAX_AGE_OWNED = timedelta(hours=20)
PRICE_MAX_AGE_OPENED = timedelta(days=3)
PRICE_MAX_AGE_OTHERS = timedelta(days=7)
# Ecrire par paquets garde la connexion Neon vivante et conserve le travail
# deja fait si la passe est interrompue.
PRICE_CHUNK = 40

SEARCH_LIMIT = 60

_SETS_REFRESHED_KEY = "catalog_sets_refreshed_at"

# Un seul thread ecrit les cartes d'une extension a la fois : la tache de
# fond et l'ouverture d'une page peuvent viser la meme au meme moment.
_set_lock = threading.Lock()
_pricing_lock = threading.Lock()
_pricing_sets: set = set()

# Raretes TCGdex (francais, en slug) -> libelles anglais attendus par le radar.
_RADAR_RARITIES = {
    "commune": "Common",
    "peu-commune": "Uncommon",
    "rare": "Rare",
    "double-rare": "Double Rare",
    "ultra-rare": "Ultra Rare",
    "illustration-rare": "Illustration Rare",
    "illustration-speciale-rare": "Special Illustration Rare",
    "hyper-rare": "Hyper Rare",
    "chromatique-rare": "Shiny Rare",
    "chromatique-ultra-rare": "Shiny Ultra Rare",
}


# --------------------------------------------------------------------------
# Synchronisation
# --------------------------------------------------------------------------

def _sets_need_refresh(db: Session) -> bool:
    row = db.get(AppSettings, _SETS_REFRESHED_KEY)
    if row is None:
        return True
    try:
        return datetime.utcnow() - datetime.fromisoformat(str(row.value)) > SETS_MAX_AGE
    except ValueError:
        return True


def _apply_set(row: CatalogSet, values: dict) -> None:
    # La liste des extensions est moins detaillee que leur fiche : une valeur
    # absente ne doit pas effacer celle qu'on connait deja.
    for key, value in values.items():
        if key not in ("id", "cards") and value not in (None, ""):
            setattr(row, key, value)


def refresh_sets(db: Session, client: Optional[TCGdexClient] = None) -> int:
    """Met a jour la liste des extensions. Retourne le nombre de nouvelles."""
    sets = (client or _client).fetch_sets()
    if not sets:
        return 0
    known = {row.id: row for row in db.query(CatalogSet).all()}
    added = 0
    for values in sets:
        row = known.get(values["id"])
        if row is None:
            row = CatalogSet(id=values["id"], name=values["name"])
            db.add(row)
            added += 1
        _apply_set(row, values)
    db.merge(AppSettings(key=_SETS_REFRESHED_KEY, value=datetime.utcnow().isoformat()))
    db.commit()
    logger.info("Catalogue : %d extensions (%d nouvelles)", len(sets), added)
    return added


def sync_set(db: Session, set_id: str, client: Optional[TCGdexClient] = None) -> bool:
    """Telecharge les cartes d'une extension. Faux si TCGdex n'a pas repondu."""
    values = (client or _client).fetch_set(set_id)
    if values is None:
        return False
    with _set_lock:
        row = db.get(CatalogSet, set_id, populate_existing=True)
        if row is None:
            row = CatalogSet(id=set_id, name=values["name"])
            db.add(row)
        _apply_set(row, values)
        if row.series_id not in DIGITAL_SERIES:
            known = {c.id: c for c in db.query(CatalogCard).filter_by(set_id=set_id)}
            for card in values["cards"]:
                existing = known.get(card["id"])
                if existing is None:
                    db.add(CatalogCard(set_id=set_id, **card))
                    continue
                for key, value in card.items():
                    if value is not None:
                        setattr(existing, key, value)
        row.cards_synced_at = datetime.utcnow()
        db.commit()
    return True


def _set_is_stale(row: CatalogSet, now: datetime) -> bool:
    if row.cards_synced_at is None:
        return True
    recent_limit = (now.date() - timedelta(days=RECENT_SET_DAYS)).isoformat()
    recent = (row.release_date or "") >= recent_limit
    return now - row.cards_synced_at > (RECENT_SET_MAX_AGE if recent else OLD_SET_MAX_AGE)


def refresh_prices(db: Session, card_ids: List[str], client: Optional[TCGdexClient] = None) -> int:
    """Rafraichit le prix des cartes donnees. Retourne le nombre de reponses."""
    client = client or _client
    answered = 0
    for start in range(0, len(card_ids), PRICE_CHUNK):
        details = client.fetch_cards(card_ids[start:start + PRICE_CHUNK])
        if not details:
            break  # TCGdex ne repond plus : inutile d'insister sur le reste
        cards = (
            db.query(CatalogCard)
            .options(joinedload(CatalogCard.set))
            .filter(CatalogCard.id.in_(details))
            .all()
        )
        now = datetime.utcnow()
        for card in cards:
            for key, value in details[card.id].items():
                setattr(card, key, value)
            card.price_checked_at = now
        _feed_radar_index(db, cards)
        db.commit()
        answered += len(cards)
    return answered


def _feed_radar_index(db: Session, cards: List[CatalogCard]) -> None:
    """Reporte les prix dans l'index du radar, en remplacant la ligne
    ZebraDex de la meme carte quand elle existe."""
    priced = [c for c in cards if c.price_eur is not None and c.set.code]
    if not priced:
        return

    by_code, by_series = {}, {}
    rows = db.query(MarketCardPrice).filter(
        MarketCardPrice.name_slug.in_({c.name_slug for c in priced})
    )
    for row in rows:
        by_code[(row.card_code, row.name_slug)] = row
        by_series[(slugify_name(row.series_name or ""), row.name_slug, _code_number(row.card_code))] = row

    now = datetime.utcnow()
    for card in priced:
        code = f"{card.set.code} {card.local_id}"
        # Les deux sources n'ecrivent pas toujours le code pareil ("PAF 5" et
        # "PAF 005") : a defaut, meme extension + meme nom + meme numero.
        row = by_code.get((code, card.name_slug)) or by_series.get(
            (slugify_name(card.set.name), card.name_slug, card.number)
        )
        if row is None:
            row = MarketCardPrice(card_code=code, name_slug=card.name_slug, display_name=card.name)
            db.add(row)
        recent = [p for p in (card.price_eur, card.avg7_eur, card.avg30_eur) if p is not None]
        row.series_name = card.set.name
        row.rarity = row.rarity or _RADAR_RARITIES.get(slugify_name(card.rarity or ""))
        row.price_eur = card.price_eur
        row.price_low_eur = min(recent)
        row.price_high_eur = max(recent)
        row.variation_7d_eur = (
            round(card.price_eur - card.avg7_eur, 2) if card.avg7_eur is not None else None
        )
        row.source = "cardmarket"
        row.updated_at = now


def _code_number(card_code: Optional[str]) -> Optional[int]:
    """"PAF 005" -> 5 (le code peut contenir des chiffres : "EV04 5")."""
    return card_number((card_code or "").rsplit(" ", 1)[-1])


def _price_queue(db: Session, limit: int) -> List[str]:
    """Cartes dont le prix est a rafraichir, les plus utiles d'abord."""
    now = datetime.utcnow()

    def stale(max_age: timedelta):
        return or_(
            CatalogCard.price_checked_at.is_(None),
            CatalogCard.price_checked_at < now - max_age,
        )

    mine = db.query(CollectionItem.card_id).union(db.query(WishlistEntry.card_id))
    order = CatalogCard.price_checked_at.asc().nullsfirst()
    queue = [
        row[0] for row in db.query(CatalogCard.id)
        .filter(CatalogCard.id.in_(mine), stale(PRICE_MAX_AGE_OWNED))
        .order_by(order).limit(limit)
    ]
    if len(queue) < limit:
        queue += [
            row[0] for row in db.query(CatalogCard.id)
            .filter(CatalogCard.id.notin_(mine), stale(PRICE_MAX_AGE_OTHERS))
            .order_by(order).limit(limit - len(queue))
        ]
    return queue


def run_catalog_sync(db: Session, client: Optional[TCGdexClient] = None) -> dict:
    """Un passage complet de la tache de fond."""
    if _sets_need_refresh(db):
        refresh_sets(db, client)

    now = datetime.utcnow()
    stale_ids = [
        row.id for row in db.query(CatalogSet).order_by(nullslast(CatalogSet.release_date.desc()))
        if row.series_id not in DIGITAL_SERIES and _set_is_stale(row, now)
    ]
    synced = 0
    for set_id in stale_ids:
        if not sync_set(db, set_id, client):
            break
        synced += 1

    priced = refresh_prices(db, _price_queue(db, settings.catalog_price_batch), client)
    logger.info("Catalogue : %d extension(s) et %d prix mis a jour", synced, priced)
    return {"sets_synced": synced, "prices_refreshed": priced}


def start_set_pricing(db: Session, set_id: str) -> List[str]:
    """
    Reserve le rafraichissement des prix d'une extension et rend les cartes
    concernees. Liste vide si tout est a jour ou si un passage est deja en
    cours : ouvrir deux fois la meme page ne double pas les requetes.
    """
    limit = datetime.utcnow() - PRICE_MAX_AGE_OPENED
    stale = [
        row[0] for row in db.query(CatalogCard.id)
        .filter(CatalogCard.set_id == set_id)
        .filter(or_(CatalogCard.price_checked_at.is_(None), CatalogCard.price_checked_at < limit))
        .order_by(CatalogCard.number)
    ]
    with _pricing_lock:
        if not stale or set_id in _pricing_sets:
            return []
        _pricing_sets.add(set_id)
    return stale


def run_set_pricing(set_id: str, card_ids: List[str]) -> None:
    """Corps du rafraichissement, execute apres la reponse HTTP : il ouvre
    donc sa propre session."""
    db = SessionLocal()
    try:
        refresh_prices(db, card_ids)
    except Exception:
        logger.exception("Prix de l'extension %s : passage interrompu", set_id)
    finally:
        db.close()
        with _pricing_lock:
            _pricing_sets.discard(set_id)


def is_pricing(set_id: str) -> bool:
    with _pricing_lock:
        return set_id in _pricing_sets


# --------------------------------------------------------------------------
# Lecture
# --------------------------------------------------------------------------

def sort_key(card: CatalogCard) -> tuple:
    """Ordre du classeur : numeros simples d'abord, puis TG01, SV001..."""
    prefix = re.match(r"[^\d]*", card.local_id).group(0)
    return (prefix != "", prefix, card.number if card.number is not None else 10**6, card.local_id)


def without_secret(cards: List[CatalogCard], card_set: CatalogSet) -> List[CatalogCard]:
    """Retire les cartes au-dela du total imprime ("232/091") et les
    sous-series (TG01, SV001). Une extension promo, ou TOUTES les cartes ont
    un prefixe, reste entiere."""
    plain = [c for c in cards if c.local_id[:1].isdigit()]
    if not plain or not card_set.count_official:
        return cards
    return [c for c in plain if c.number <= card_set.count_official]


def set_to_dict(row: CatalogSet) -> dict:
    return {
        "id": row.id,
        "name": row.name,
        "code": row.code,
        "series_name": row.series_name,
        "logo_url": row.logo_url,
        "symbol_url": row.symbol_url,
        "release_date": row.release_date,
        "count_official": row.count_official,
        "count_total": row.count_total,
    }


def card_to_dict(card: CatalogCard) -> dict:
    trend = None
    if card.price_eur is not None and card.avg30_eur:
        trend = round(100 * (card.price_eur - card.avg30_eur) / card.avg30_eur, 1)
    return {
        "id": card.id,
        "local_id": card.local_id,
        "name": card.name,
        "image": card.image_base,
        "rarity": card.rarity,
        "variants": card.variants or [],
        "price_eur": card.price_eur,
        "price_reverse_eur": card.price_reverse_eur,
        "price_low_eur": card.price_low_eur,
        "avg30_eur": card.avg30_eur,
        "trend_30d_percent": trend,
        "price_checked_at": card.price_checked_at,
        "set": {
            "id": card.set.id, "name": card.set.name, "code": card.set.code,
            "count_official": card.set.count_official,
        },
    }


_FRACTION = re.compile(r"\b([a-z]{0,4})0*(\d{1,3})\s*/\s*([a-z]{0,4})0*(\d{1,3})\b", re.IGNORECASE)


# Codes de blocs francais, tels qu'ecrits sur les boosters : EV3.5, EB12.5, SL7.5.
_FRENCH_BLOCK = re.compile(r"\b(ev|eb|sl)\s?0*(\d{1,2})([.,]5)?\b", re.IGNORECASE)
_BLOCK_IDS = {"ev": "sv{:02d}", "eb": "swsh{}", "sl": "sm{}"}


def search_cards(db: Session, query: str, limit: int = SEARCH_LIMIT) -> List[CatalogCard]:
    """
    Recherche dans tout le catalogue. Comprend ce qu'on lit sur une carte :
    « 199/165 », « PAF 232 », « EV3.5 199 », « SWSH285 », « dracaufeu 4/102 ».
    """
    base = db.query(CatalogCard).join(CatalogSet).options(joinedload(CatalogCard.set))

    filters = []
    fraction = _FRACTION.search(query)
    if fraction:
        prefix, number, _, total = fraction.groups()
        filters.append(CatalogCard.number == int(number))
        if prefix:
            filters.append(CatalogCard.local_id.ilike(f"{prefix}%"))
        else:
            filters.append(CatalogSet.count_official == int(total))
        query = query[:fraction.start()] + " " + query[fraction.end():]

    block = _FRENCH_BLOCK.search(query)
    if block:
        prefix, number, half = block.groups()
        set_id = _BLOCK_IDS[prefix.lower()].format(int(number)) + (".5" if half else "")
        filters.append(CatalogSet.id == set_id)
        query = query[:block.start()] + " " + query[block.end():]

    words = [w for w in slugify_name(query).split("-") if w]
    if not words and not filters:
        return []

    texts = [w for w in words if not w.isdigit()]
    filters += [CatalogCard.number == int(w) for w in words if w.isdigit()]
    by_name = and_(*(CatalogCard.name_slug.contains(w) for w in texts)) if texts else true()

    # Un mot peut etre un code d'extension ("PAF") aussi bien qu'un bout de nom
    # ("mew"), et « ex » est les deux : on garde les deux lectures.
    by_code = [
        and_(
            or_(func.lower(CatalogSet.code) == word, func.lower(CatalogSet.code_fr) == word),
            *(CatalogCard.name_slug.contains(other) for other in texts if other != word),
        )
        for word in texts
    ]
    # Un numero sans fraction accompagne plutot un code (« MEW 199 ») ; seul,
    # le texte est plutot un nom. Le nom exact passe toujours en tete : « mew »
    # avant « mewtwo », meme bien plus cher.
    has_number = len(texts) < len(words)
    likely = or_(*by_code) if has_number and by_code else by_name
    return (
        base.filter(*filters, or_(by_name, func.lower(CatalogCard.local_id).in_(texts), *by_code))
        .order_by(
            case((CatalogCard.name_slug == "-".join(texts), 0), (likely, 1), else_=2),
            nullslast(CatalogCard.price_eur.desc()),
            nullslast(CatalogSet.release_date.desc()),
        )
        .limit(limit)
        .all()
    )


def catalog_status(db: Session) -> dict:
    physical = or_(CatalogSet.series_id.is_(None), CatalogSet.series_id.notin_(DIGITAL_SERIES))
    return {
        "sets": db.query(CatalogSet).filter(physical).count(),
        "sets_synced": db.query(CatalogSet).filter(
            physical, CatalogSet.cards_synced_at.isnot(None)
        ).count(),
        "cards": db.query(CatalogCard).count(),
        "cards_priced": db.query(CatalogCard).filter(CatalogCard.price_eur.isnot(None)).count(),
    }
