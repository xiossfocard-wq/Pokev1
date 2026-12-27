"""
Scanner : la reconnaissance se fait sur le telephone, d'apres l'illustration.
Le serveur fournit la liste des cartes et enregistre une page lue d'un coup.
"""
from collections import Counter
from typing import List, Optional

from sqlalchemy.orm import Session

from app.models import Binder, BinderSlot, CatalogCard, CatalogSet, WishlistEntry
from app.services import catalog, collection

COLUMNS = ("id", "image", "code", "name", "version", "rarity", "price_eur", "set_id")


def card_list(db: Session) -> dict:
    """Tout le catalogue, une ligne par carte. Des listes et non des objets :
    repeter dix noms de champs cinq mille fois doublerait la reponse."""
    owned = collection.owned_by_card(db)
    wished = {row[0] for row in db.query(WishlistEntry.card_id)}
    rows = (
        db.query(*(getattr(CatalogCard, column) for column in COLUMNS))
        .filter(CatalogCard.image.isnot(None))
        .order_by(CatalogCard.id)
    )
    return {
        "columns": [*COLUMNS, "owned", "wished"],
        "cards": [[*row, owned.get(row[0], 0), row[0] in wished] for row in rows],
        "sets": {row.id: catalog.set_ref(row) for row in db.query(CatalogSet)},
    }


def save(db: Session, card_ids: List[Optional[str]], add: str,
         binder: Optional[Binder] = None, page: int = 1) -> dict:
    """
    Enregistre des cartes lues. `add` : « all » les ajoute toutes, « missing »
    seulement celles que la collection n'a pas encore, « none » aucune. Avec un
    classeur, chacune va aussi dans sa pochette ; None laisse la pochette en
    l'etat.

    Un exemplaire ne peut pas etre dans deux pochettes : pour « missing », une
    carte deja rangee ailleurs est donc un double, a ajouter s'il manque.
    """
    known = {
        card.id: card for card in
        db.query(CatalogCard).filter(CatalogCard.id.in_({c for c in card_ids if c}))
    }
    pockets = {}
    if binder is not None:
        first = (page - 1) * binder.pockets
        pockets = {
            position: card_id for position, card_id in enumerate(card_ids[:binder.pockets], start=first)
            if card_id in known
        }

    wanted = Counter(card_id for card_id in card_ids if card_id in known)
    if add == "missing":
        if binder is not None:
            wanted.update(
                slot.card_id for slot in db.query(BinderSlot).filter(BinderSlot.card_id.in_(list(known)))
                if slot.binder_id != binder.id or slot.position not in pockets
            )
        owned = collection.owned_by_card(db)
        wanted = {card_id: count - owned.get(card_id, 0) for card_id, count in wanted.items()}
    elif add == "none":
        wanted = {}
    added = collection.add_many(db, [
        {"card_id": card_id, "quantity": count, "language": known[card_id].set.language}
        for card_id, count in wanted.items() if count > 0
    ])

    if pockets:
        slots = {
            slot.position: slot for slot in db.query(BinderSlot).filter(
                BinderSlot.binder_id == binder.id, BinderSlot.position.in_(list(pockets)),
            )
        }
        for position, card_id in pockets.items():
            slot = slots.get(position)
            if slot is None:
                slot = BinderSlot(binder_id=binder.id, position=position)
                db.add(slot)
            slot.card_id = card_id
        db.commit()
    return {"added": added, "placed": len(pockets)}
