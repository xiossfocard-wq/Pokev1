"""
Prix de reference d'une annonce, a partir de son titre.

Seul le code imprime sur la carte identifie une carte. Quand le titre ne dit
rien de la version, on retient la normale : c'est la moins chere, donc une
« bonne affaire » n'est jamais inventee.
"""
from typing import List, Optional

from sqlalchemy.orm import Session

from app.matching.onepiece import accepted_versions, find_codes, find_version, looks_like_lot
from app.models import CatalogCard
from app.services.catalog import RARITY_LABELS, VERSION_LABELS, versions_of

# En dessous de cette part du prix de marche, ce n'est presque jamais une
# affaire mais une contrefacon, ou une autre version que celle annoncee.
SUSPICIOUS_RATIO = 0.15
SUSPICIOUS_MIN_PRICE = 30.0


def choose_version(cards: List[CatalogCard], version: Optional[str]) -> tuple:
    """(carte, avertissement) parmi les versions d'un meme code."""
    wanted = [c for c in cards if c.version in accepted_versions(version)]
    warning = None
    if not wanted:
        wanted = [c for c in cards if c.version == "normale"] or cards
        if version:
            warning = (
                f"Le titre annonce une version « {VERSION_LABELS[version]} » que le catalogue ne "
                "connaît pas pour ce code : vérifie le prix toi-même."
            )
    # Plusieurs cartes possibles : la moins chere, par prudence.
    return min(wanted, key=lambda c: (c.price_eur is None, c.price_eur or 0.0)), warning


def find_price(db: Session, title: str, description: str = "", asked: Optional[float] = None) -> Optional[dict]:
    """Detail du prix de reference, ou None si la carte n'est pas identifiable."""
    codes = find_codes(title) or find_codes(description)
    if len(codes) != 1:
        return None  # rien de lisible, ou un lot de plusieurs cartes
    cards = versions_of(db, codes)[codes[0]]
    if not cards:
        return None
    version = find_version(title)
    card, warning = choose_version(cards, version)
    if card.price_eur is None:
        return None

    if warning is None and looks_like_lot(title):
        warning = "L'annonce semble être un lot : le prix de référence ne vaut que pour une carte."
    if (
        warning is None and asked and card.price_eur >= SUSPICIOUS_MIN_PRICE
        and asked < card.price_eur * SUSPICIOUS_RATIO
    ):
        warning = (
            "Prix anormalement bas pour cette carte : contrefaçon ou autre version probable. "
            "Demande des photos nettes avant d'acheter."
        )

    recent = [p for p in (card.trend_eur, card.avg7_eur, card.avg30_eur) if p]
    prices = [c.price_eur for c in cards if c.price_eur is not None]
    unsure = version is None and len(cards) > 1
    label = "" if card.version == "normale" else f", {VERSION_LABELS[card.version]}"
    return {
        "price_eur": card.price_eur,
        "price_low_eur": min(recent) if recent else None,
        "price_high_eur": max(recent) if recent else None,
        "variation_7d_eur": round(card.price_eur - card.avg7_eur, 2) if card.avg7_eur else None,
        # « SP » est a la fois une rarete et une version : une fois suffit.
        "rarity": label[2:] if card.rarity in ("SP", "TR") and label
        else RARITY_LABELS.get(card.rarity, card.rarity) + label,
        "series_name": card.set.name,
        "matched_card": card.name,
        "matched_code": card.code,
        "card_id": card.id,
        "version": card.version,
        "confidence": "low" if warning else "medium" if unsure else "high",
        "reason": (
            f"code {card.code} lu dans le titre"
            + (", version non précisée : la normale est retenue" if unsure else "")
        ),
        "source": "cardmarket",
        "candidates_count": len(cards),
        "price_spread_eur": round(max(prices) - min(prices), 2),
        "candidates_min_eur": min(prices),
        "candidates_max_eur": max(prices),
        "uncertain": warning is not None,
        "warning": warning,
    }
