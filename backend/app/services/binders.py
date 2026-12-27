"""
Classeurs : contenu des pochettes, emplacement de chaque carte, rangement.

L'application imite tes vrais classeurs : un exemplaire n'est qu'a UN
endroit. Une carte va d'abord dans la pochette ou tu l'as posee, sinon dans
le premier classeur automatique qui la reclame (belles cartes, puis
personnages, puis couleurs). C'est ce qui permet de repondre a « ou est ma
carte ? ».
"""
from collections import Counter, defaultdict
from typing import Dict, List, Optional

from sqlalchemy.orm import Session, joinedload

from app.models import Binder, BinderSlot, CatalogCard, CollectionItem
from app.services.catalog import RARE_VERSIONS, card_to_dict, in_set_order, is_rare, set_order
from app.services.collection import load_items, unit_value

RULES = ("rares", "character", "color")   # aussi l'ordre de priorite


def follows(card: CatalogCard, rule: Optional[str], value: Optional[str]) -> bool:
    if rule == "rares":
        return is_rare(card)
    if rule == "character":
        return card.character == value
    if rule == "color":
        return value in card.colors
    return True


class Shelf:
    """
    Photo de la collection et des classeurs a un instant donne.

    Une pochette n'est « remplie » que si tu possedes encore l'exemplaire :
    vendre une carte vide sa pochette sans la supprimer, ce qui montre ce qui
    manque.
    """

    def __init__(self, db: Session, card_id: Optional[str] = None):
        """`card_id` : ne lit que cette carte. Voir place_of."""
        self.db = db
        self.items: List[CollectionItem] = load_items(db, card_id)
        self.quantity: Dict[str, int] = defaultdict(int)
        self.value: Dict[str, float] = {}
        self.cards: Dict[str, CatalogCard] = {}
        for item in self.items:
            self.quantity[item.card_id] += item.quantity
            self.cards[item.card_id] = item.card
            value = unit_value(item)
            if value is not None:
                self.value[item.card_id] = max(value, self.value.get(item.card_id, 0.0))

        self.binders: List[Binder] = db.query(Binder).order_by(Binder.id).all()
        self.slots: Dict[int, List[BinderSlot]] = defaultdict(list)
        self.filled: Dict[int, bool] = {}
        left = dict(self.quantity)
        rows = (
            db.query(BinderSlot)
            .options(joinedload(BinderSlot.card).joinedload(CatalogCard.set))
            .order_by(BinderSlot.binder_id, BinderSlot.position)
        )
        for slot in rows if card_id is None else rows.filter(BinderSlot.card_id == card_id):
            self.slots[slot.binder_id].append(slot)
            self.filled[slot.id] = left.get(slot.card_id, 0) > 0
            left[slot.card_id] = left.get(slot.card_id, 0) - 1

        self.auto: Dict[int, List[CatalogCard]] = {}
        self.copies: Dict[int, Dict[str, int]] = {}
        automatic = [b for b in self.binders if b.kind == "auto"]
        for binder in sorted(automatic, key=lambda b: (RULES.index(b.rule), b.id)):
            taken = {
                card_id: count for card_id, count in left.items()
                if count > 0 and follows(self.cards[card_id], binder.rule, binder.rule_value)
            }
            left.update(dict.fromkeys(taken, 0))
            self.copies[binder.id] = taken
            self.auto[binder.id] = sorted(
                (self.cards[card_id] for card_id in taken),
                key=(lambda c: -self.value.get(c.id, 0.0)) if binder.rule == "rares" else set_order,
            )
        self.left = {card_id: count for card_id, count in left.items() if count > 0}
        self._sets: Dict[int, List[CatalogCard]] = {}

    def set_cards(self, binder: Binder) -> List[CatalogCard]:
        if binder.id not in self._sets:
            cards = (
                self.db.query(CatalogCard).options(joinedload(CatalogCard.set))
                .filter_by(set_id=binder.set_id).all()
            )
            if not binder.include_versions:
                cards = [c for c in cards if c.version not in RARE_VERSIONS]
            self._sets[binder.id] = sorted(cards, key=in_set_order)
        return self._sets[binder.id]

    def contents(self, binder: Binder) -> List[dict]:
        if binder.kind == "set":
            return [
                self._pocket(i, card, self.quantity.get(card.id, 0))
                for i, card in enumerate(self.set_cards(binder))
            ]
        if binder.kind == "auto":
            copies = self.copies[binder.id]
            return [self._pocket(i, card, copies[card.id]) for i, card in enumerate(self.auto[binder.id])]
        return [
            self._pocket(slot.position, slot.card, int(self.filled[slot.id]))
            for slot in self.slots[binder.id]
        ]

    def _pocket(self, position: int, card: CatalogCard, copies: int) -> dict:
        return {
            "position": position,
            "owned": copies > 0,
            "copies": copies,
            "value_eur": self.value.get(card.id) if copies else None,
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
            "include_versions": binder.include_versions,
            "rule": binder.rule,
            "rule_value": binder.rule_value,
            "pockets": binder.pockets,
            "filled_count": len(owned),
            "total_count": len(pockets),
            # Les doubles ne comptent que dans un classeur automatique : une
            # pochette d'extension represente un seul exemplaire.
            "value_eur": round(sum(
                (p["value_eur"] or 0.0) * (p["copies"] if binder.kind == "auto" else 1) for p in owned
            ), 2),
            "covers": [p["card"]["image"] for p in best][:3],
        }

    def places(self) -> Dict[str, dict]:
        """Emplacement de chaque carte rangee : {carte: classeur, page, pochette}."""
        out: Dict[str, dict] = {}

        def note(card_id: str, binder: Binder, position: int) -> None:
            out.setdefault(card_id, {
                "binder_id": binder.id, "binder_name": binder.name,
                "page": position // binder.pockets + 1, "pocket": position % binder.pockets + 1,
            })

        for binder in self.binders:
            for slot in self.slots[binder.id]:
                if self.filled[slot.id]:
                    note(slot.card_id, binder, slot.position)
        for binder in self.binders:
            for position, card in enumerate(self.auto.get(binder.id, [])):
                note(card.id, binder, position)
        for binder in self.binders:
            if binder.kind == "set":
                for position, card in enumerate(self.set_cards(binder)):
                    if card.id in self.quantity:
                        note(card.id, binder, position)
        return out

    def unfiled(self) -> List[str]:
        """Cartes possedees qui ne sont dans aucun classeur. Un double d'une
        carte deja rangee n'est pas « a ranger »."""
        placed = self.places()
        return [card_id for card_id in self.quantity if card_id not in placed]

    def suggestions(self) -> dict:
        """De quoi creer un classeur automatique en un geste."""
        people, colors, rares = Counter(), Counter(), 0
        for card in self.cards.values():
            rares += is_rare(card)
            if card.character:
                people[card.character] += 1
            colors.update(card.colors)
        return {
            "rares": rares,
            "characters": [{"value": name, "count": n} for name, n in people.most_common(40)],
            "colors": [{"value": name, "count": n} for name, n in colors.most_common()],
        }

    def card_entry(self, card_id: str) -> dict:
        return {
            "quantity": self.quantity[card_id],
            "value_eur": self.value.get(card_id),
            "card": card_to_dict(self.cards[card_id]),
        }


def place_of(db: Session, card_id: str) -> Optional[dict]:
    """Emplacement d'une carte. Toute la collection n'est relue que si la carte
    est dans un classeur automatique : son rang y depend des autres."""
    shelf = Shelf(db, card_id)
    if any(shelf.auto.values()):
        shelf = Shelf(db)
    return shelf.places().get(card_id)


def place(db: Session, binder: Binder, position: int, card_id: str) -> None:
    slot = db.query(BinderSlot).filter_by(binder_id=binder.id, position=position).first()
    if slot is None:
        slot = BinderSlot(binder_id=binder.id, position=position)
        db.add(slot)
    slot.card_id = card_id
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
    db.commit()


def fill(db: Session, binder: Binder, order: str, rule: Optional[str] = None,
         value: Optional[str] = None) -> int:
    """Range les cartes sans classeur dans les pochettes libres, sans jamais
    deplacer celles qui y sont deja."""
    shelf = Shelf(db)
    card_ids = [c for c in shelf.unfiled() if follows(shelf.cards[c], rule, value)]
    if order == "value":
        card_ids.sort(key=lambda c: shelf.value.get(c, 0.0), reverse=True)
    elif order == "name":
        card_ids.sort(key=lambda c: (shelf.cards[c].name, set_order(shelf.cards[c])))
    else:
        card_ids.sort(key=lambda c: set_order(shelf.cards[c]))

    taken = {slot.position for slot in shelf.slots[binder.id]}
    position = 0
    for card_id in card_ids:
        while position in taken:
            position += 1
        db.add(BinderSlot(binder_id=binder.id, position=position, card_id=card_id))
        position += 1
    db.commit()
    return len(card_ids)
