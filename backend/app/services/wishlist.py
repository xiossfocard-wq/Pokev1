"""
Cartes recherchees : rapprochement avec les annonces, chasse et alertes.

Le radar part d'une annonce et devine la carte. Ici c'est l'inverse : la
carte est connue, on cherche les annonces qui la proposent. On n'accepte donc
que des preuves solides : le code imprime, et une version compatible.
"""
import html
from datetime import datetime
from typing import List, Optional

from sqlalchemy import or_
from sqlalchemy.orm import Session, joinedload

from app.matching.onepiece import accepted_versions, find_codes, find_version, looks_fake
from app.models import (
    CatalogCard, Listing, ListingStatus, WishlistAlert, WishlistEntry,
)
from app.notifications import notify
from app.services.catalog import RARE_VERSIONS, VERSION_LABELS, card_to_dict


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


def offers_for(db: Session, card: CatalogCard) -> List[Listing]:
    """Annonces en ligne pour cette carte, de la moins chere a la plus chere."""
    rows = (
        db.query(Listing)
        .filter(Listing.status.notin_([
            ListingStatus.IGNORED, ListingStatus.UNAVAILABLE, ListingStatus.REMOVED,
        ]))
        .filter(or_(
            Listing.manual_status.is_(None), Listing.manual_status.notin_(["hidden", "wrong_card"])
        ))
        # Pre-tri en SQL sur le numero : le rapprochement precis se fait en
        # Python, sur une poignee d'annonces au lieu de toutes.
        .filter(Listing.title.contains(card.code.split("-")[1]))
        .all()
    )
    return sorted((l for l in rows if title_matches(l.title, card)), key=total_price)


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


def entry_to_dict(db: Session, entry: WishlistEntry) -> dict:
    limit = ceiling(entry)
    offers = [offer_to_dict(l) for l in offers_for(db, entry.card)]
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
    sent = 0
    for entry in load_entries(db):
        limit = ceiling(entry)
        if limit is None:
            continue
        already = {alert.listing_id for alert in entry.alerts}
        for listing in offers_for(db, entry.card):
            if listing.id in already or total_price(listing) > limit:
                continue
            card = entry.card
            port = "" if listing.shipping_price else " (hors port)"
            version = "" if card.version == "normale" else f" {VERSION_LABELS[card.version]}"
            text = (
                f"🎯 <b>{html.escape(card.name)} {card.code}{version}</b> trouvée\n"
                f"{html.escape(card.set.name)}\n\n"
                f"Prix : {total_price(listing):.2f} €{port}, ton maximum : {limit:.2f} €\n"
                f"{html.escape(listing.title)}\n\n{html.escape(listing.url)}"
            )
            # Pas d'envoi reussi, pas de trace : l'alerte repartira au
            # prochain cycle au lieu de se perdre.
            if notify(f"🎯 {card.name} trouvée à {total_price(listing):.2f} €", text):
                db.add(WishlistAlert(entry_id=entry.id, listing_id=listing.id))
                db.commit()
                sent += 1
    return sent
