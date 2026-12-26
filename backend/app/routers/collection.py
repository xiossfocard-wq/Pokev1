"""Catalogue, collection, classeurs et recherches : tout ce qui est a toi."""
from typing import Literal, Optional

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Response
from pydantic import BaseModel, Field
from sqlalchemy import nullslast
from sqlalchemy.orm import Session, joinedload

from app.collectors.tcgdex import DIGITAL_SERIES
from app.config import settings
from app.core.access import require_access
from app.database import SessionLocal, get_db
from app.models import (
    Binder, BinderSlot, CatalogCard, CatalogSet, CollectionItem, CollectionSale, WishlistEntry,
)
from app.services import binders, catalog, collection, wishlist

router = APIRouter(prefix="/api", tags=["collection"], dependencies=[Depends(require_access)])

Variant = Literal[collection.VARIANTS]
Condition = Literal[collection.CONDITIONS]
Language = Literal[collection.LANGUAGES]
Money = Optional[float]
MAX_PRICE = 1_000_000
MAX_POSITION = 5_000


class ItemIn(BaseModel):
    card_id: str
    variant: Variant = "normal"
    condition: Condition = "NM"
    language: Language = "fr"
    quantity: int = Field(1, ge=1, le=999)
    purchase_price_eur: Money = Field(None, ge=0, le=MAX_PRICE)
    manual_value_eur: Money = Field(None, ge=0, le=MAX_PRICE)
    notes: Optional[str] = Field(None, max_length=2000)


class ItemPatch(BaseModel):
    """Seuls les champs envoyes sont modifies ; `null` efface un prix."""
    variant: Optional[Variant] = None
    condition: Optional[Condition] = None
    language: Optional[Language] = None
    quantity: Optional[int] = Field(None, ge=1, le=999)
    purchase_price_eur: Money = Field(None, ge=0, le=MAX_PRICE)
    manual_value_eur: Money = Field(None, ge=0, le=MAX_PRICE)
    notes: Optional[str] = Field(None, max_length=2000)
    for_sale: Optional[bool] = None
    asking_price_eur: Money = Field(None, ge=0, le=MAX_PRICE)


_NULLABLE = {"purchase_price_eur", "manual_value_eur", "notes", "asking_price_eur"}


class QuickIn(BaseModel):
    card_id: str
    delta: Literal[1, -1]


class SaleIn(BaseModel):
    quantity: int = Field(1, ge=1)
    unit_price_eur: float = Field(ge=0, le=MAX_PRICE)
    fees_eur: float = Field(0.0, ge=0, le=MAX_PRICE)
    platform: Optional[str] = Field(None, max_length=32)


class ImportIn(BaseModel):
    csv: str = Field(max_length=5_000_000)


class BinderIn(BaseModel):
    name: str = Field(min_length=1, max_length=128)
    color: str = Field("ember", max_length=16)
    kind: Literal["free", "set"] = "free"
    set_id: Optional[str] = None
    include_secret: bool = True
    pockets: Literal[4, 9, 12] = 9


class BinderPatch(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=128)
    color: Optional[str] = Field(None, max_length=16)
    include_secret: Optional[bool] = None
    pockets: Optional[Literal[4, 9, 12]] = None


class SlotIn(BaseModel):
    position: int = Field(ge=0, le=MAX_POSITION)
    card_id: str
    variant: Variant = "normal"


class MoveIn(BaseModel):
    source: int = Field(ge=0, le=MAX_POSITION)
    target: int = Field(ge=0, le=MAX_POSITION)


class WishIn(BaseModel):
    card_id: str
    max_price_eur: Money = Field(None, ge=0, le=MAX_PRICE)


class WishPatch(BaseModel):
    max_price_eur: Money = Field(None, ge=0, le=MAX_PRICE)


def _get(db: Session, model, key, label: str):
    row = db.get(model, key)
    if row is None:
        raise HTTPException(status_code=404, detail=f"{label} introuvable.")
    return row


def _price_card(card_id: str) -> None:
    db = SessionLocal()
    try:
        catalog.refresh_prices(db, [card_id])
    finally:
        db.close()


def _price_later(tasks: BackgroundTasks, card: CatalogCard) -> None:
    """Une carte ajoutee avant que son prix soit connu passe devant la file."""
    if card.price_checked_at is None and settings.catalog_sync_enabled:
        tasks.add_task(_price_card, card.id)


# --------------------------------------------------------------------------
# Catalogue
# --------------------------------------------------------------------------

@router.get("/catalog/sets")
def list_sets(db: Session = Depends(get_db)):
    owned = collection.owned_by_set(db)
    rows = db.query(CatalogSet).order_by(nullslast(CatalogSet.release_date.desc()), CatalogSet.name)
    return {
        "status": catalog.catalog_status(db),
        "sets": [
            {**catalog.set_to_dict(row), "owned_count": owned.get(row.id, 0)}
            for row in rows
            if row.series_id not in DIGITAL_SERIES and row.cards_synced_at is not None
        ],
    }


@router.get("/catalog/sets/{set_id}")
def get_set(set_id: str, tasks: BackgroundTasks, db: Session = Depends(get_db)):
    card_set = _get(db, CatalogSet, set_id, "Extension")
    if card_set.cards_synced_at is None and settings.catalog_sync_enabled:
        catalog.sync_set(db, set_id)
    if settings.catalog_sync_enabled:
        stale = catalog.start_set_pricing(db, set_id)
        if stale:
            tasks.add_task(catalog.run_set_pricing, set_id, stale)

    cards = (
        db.query(CatalogCard).options(joinedload(CatalogCard.set)).filter_by(set_id=set_id).all()
    )
    owned = collection.owned_by_card(db)
    wished = {row[0] for row in db.query(WishlistEntry.card_id)}
    return {
        **catalog.set_to_dict(card_set),
        "refreshing_prices": catalog.is_pricing(set_id),
        "cards": [
            {**catalog.card_to_dict(c), "owned": owned.get(c.id, 0), "wished": c.id in wished}
            for c in sorted(cards, key=catalog.sort_key)
        ],
    }


@router.get("/catalog/search")
def search(q: str = Query(min_length=1, max_length=100), db: Session = Depends(get_db)):
    owned = collection.owned_by_card(db)
    wished = {row[0] for row in db.query(WishlistEntry.card_id)}
    return [
        {**catalog.card_to_dict(c), "owned": owned.get(c.id, 0), "wished": c.id in wished}
        for c in catalog.search_cards(db, q)
    ]


@router.get("/catalog/cards/{card_id}")
def get_card(card_id: str, tasks: BackgroundTasks, db: Session = Depends(get_db)):
    card = _get(db, CatalogCard, card_id, "Carte")
    _price_later(tasks, card)
    items = (
        db.query(CollectionItem).filter_by(card_id=card_id).order_by(CollectionItem.id).all()
    )
    entry = db.query(WishlistEntry).filter_by(card_id=card_id).first()
    return {
        **catalog.card_to_dict(card),
        "items": [collection.item_to_dict(i) for i in items],
        "wish": {"id": entry.id, "max_price_eur": entry.max_price_eur} if entry else None,
        "offers": [wishlist.offer_to_dict(l) for l in wishlist.offers_for(db, card)],
        "search_query": wishlist.hunt_query(card),
    }


# --------------------------------------------------------------------------
# Collection
# --------------------------------------------------------------------------

@router.get("/collection")
def get_collection(db: Session = Depends(get_db)):
    items = collection.load_items(db)
    return {
        "protected": bool(settings.access_code),
        "summary": collection.summarize(items),
        "items": [collection.item_to_dict(i) for i in items],
    }


@router.post("/collection", status_code=201)
def add_to_collection(body: ItemIn, tasks: BackgroundTasks, db: Session = Depends(get_db)):
    fields = body.model_dump()
    card = _get(db, CatalogCard, fields.pop("card_id"), "Carte")
    _price_later(tasks, card)
    return collection.item_to_dict(collection.add_item(db, card, **fields))


@router.post("/collection/quick")
def quick_add(body: QuickIn, tasks: BackgroundTasks, db: Session = Depends(get_db)):
    """Ajout ou retrait en un geste depuis la grille d'une extension."""
    card = _get(db, CatalogCard, body.card_id, "Carte")
    if body.delta > 0:
        collection.add_item(db, card)
        _price_later(tasks, card)
    else:
        collection.remove_one(db, card.id)
    return {"card_id": card.id, "owned": collection.owned_by_card(db).get(card.id, 0)}


@router.get("/collection/export.csv")
def export_collection(db: Session = Depends(get_db)):
    # Le BOM fait reconnaitre l'UTF-8 aux tableurs : sans lui, « Évoli »
    # s'ouvre en « Ã‰voli ».
    content = "\ufeff" + collection.export_csv(collection.load_items(db))
    return Response(content, media_type="text/csv; charset=utf-8")


@router.post("/collection/import")
def import_collection(body: ImportIn, db: Session = Depends(get_db)):
    try:
        return collection.import_csv(db, body.csv)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.get("/collection/sales")
def list_sales(db: Session = Depends(get_db)):
    rows = (
        db.query(CollectionSale)
        .options(joinedload(CollectionSale.card).joinedload(CatalogCard.set))
        .order_by(CollectionSale.sold_at.desc(), CollectionSale.id.desc()).all()
    )
    sales = [collection.sale_to_dict(s) for s in rows]
    return {
        "revenue_eur": round(sum(s["unit_price_eur"] * s["quantity"] - s["fees_eur"] for s in sales), 2),
        "profit_eur": round(sum(s["profit_eur"] or 0.0 for s in sales), 2),
        "profit_unknown_count": sum(1 for s in sales if s["profit_eur"] is None),
        "sales": sales,
    }


@router.delete("/collection/sales/{sale_id}", status_code=204)
def cancel_sale(sale_id: int, db: Session = Depends(get_db)):
    collection.cancel_sale(db, _get(db, CollectionSale, sale_id, "Vente"))


@router.patch("/collection/{item_id}")
def update_item(item_id: int, body: ItemPatch, db: Session = Depends(get_db)):
    item = _get(db, CollectionItem, item_id, "Carte de la collection")
    for key, value in body.model_dump(exclude_unset=True).items():
        if value is not None or key in _NULLABLE:
            setattr(item, key, value)
    db.commit()
    return collection.item_to_dict(item)


@router.delete("/collection/{item_id}", status_code=204)
def delete_item(item_id: int, db: Session = Depends(get_db)):
    db.delete(_get(db, CollectionItem, item_id, "Carte de la collection"))
    db.commit()


@router.get("/collection/{item_id}/sale-kit")
def get_sale_kit(item_id: int, db: Session = Depends(get_db)):
    return collection.sale_kit(_get(db, CollectionItem, item_id, "Carte de la collection"))


@router.post("/collection/{item_id}/sell", status_code=201)
def sell_item(item_id: int, body: SaleIn, db: Session = Depends(get_db)):
    item = _get(db, CollectionItem, item_id, "Carte de la collection")
    if body.quantity > item.quantity:
        raise HTTPException(
            status_code=400, detail=f"Tu n'as que {item.quantity} exemplaire(s) de cette carte."
        )
    return collection.sale_to_dict(collection.sell(db, item, **body.model_dump()))


# --------------------------------------------------------------------------
# Classeurs
# --------------------------------------------------------------------------

@router.get("/binders")
def list_binders(db: Session = Depends(get_db)):
    shelf = binders.Shelf(db)
    return {
        "binders": [shelf.describe(b) for b in shelf.binders],
        "unfiled_count": len(shelf.unfiled()),
    }


@router.post("/binders", status_code=201)
def create_binder(body: BinderIn, db: Session = Depends(get_db)):
    if body.kind == "set":
        if not body.set_id:
            raise HTTPException(status_code=400, detail="Choisis l'extension de ce classeur.")
        _get(db, CatalogSet, body.set_id, "Extension")
    else:
        body.set_id = None
    binder = Binder(**body.model_dump())
    db.add(binder)
    db.commit()
    return binders.Shelf(db).describe(binder)


@router.get("/binders/unfiled")
def list_unfiled(everything: bool = False, db: Session = Depends(get_db)):
    """Cartes a ranger ; avec `everything`, toutes les cartes possedees."""
    shelf = binders.Shelf(db)
    copies = list(shelf.quantity) if everything else shelf.unfiled()
    return [shelf.copy_to_dict(copy) for copy in copies]


@router.get("/binders/{binder_id}")
def get_binder(binder_id: int, db: Session = Depends(get_db)):
    binder = _get(db, Binder, binder_id, "Classeur")
    shelf = binders.Shelf(db)
    slots = shelf.contents(binder)
    return {
        **shelf.describe(binder, slots), "slots": slots, "unfiled_count": len(shelf.unfiled()),
    }


@router.patch("/binders/{binder_id}")
def update_binder(binder_id: int, body: BinderPatch, db: Session = Depends(get_db)):
    binder = _get(db, Binder, binder_id, "Classeur")
    for key, value in body.model_dump(exclude_none=True).items():
        setattr(binder, key, value)
    db.commit()
    return binders.Shelf(db).describe(binder)


@router.delete("/binders/{binder_id}", status_code=204)
def delete_binder(binder_id: int, db: Session = Depends(get_db)):
    """Supprime le classeur, jamais les cartes : elles redeviennent « a ranger »."""
    db.delete(_get(db, Binder, binder_id, "Classeur"))
    db.commit()


def _free_binder(db: Session, binder_id: int) -> Binder:
    binder = _get(db, Binder, binder_id, "Classeur")
    if binder.kind != "free":
        raise HTTPException(
            status_code=400,
            detail="Un classeur d'extension se remplit tout seul depuis ta collection.",
        )
    return binder


@router.put("/binders/{binder_id}/slots", status_code=204)
def put_slot(binder_id: int, body: SlotIn, db: Session = Depends(get_db)):
    binder = _free_binder(db, binder_id)
    _get(db, CatalogCard, body.card_id, "Carte")
    binders.place(db, binder, body.position, body.card_id, body.variant)


@router.delete("/binders/{binder_id}/slots/{position}", status_code=204)
def clear_slot(binder_id: int, position: int, db: Session = Depends(get_db)):
    binder = _free_binder(db, binder_id)
    db.query(BinderSlot).filter_by(binder_id=binder.id, position=position).delete()
    db.commit()


@router.post("/binders/{binder_id}/move", status_code=204)
def move_slot(binder_id: int, body: MoveIn, db: Session = Depends(get_db)):
    binders.move(db, _free_binder(db, binder_id), body.source, body.target)


@router.post("/binders/{binder_id}/fill")
def fill_binder(
    binder_id: int, order: Literal["set", "value", "name"] = "set", db: Session = Depends(get_db),
):
    return {"placed": binders.fill(db, _free_binder(db, binder_id), order)}


# --------------------------------------------------------------------------
# Recherches
# --------------------------------------------------------------------------

@router.get("/wishlist")
def list_wishlist(db: Session = Depends(get_db)):
    return {
        "alerts_enabled": bool(
            (settings.telegram_bot_token and settings.telegram_chat_id)
            or (settings.smtp_host and settings.notification_email_to)
        ),
        "entries": [wishlist.entry_to_dict(db, e) for e in wishlist.load_entries(db)],
    }


@router.post("/wishlist", status_code=201)
def add_wish(body: WishIn, tasks: BackgroundTasks, db: Session = Depends(get_db)):
    card = _get(db, CatalogCard, body.card_id, "Carte")
    entry = db.query(WishlistEntry).filter_by(card_id=card.id).first()
    if entry is None:
        entry = WishlistEntry(card_id=card.id)
        db.add(entry)
    entry.max_price_eur = body.max_price_eur
    db.commit()
    _price_later(tasks, card)
    return {"id": entry.id, "max_price_eur": entry.max_price_eur}


@router.patch("/wishlist/{entry_id}")
def update_wish(entry_id: int, body: WishPatch, db: Session = Depends(get_db)):
    entry = _get(db, WishlistEntry, entry_id, "Recherche")
    entry.max_price_eur = body.max_price_eur
    db.commit()
    return {"id": entry.id, "max_price_eur": entry.max_price_eur}


@router.delete("/wishlist/{entry_id}", status_code=204)
def delete_wish(entry_id: int, db: Session = Depends(get_db)):
    db.delete(_get(db, WishlistEntry, entry_id, "Recherche"))
    db.commit()
