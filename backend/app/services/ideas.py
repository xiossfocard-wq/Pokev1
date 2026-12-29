"""
Idees : de belles cartes a ajouter, dans une fourchette de prix.

Ce qu'on se demande devant son classeur : qu'est-ce qui prolonge ma collection,
quelles cartes des grands personnages restent abordables, qu'est-ce qui bouge en
ce moment. Le tirage change chaque jour, et reste le meme toute la journee : on
retrouve la carte vue le matin. « Actualiser » en montre d'autres : l'app envoie
celles deja vues, qui ne reviennent qu'une fois toutes les autres passees.
"""
import hashlib
from collections import Counter, defaultdict
from datetime import datetime
from typing import Collection, List, Optional

from sqlalchemy.orm import Session, joinedload

from app.models import CatalogCard, WishlistEntry
from app.services.catalog import is_rare
from app.services.collection import owned_by_card, with_ownership

PER_SECTION = 9
PER_CHARACTER = 2          # sinon Luffy remplirait l'ecran
FAMOUS = 30                # personnages les plus presents du catalogue
FAVOURITES = 15            # personnages que tu collectionnes le plus
MOVE_PERCENT = 15.0        # ecart a la moyenne du mois
MOVE_FROM_EUR = 3.0        # en dessous, une variation ne veut rien dire


def _trend(card) -> float:
    return 100 * (card.price_eur - card.avg30_eur) / card.avg30_eur if card.avg30_eur else 0.0


def daily(
    db: Session, low: float = 0.0, high: Optional[float] = None,
    seen: Collection[str] = (), day: Optional[str] = None,
) -> List[dict]:
    """
    Les rubriques du jour, sans celles qui sont vides. Prix de `low` compris a
    `high` non compris ; `seen` : cartes a ne pas remontrer.
    """
    day = day or datetime.utcnow().strftime("%Y-%m-%d")

    def luck(text: str) -> bytes:
        """Ordre du jour. Chaque carte a le sien : en retirer une laisse les autres en place."""
        return hashlib.md5(f"{day} {text}".encode()).digest()

    owned = owned_by_card(db)
    skipped = set(owned) | set(seen) | {card_id for (card_id,) in db.query(WishlistEntry.card_id)}
    famous, mine, cards = Counter(), Counter(), []
    for row in db.query(
        CatalogCard.id, CatalogCard.character, CatalogCard.version, CatalogCard.rarity,
        CatalogCard.price_eur, CatalogCard.avg30_eur, CatalogCard.price_low_eur,
    ):
        if row.character:
            famous[row.character] += 1
            mine[row.character] += row.id in owned
        # Cotee dans la fourchette mais en vente au-dessus : on ne la trouverait pas.
        fits = row.price_eur and row.price_eur >= low and (
            high is None or row.price_eur < high and (row.price_low_eur or 0) <= high
        )
        if fits and row.id not in skipped and is_rare(row):
            cards.append(row)
    cards.sort(key=lambda c: luck(c.id))

    by_character = defaultdict(list)
    for card in cards:
        by_character[card.character].append(card)
    favourites = [name for name, count in mine.most_common(FAVOURITES) if count]
    others = [name for name, _ in famous.most_common(FAMOUS) if name not in favourites]
    known = {*favourites, *others}
    rest = [card for card in cards if card.character not in known]
    moving = sorted(
        (c for c in cards if c.price_eur >= MOVE_FROM_EUR and abs(_trend(c)) >= MOVE_PERCENT), key=_trend
    )
    shown = {}

    def pick(key: str, candidates) -> None:
        seen = Counter()
        for card in candidates:
            if card.id in shown or (card.character and seen[card.character] == PER_CHARACTER):
                continue
            seen[card.character] += 1
            shown[card.id] = key
            if sum(seen.values()) == PER_SECTION:
                break

    def rounds(names: List[str]):
        """Une carte de chacun, puis une deuxieme de chacun."""
        for turn in range(PER_CHARACTER):
            for name in sorted(names, key=luck):
                yield from by_character[name][turn:turn + 1]

    # Les mouvements d'abord : ils ont le moins de candidates.
    pick("falling", (c for c in moving if _trend(c) < 0))
    pick("rising", (c for c in reversed(moving) if _trend(c) > 0))
    pick("mine", rounds(favourites))
    pick("famous", rounds(others))
    pick("more", rest)

    found = db.query(CatalogCard).options(joinedload(CatalogCard.set)).filter(CatalogCard.id.in_(list(shown)))
    details = {card["id"]: {**card, "yours": mine[card["character"]]} for card in with_ownership(db, found.all())}
    sections = [
        {"key": key, "cards": [details[card_id] for card_id, section in shown.items() if section == key]}
        for key in ("mine", "famous", "falling", "rising", "more")
    ]
    return [section for section in sections if section["cards"]]
