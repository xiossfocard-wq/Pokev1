"""
Cartes recherchees : rapprochement avec les annonces, chasse et alertes.

Le radar part d'une annonce et devine la carte. Ici c'est l'inverse : la
carte est connue, on cherche les annonces qui la proposent. On n'accepte donc
que des preuves solides : le code imprime, et une version compatible.
"""
from collections import defaultdict
from datetime import datetime
from typing import Dict, Iterable, List, Optional

from sqlalchemy import or_
from sqlalchemy.orm import Session, joinedload

from app.matching.onepiece import accepted_versions, find_codes, find_version, looks_fake
from app.models import (
    CatalogCard, Listing, ListingStatus, WishlistAlert, WishlistEntry,
)
from app.notifications import Alert, euros, notify
from app.services.catalog import RARE_VERSIONS, card_label, card_to_dict
from app.settings_service import load_app_settings


def title_matches(title: str, card: CatalogCard) -> bool:
    if card.code not in find_codes(title) or looks_fake(title):
        return False
    version = find_version(title)
    if card.version in RARE_VERSIONS:
        # Une version rare se vend toujours sous son nom.
        return card.version in accepted_versions(version) and version is not None
    return version not in RARE_VERSIONS


def total_price(listing: Listing) -> float:
    return listing.price + (listing.shipping_price or 0.0)


def _online(db: Session, *columns):
    """Annonces encore en ligne, sans celles que tu as ecartees."""
    return (
        db.query(*(columns or (Listing,)))
        .filter(Listing.status.notin_([
            ListingStatus.IGNORED, ListingStatus.UNAVAILABLE, ListingStatus.REMOVED,
        ]))
        .filter(or_(
            Listing.manual_status.is_(None), Listing.manual_status.notin_(["hidden", "wrong_card"])
        ))
    )


def _matching(listings: Iterable[Listing], card: CatalogCard) -> List[Listing]:
    """Celles qui proposent cette carte, de la moins chere a la plus chere."""
    return sorted((l for l in listings if title_matches(l.title, card)), key=total_price)


def offers_for(db: Session, card: CatalogCard) -> List[Listing]:
    # Pre-tri en SQL sur le numero : le rapprochement precis se fait en Python,
    # sur une poignee d'annonces au lieu de toutes.
    return _matching(_online(db).filter(Listing.title.contains(card.code.split("-")[1])), card)


def offers_by_card(db: Session, cards: List[CatalogCard]) -> Dict[str, List[Listing]]:
    """Comme offers_for, en deux requetes quel que soit le nombre de cartes."""
    codes = {card.code for card in cards}
    found = {}
    for listing_id, title in _online(db, Listing.id, Listing.title) if codes else ():
        named = codes.intersection(find_codes(title))
        if named:
            found[listing_id] = named
    by_code = defaultdict(list)
    for listing in db.query(Listing).filter(Listing.id.in_(list(found))) if found else ():
        for code in found[listing.id]:
            by_code[code].append(listing)
    return {card.id: _matching(by_code[card.code], card) for card in cards}


def ceiling(entry: WishlistEntry) -> Optional[float]:
    """Prix a ne pas depasser : le tien, sinon celui du marche."""
    return entry.max_price_eur if entry.max_price_eur is not None else entry.card.price_eur


def load_entries(db: Session) -> List[WishlistEntry]:
    return (
        db.query(WishlistEntry)
        .options(joinedload(WishlistEntry.card).joinedload(CatalogCard.set))
        .order_by(WishlistEntry.created_at.desc(), WishlistEntry.id.desc())
        .all()
    )


def offer_to_dict(listing: Listing) -> dict:
    return {
        "id": listing.id,
        "source": listing.source.value,
        "title": listing.title,
        "url": listing.url,
        "photo_url": (listing.photo_urls or [None])[0],
        "price_eur": listing.price,
        "shipping_eur": listing.shipping_price or 0.0,
        "total_eur": round(total_price(listing), 2),
        "last_seen_at": listing.last_seen_at,
    }


def entry_to_dict(entry: WishlistEntry, listings: List[Listing]) -> dict:
    limit = ceiling(entry)
    offers = [offer_to_dict(l) for l in listings]
    return {
        "id": entry.id,
        "max_price_eur": entry.max_price_eur,
        "ceiling_eur": limit,
        "last_hunted_at": entry.last_hunted_at,
        "card": card_to_dict(entry.card),
        "offers": offers,
        "good_offers_count": sum(1 for o in offers if limit is not None and o["total_eur"] <= limit),
    }


def next_to_hunt(db: Session) -> Optional[WishlistEntry]:
    return (
        db.query(WishlistEntry)
        .order_by(WishlistEntry.last_hunted_at.asc().nullsfirst(), WishlistEntry.id)
        .first()
    )


def hunt_query(card: CatalogCard) -> str:
    return f"one piece {card.code}"


def hunt_next(db: Session, search) -> Optional[str]:
    """
    Cherche UNE carte recherchee sur Vinted, la moins recemment
    cherchee. Une seule par cycle : la discretion vis-a-vis de Vinted compte
    plus que la vitesse, et la file tourne d'elle-meme.
    """
    entry = next_to_hunt(db)
    if entry is None:
        return None
    query = hunt_query(entry.card)
    # Date posee AVANT la recherche : si elle echoue a chaque fois, la carte
    # suivante passera quand meme au prochain cycle.
    entry.last_hunted_at = datetime.utcnow()
    db.commit()
    search(db, query)
    return query


def send_alerts(db: Session) -> int:
    """Previent des annonces au bon prix, une seule fois par annonce."""
    entries = load_entries(db)
    offers = offers_by_card(db, [entry.card for entry in entries])
    already = {(entry_id, listing_id) for entry_id, listing_id in
               db.query(WishlistAlert.entry_id, WishlistAlert.listing_id)}
    due = [
        (entry, listing) for entry in entries for listing in offers[entry.card_id]
        if ceiling(entry) is not None and total_price(listing) <= ceiling(entry)
        and (entry.id, listing.id) not in already
    ]
    sent = 0
    for entry, listing in due:
        card = entry.card
        limit_name = "Ton maximum" if entry.max_price_eur is not None else "Prix du marché"
        # Pas d'envoi reussi, pas de trace : l'alerte repartira au prochain
        # cycle au lieu de se perdre.
        if notify(db, Alert(
            f"🎯 {card.name} trouvée à {euros(total_price(listing))}",
            [
                f"{card_label(card)}, {card.set.name}",
                f"{limit_name} : {euros(ceiling(entry))}" + ("" if listing.shipping_price else " (annonce hors port)"),
                listing.title,
            ],
            listing.url,
        )):
            db.add(WishlistAlert(entry_id=entry.id, listing_id=listing.id))
            db.commit()
            sent += 1
    return sent


# En dessous, une baisse ne vaut pas de deranger.
MIN_DROP_EUR = 1.0
MAX_LINES = 8


def _is_cheap(entry: WishlistEntry, percent: float) -> bool:
    """La cote est passee sous ton prix ; sans prix fixe, elle a nettement
    baisse par rapport a sa moyenne sur 30 jours."""
    card = entry.card
    if not card.price_eur:
        return False
    if entry.max_price_eur is not None:
        return card.price_eur <= entry.max_price_eur
    if not card.avg30_eur:
        return False
    return card.avg30_eur - card.price_eur >= max(MIN_DROP_EUR, card.avg30_eur * percent / 100)


def send_price_alerts(db: Session) -> int:
    """
    Previent quand une carte cherchee devient abordable sur Cardmarket. Ne
    depend pas de Vinted : c'est l'alerte qui marche meme quand il se tait.
    Une carte n'est signalee qu'une fois, puis a nouveau si elle perd encore
    10 % ou si elle etait remontee entre-temps.
    """
    percent = load_app_settings(db)["value_alert_percent"]
    found = []
    for entry in load_entries(db):
        if not _is_cheap(entry, percent):
            entry.alerted_price_eur = None
        elif entry.alerted_price_eur is None or entry.card.price_eur <= entry.alerted_price_eur * 0.9:
            found.append(entry)
    db.commit()
    if not found:
        return 0

    def line(entry: WishlistEntry) -> str:
        reason = f"ton maximum {euros(entry.max_price_eur)}" if entry.max_price_eur is not None \
            else f"{euros(entry.card.avg30_eur)} en moyenne sur 30 jours"
        return f"{entry.card.name}, {card_label(entry.card)} : {euros(entry.card.price_eur)} ({reason})"

    lines = [line(entry) for entry in found[:MAX_LINES]]
    if len(found) > MAX_LINES:
        lines.append(f"et {len(found) - MAX_LINES} autre(s)")
    title = f"🎯 {found[0].card.name} est au bon prix" if len(found) == 1 \
        else f"🎯 {len(found)} cartes cherchées sont au bon prix"
    if not notify(db, Alert(title, lines, "/recherche")):
        return 0
    for entry in found:
        entry.alerted_price_eur = entry.card.price_eur
    db.commit()
    return len(found)


def add(db: Session, card: CatalogCard, max_price_eur: Optional[float]) -> WishlistEntry:
    entry = db.query(WishlistEntry).filter_by(card_id=card.id).first()
    if entry is None:
        entry = WishlistEntry(card_id=card.id, card=card)
        db.add(entry)
    set_max_price(entry, max_price_eur)
    db.commit()
    return entry


def set_max_price(entry: WishlistEntry, max_price_eur: Optional[float]) -> None:
    entry.max_price_eur = max_price_eur
    # Deja sous le prix choisi : tu viens de le voir a l'ecran, inutile de te
    # l'annoncer demain comme une nouvelle.
    price = entry.card.price_eur
    known = price is not None and max_price_eur is not None and price <= max_price_eur
    entry.alerted_price_eur = price if known else None


def add_many(db: Session, cards: List[CatalogCard]) -> int:
    """Met plusieurs cartes en recherche au prix du marche, sans toucher a
    celles qui y sont deja."""
    known = {row[0] for row in db.query(WishlistEntry.card_id)}
    new = [card for card in cards if card.id not in known]
    db.add_all(WishlistEntry(card_id=card.id) for card in new)
    db.commit()
    return len(new)
