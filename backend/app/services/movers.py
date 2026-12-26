"""Cartes possedees dont le prix monte ou chute nettement."""
import logging
from typing import Dict, List

from sqlalchemy.orm import Session

from app.models import CollectionItem
from app.notifications import Alert, euros, notify
from app.services.catalog import card_label
from app.services.collection import load_items
from app.settings_service import load_app_settings

logger = logging.getLogger(__name__)

# En euros : +30 % sur une carte a 40 centimes n'interesse personne.
MIN_CHANGE_EUR = 5.0
MAX_LINES = 15


def _changed(old: float, new: float, percent: float) -> bool:
    return abs(new - old) >= max(MIN_CHANGE_EUR, old * percent / 100)


def movers(items: List[CollectionItem], percent: float) -> List[dict]:
    """Ecart entre le prix du jour et la moyenne sur 30 jours."""
    seen, out = set(), []
    for item in items:
        card = item.card
        if card.id in seen or not card.price_eur or not card.avg30_eur:
            continue
        seen.add(card.id)
        if _changed(card.avg30_eur, card.price_eur, percent):
            out.append({
                "card_id": card.id, "from_eur": card.avg30_eur, "to_eur": card.price_eur,
                "change_eur": round(card.price_eur - card.avg30_eur, 2),
            })
    return sorted(out, key=lambda m: abs(m["change_eur"]), reverse=True)


def send_value_alerts(db: Session) -> int:
    """
    Previent en un seul message des cartes qui ont bouge depuis la derniere
    alerte. Le prix de comparaison est propre a chaque carte : une hausse
    lente finit par etre signalee, et la meme hausse ne l'est qu'une fois.
    """
    percent = load_app_settings(db)["value_alert_percent"]
    cards: Dict[str, object] = {item.card_id: item.card for item in load_items(db)}
    moved = []
    for card in cards.values():
        if not card.price_eur:
            continue
        if card.alert_price_eur is None:
            card.alert_price_eur = card.price_eur   # premiere fois : point de depart
        elif _changed(card.alert_price_eur, card.price_eur, percent):
            moved.append(card)
    db.commit()
    if not moved:
        return 0

    moved.sort(key=lambda c: abs(c.price_eur - c.alert_price_eur), reverse=True)
    lines = []
    for card in moved[:MAX_LINES]:
        change = 100 * (card.price_eur - card.alert_price_eur) / card.alert_price_eur
        lines.append(
            f"{'📈' if change > 0 else '📉'} {card.name}, {card_label(card)} : "
            f"{euros(card.alert_price_eur)} puis {euros(card.price_eur)} ({change:+.0f} %)"
        )
    if len(moved) > MAX_LINES:
        lines.append(f"et {len(moved) - MAX_LINES} autre(s) carte(s)")
    first = moved[0]
    up = first.price_eur > first.alert_price_eur
    title = f"{'📈' if up else '📉'} {first.name} {'monte' if up else 'baisse'} à {euros(first.price_eur)}" \
        if len(moved) == 1 else f"📈 {len(moved)} de tes cartes ont bougé"
    # Pas d'envoi reussi, pas de nouveau point de depart : l'alerte repartira.
    if not notify(db, Alert(title, lines, "/collection")):
        return 0
    for card in moved:
        card.alert_price_eur = card.price_eur
    db.commit()
    return len(moved)
