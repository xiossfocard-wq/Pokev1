"""
Changements faits d'un geste (carte cochee, favori), renvoyes par l'appareil
jusqu'a confirmation. Chacun porte un identifiant : l'appliquer deux fois est
sans effet.
"""
from typing import List

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.models import AppliedMark, CatalogCard, WishlistEntry
from app.services import collection, wishlist


def apply(db: Session, marks: List[dict]) -> List[str]:
    """Applique les changements dans l'ordre. Rend les cartes inconnues."""
    applied = {row[0] for row in db.query(AppliedMark.id).filter(AppliedMark.id.in_([m["id"] for m in marks]))}
    unknown = []
    for mark in marks:
        if mark["id"] in applied:
            continue
        card = (
            db.query(CatalogCard).options(joinedload(CatalogCard.set))
            .filter(CatalogCard.id == mark["card_id"]).first()
        )
        if card is None:
            unknown.append(mark["card_id"])
            continue
        # La trace et le changement partent dans le meme enregistrement :
        # jamais l'un sans l'autre.
        db.add(AppliedMark(id=mark["id"]))
        try:
            _change(db, card, mark)
            db.commit()
        except IntegrityError:
            db.rollback()
            if db.get(AppliedMark, mark["id"]) is None:
                raise   # autre chose qu'un envoi en double : l'appareil renverra
        applied.add(mark["id"])
    return unknown


def _change(db: Session, card: CatalogCard, mark: dict) -> None:
    action = mark["action"]
    if action == "add":
        collection.add_item(db, card, **(mark["item"] or {"language": card.set.language}))
    elif action == "remove":
        collection.remove_one(db, card.id)
    elif action == "unwish":
        entry = db.query(WishlistEntry).filter_by(card_id=card.id).first()
        if entry is not None:
            db.delete(entry)
    elif mark["max_price_eur"] is not None:
        wishlist.add(db, card, mark["max_price_eur"])
    else:
        wishlist.add_many(db, [card])
