"""Classeurs : contenu des pochettes, cartes a ranger, rangement automatique."""
from collections import defaultdict
from typing import Dict, List, Optional, Tuple

from sqlalchemy.orm import Session, joinedload

from app.models import Binder, BinderSlot, CatalogCard, CatalogSet, CollectionItem
from app.services.catalog import card_to_dict, sort_key, without_secret
from app.services.collection import load_items, unit_value

Copy = Tuple[str, str]  # (carte, version)


class Shelf:
    """
    Photo de la collection et des classeurs a un instant donne.

    Une pochette n'est « remplie » que si tu possedes encore l'exemplaire :
    avec une seule carte rangee dans deux pochettes, la seconde apparait
    comme manquante. Vendre une carte vide donc sa pochette sans la
    supprimer, ce qui montre ce qui manque.
    """

    def __init__(self, db: Session):
        self.db = db
        self.items: List[CollectionItem] = load_items(db)
        self.quantity: Dict[Copy, int] = defaultdict(int)
        self.value: Dict[Copy, float] = {}
        self.cards: Dict[str, CatalogCard] = {}
        for item in self.items:
            copy = (item.card_id, item.variant)
            self.quantity[copy] += item.quantity
            self.cards[item.card_id] = item.card
            value = unit_value(item)
            if value is not None:
                self.value[copy] = max(value, self.value.get(copy, 0.0))

        self.binders: List[Binder] = db.query(Binder).order_by(Binder.id).all()
        self.slots: Dict[int, List[BinderSlot]] = defaultdict(list)
        self.filled: Dict[int, bool] = {}
        used: Dict[Copy, int] = defaultdict(int)
        rows = (
            db.query(BinderSlot)
            .options(joinedload(BinderSlot.card).joinedload(CatalogCard.set))
            .order_by(BinderSlot.binder_id, BinderSlot.position)
        )
        for slot in rows:
            copy = (slot.card_id, slot.variant)
            used[copy] += 1
            self.slots[slot.binder_id].append(slot)
            self.filled[slot.id] = used[copy] <= self.quantity.get(copy, 0)

    def set_cards(self, binder: Binder) -> List[CatalogCard]:
        card_set = self.db.get(CatalogSet, binder.set_id)
        cards = (
            self.db.query(CatalogCard).options(joinedload(CatalogCard.set))
            .filter_by(set_id=binder.set_id).all()
        )
        if not binder.include_secret:
            cards = without_secret(cards, card_set)
        return sorted(cards, key=sort_key)

    def contents(self, binder: Binder) -> List[dict]:
        if binder.kind == "set":
            # Version la plus precieuse que tu possedes de chaque carte.
            best = {}
            for copy in sorted(self.quantity, key=lambda c: self.value.get(c, 0.0)):
                best[copy[0]] = copy
            return [
                self._pocket(position, card, best.get(card.id), card.id in best)
                for position, card in enumerate(self.set_cards(binder))
            ]
        return [
            self._pocket(slot.position, slot.card, (slot.card_id, slot.variant), self.filled[slot.id])
            for slot in self.slots[binder.id]
        ]

    def _pocket(self, position: int, card: CatalogCard, copy: Optional[Copy], owned: bool) -> dict:
        return {
            "position": position,
            "owned": owned,
            "variant": copy[1] if copy else None,
            "value_eur": self.value.get(copy) if owned else None,
            "card": card_to_dict(card),
        }

    def describe(self, binder: Binder, pockets: Optional[List[dict]] = None) -> dict:
        pockets = self.contents(binder) if pockets is None else pockets
        owned = [p for p in pockets if p["owned"]]
        best = sorted(owned, key=lambda p: p["value_eur"] or 0.0, reverse=True)
        return {
            "id": binder.id,
            "name": binder.name,
            "color": binder.color,
            "kind": binder.kind,
            "set_id": binder.set_id,
            "include_secret": binder.include_secret,
            "pockets": binder.pockets,
            "filled_count": len(owned),
            "total_count": len(pockets),
            "value_eur": round(sum(p["value_eur"] or 0.0 for p in owned), 2),
            "covers": [p["card"]["image"] for p in best if p["card"]["image"]][:3],
        }

    def unfiled(self) -> List[Copy]:
        """Cartes possedees qui ne sont dans aucun classeur. Une seule entree
        par carte : les doubles sont une autre affaire."""
        filed = {
            (slot.card_id, slot.variant) for slots in self.slots.values() for slot in slots
        }
        in_set_binders = set()
        for binder in self.binders:
            if binder.kind == "set":
                in_set_binders.update(card.id for card in self.set_cards(binder))
        return [
            copy for copy in self.quantity
            if copy not in filed and copy[0] not in in_set_binders
        ]

    def copy_to_dict(self, copy: Copy) -> dict:
        return {
            "variant": copy[1],
            "quantity": self.quantity[copy],
            "value_eur": self.value.get(copy),
            "card": card_to_dict(self.cards[copy[0]]),
        }


def place(db: Session, binder: Binder, position: int, card_id: str, variant: str) -> None:
    slot = db.query(BinderSlot).filter_by(binder_id=binder.id, position=position).first()
    if slot is None:
        slot = BinderSlot(binder_id=binder.id, position=position)
        db.add(slot)
    slot.card_id, slot.variant = card_id, variant
    db.commit()


def move(db: Session, binder: Binder, source: int, target: int) -> None:
    """Deplace une carte ; si la pochette visee est occupee, les deux cartes
    s'echangent."""
    slots = {
        slot.position: slot for slot in
        db.query(BinderSlot).filter(
            BinderSlot.binder_id == binder.id, BinderSlot.position.in_([source, target])
        )
    }
    moved, other = slots.get(source), slots.get(target)
    if moved is None or source == target:
        return
    if other is None:
        moved.position = target
    else:
        # On echange les contenus et non les positions : la contrainte
        # d'unicite refuserait l'etat intermediaire.
        moved.card_id, other.card_id = other.card_id, moved.card_id
        moved.variant, other.variant = other.variant, moved.variant
    db.commit()


def fill(db: Session, binder: Binder, order: str) -> int:
    """Range toutes les cartes sans classeur dans les pochettes libres."""
    shelf = Shelf(db)
    copies = shelf.unfiled()
    if order == "value":
        copies.sort(key=lambda c: shelf.value.get(c, 0.0), reverse=True)
    elif order == "name":
        copies.sort(key=lambda c: shelf.cards[c[0]].name_slug)
    else:  # extension la plus recente d'abord, puis ordre des numeros
        copies.sort(key=lambda c: sort_key(shelf.cards[c[0]]))
        copies.sort(key=lambda c: shelf.cards[c[0]].set.release_date or "", reverse=True)

    taken = {slot.position for slot in shelf.slots[binder.id]}
    position = 0
    for card_id, variant in copies:
        while position in taken:
            position += 1
        db.add(BinderSlot(binder_id=binder.id, position=position, card_id=card_id, variant=variant))
        position += 1
    db.commit()
    return len(copies)
