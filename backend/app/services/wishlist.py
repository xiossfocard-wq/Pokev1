"""
Cartes recherchees : rapprochement avec les annonces, chasse et alertes.

Le radar part d'une annonce et devine la carte. Ici c'est l'inverse : la
carte est connue, on cherche les annonces qui la proposent. On n'accepte donc
que des preuves solides (code ou numero imprime) — le nom seul ferait
remonter n'importe quel Pikachu.
"""
import html
import logging
import re
from datetime import datetime
from typing import List, Optional

from sqlalchemy import or_
from sqlalchemy.orm import Session, joinedload

from app.config import settings
from app.matching.title_parser import extract_card_codes, extract_set_number, normalize
from app.models import (
    CatalogCard, Listing, ListingStatus, WishlistAlert, WishlistEntry,
)
from app.notifications.email_notif import send_email_notification
from app.notifications.telegram import send_telegram_message
from app.services.catalog import card_to_dict

logger = logging.getLogger(__name__)


def title_matches(title: str, card: CatalogCard) -> bool:
    if card.number is None:
        return False
    codes = {c for c in (card.set.code, card.set.code_fr) if c}
    found = extract_card_codes(title)
    if any(f"{code.upper()} {card.number}" in found for code in codes):
        return True

    fraction = extract_set_number(title)
    if fraction is None or not card.local_id[:1].isdigit():
        return False
    if (int(fraction[0]), int(fraction[1])) != (card.number, card.set.count_official):
        return False
    # Deux extensions peuvent partager le meme total : le nom departage. On
    # se contente du mot principal, les vendeurs oubliant souvent le « ex ».
    main_word = max(card.name_slug.split("-"), key=len)
    return main_word in re.split(r"[^a-z0-9]+", normalize(title))


def total_price(listing: Listing) -> float:
    return listing.price + (listing.shipping_price or 0.0)


def offers_for(db: Session, card: CatalogCard) -> List[Listing]:
    """Annonces en ligne pour cette carte, de la moins chere a la plus chere."""
    if card.number is None:
        return []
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
        .filter(Listing.title.contains(str(card.number)))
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
    return f"{card.name.replace('-', ' ')} {card.local_id}"


def hunt_next(db: Session, search) -> Optional[str]:
    """
    Cherche UNE carte recherchee sur Vinted et eBay, la moins recemment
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


def _send(subject: str, text: str) -> bool:
    sent = False
    if settings.telegram_bot_token and settings.telegram_chat_id:
        sent = send_telegram_message(settings.telegram_bot_token, settings.telegram_chat_id, text)
    if settings.smtp_host and settings.notification_email_to:
        sent = send_email_notification(
            smtp_host=settings.smtp_host, smtp_port=settings.smtp_port,
            smtp_user=settings.smtp_user, smtp_password=settings.smtp_password,
            to_address=settings.notification_email_to, subject=subject,
            body=text.replace("\n", "<br>"),
        ) or sent
    return sent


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
            text = (
                f"🎯 <b>{html.escape(card.name)} {card.local_id}</b> trouvée\n"
                f"{html.escape(card.set.name)}\n\n"
                f"Prix : {total_price(listing):.2f} €{port}, ton maximum : {limit:.2f} €\n"
                f"{html.escape(listing.title)}\n\n{html.escape(listing.url)}"
            )
            # Pas d'envoi reussi, pas de trace : l'alerte repartira au
            # prochain cycle au lieu de se perdre.
            if _send(f"🎯 {card.name} trouvée à {total_price(listing):.2f} €", text):
                db.add(WishlistAlert(entry_id=entry.id, listing_id=listing.id))
                db.commit()
                sent += 1
    return sent
