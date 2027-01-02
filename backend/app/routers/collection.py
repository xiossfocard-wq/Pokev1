"""Catalogue, collection, classeurs et recherches : tout ce qui est a toi."""
import json
from datetime import datetime
from typing import List, Literal, Optional

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Response
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session, joinedload, undefer

from app.core.access import managed_by, require_access
from app.database import get_db
from app.models import (
    Binder, BinderSlot, CatalogCard, CatalogSet, CollectionItem, CollectionSale, WishlistEntry,
)
from app.notifications import is_configured
from app.scheduler import after_prices_job
from app.services import (
    binders, catalog, checker, collection, explore, ideas, importer, marks, movers, radar_status, scanner,
    wishlist,
)
from app.settings_service import load_app_settings

router = APIRouter(prefix="/api", tags=["collection"], dependencies=[Depends(require_access)])

Condition = Literal[collection.CONDITIONS]
Language = Literal[collection.LANGUAGES]
Money = Optional[float]
MAX_PRICE = 1_000_000
MAX_POSITION = 5_000


class ItemFields(BaseModel):
    condition: Condition = "NM"
    language: Language = "fr"
    quantity: int = Field(1, ge=1, le=999)
    purchase_price_eur: Money = Field(None, ge=0, le=MAX_PRICE)
    manual_value_eur: Money = Field(None, ge=0, le=MAX_PRICE)
    notes: Optional[str] = Field(None, max_length=2000)


class ItemIn(ItemFields):
    card_id: str


class ItemPatch(BaseModel):
    """Seuls les champs envoyes sont modifies ; `null` efface un prix."""
    condition: Optional[Condition] = None
    language: Optional[Language] = None
    quantity: Optional[int] = Field(None, ge=1, le=999)
    purchase_price_eur: Money = Field(None, ge=0, le=MAX_PRICE)
    manual_value_eur: Money = Field(None, ge=0, le=MAX_PRICE)
    notes: Optional[str] = Field(None, max_length=2000)
    for_sale: Optional[bool] = None
    asking_price_eur: Money = Field(None, ge=0, le=MAX_PRICE)


_NULLABLE = {"purchase_price_eur", "manual_value_eur", "notes", "asking_price_eur"}


class MarkIn(BaseModel):
    id: str = Field(min_length=16, max_length=64)
    card_id: str = Field(max_length=48)
    action: Literal["add", "remove", "wish", "unwish"]
    item: Optional[ItemFields] = None
    max_price_eur: Money = Field(None, ge=0, le=MAX_PRICE)


class MarksIn(BaseModel):
    marks: List[MarkIn] = Field(min_length=1, max_length=50)


class QuickIn(BaseModel):
    card_id: str
    delta: Literal[1, -1]


class SaleIn(BaseModel):
    quantity: int = Field(1, ge=1)
    unit_price_eur: float = Field(ge=0, le=MAX_PRICE)
    fees_eur: float = Field(0.0, ge=0, le=MAX_PRICE)
    platform: Optional[str] = Field(None, max_length=32)


class PreviewIn(BaseModel):
    csv: str = Field(min_length=1, max_length=5_000_000)


class ImportRow(ItemIn):
    for_sale: bool = False
    asking_price_eur: Money = Field(None, ge=0, le=MAX_PRICE)


class ImportIn(BaseModel):
    rows: List[ImportRow] = Field(max_length=importer.MAX_ROWS)


class BinderIn(BaseModel):
    name: str = Field(min_length=1, max_length=128)
    color: str = Field("mer", max_length=16)
    kind: Literal["free", "set", "auto"] = "free"
    set_id: Optional[str] = None
    include_versions: bool = True
    rule: Optional[Literal[binders.RULES]] = None
    rule_value: Optional[str] = Field(None, max_length=256)
    pockets: Literal[4, 9, 12] = 9


class BinderPatch(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=128)
    color: Optional[str] = Field(None, max_length=16)
    include_versions: Optional[bool] = None
    pockets: Optional[Literal[4, 9, 12]] = None


class SlotIn(BaseModel):
    position: int = Field(ge=0, le=MAX_POSITION)
    card_id: str


class FillIn(BaseModel):
    order: Literal["set", "value", "name"] = "set"
    rule: Optional[Literal[binders.RULES]] = None
    rule_value: Optional[str] = Field(None, max_length=256)


class MoveIn(BaseModel):
    source: int = Field(ge=0, le=MAX_POSITION)
    target: int = Field(ge=0, le=MAX_POSITION)


class WishIn(BaseModel):
    card_id: str
    max_price_eur: Money = Field(None, ge=0, le=MAX_PRICE)


class WishPatch(BaseModel):
    max_price_eur: Money = Field(None, ge=0, le=MAX_PRICE)


class WishesIn(BaseModel):
    card_ids: List[str] = Field(min_length=1, max_length=200)


class CheckIn(BaseModel):
    text: str = Field(min_length=2, max_length=4000)


class ScanIn(BaseModel):
    """Cartes lues, pochette par pochette ; `null` pour une pochette vide."""
    cards: List[Optional[str]] = Field(min_length=1, max_length=200)
    add: Literal["all", "missing", "none"] = "all"
    binder_id: Optional[int] = None
    page: int = Field(1, ge=1, le=400)


def _get(db: Session, model, key, label: str):
    row = db.get(model, key)
    if row is None:
        raise HTTPException(status_code=404, detail=f"{label} introuvable.")
    return row


def _written(body: dict) -> Response:
    """Pour les reponses de plusieurs milliers de cartes : FastAPI inspecterait
    chaque valeur, ce qui prend plus de temps que de lire la base."""
    text = json.dumps(
        body, ensure_ascii=False, allow_nan=False, separators=(",", ":"), default=datetime.isoformat
    )
    return Response(text, media_type="application/json")


# --------------------------------------------------------------------------
# Catalogue
# --------------------------------------------------------------------------

@router.get("/catalog/sets")
def list_sets(db: Session = Depends(get_db)):
    owned = collection.owned_by_set(db)
    covers = catalog.set_covers(db)
    rows = db.query(CatalogSet).options(undefer(CatalogSet.profit)).order_by(CatalogSet.position, CatalogSet.id)
    return {
        "status": catalog.catalog_status(db),
        "sets": [
            {
                **catalog.set_to_dict(row), "owned_count": owned.get(row.id, 0), "cover": covers.get(row.id),
                "profit": row.profit,
            }
            for row in rows
        ],
    }


@router.get("/catalog/sets/{set_id}")
def get_set(set_id: str, db: Session = Depends(get_db)):
    card_set = _get(db, CatalogSet, set_id, "Extension")
    cards = (
        db.query(CatalogCard).options(joinedload(CatalogCard.set)).filter_by(set_id=set_id).all()
    )
    return {
        **catalog.set_to_dict(card_set),
        "cards": collection.with_ownership(db, sorted(cards, key=catalog.in_set_order)),
        "sealed": card_set.sealed or [],
        "profit": card_set.profit,
        "prices_at": catalog.prices_at(db),
    }


@router.get("/catalog/explore")
def explore_catalog(db: Session = Depends(get_db)):
    """Personnages et equipages, avec ton avancement dans chacun."""
    return explore.overview(db)


def _group(db: Session, name: str, cards: List[CatalogCard]) -> Response:
    if not cards:
        raise HTTPException(status_code=404, detail="Aucune carte trouvée.")
    cards.sort(key=catalog.set_order)
    return _written({"name": name, "cards": collection.with_ownership(db, cards)})


# Le nom passe en parametre et non dans le chemin : certains contiennent une
# barre oblique ou une esperluette.
@router.get("/catalog/explore/character")
def explore_character(name: str = Query(min_length=1, max_length=256), db: Session = Depends(get_db)):
    return _group(db, name, explore.character_cards(db, name))


@router.get("/catalog/explore/crew")
def explore_crew(key: str = Query(min_length=1, max_length=128), db: Session = Depends(get_db)):
    return _group(db, *explore.crew_cards(db, key))


@router.get("/catalog/ideas")
def get_ideas(budget: float = Query(20.0, gt=0, le=100_000), db: Session = Depends(get_db)):
    """De belles cartes sous ce prix. Garde pour les pages ouvertes avant les fourchettes."""
    return {"sections": ideas.daily(db, high=budget), "prices_at": catalog.prices_at(db)}


class IdeasIn(BaseModel):
    low: float = Field(0.0, ge=0, le=1_000_000)
    high: Optional[float] = Field(None, gt=0, le=1_000_000)
    seen: List[str] = Field(default_factory=list, max_length=5000)


@router.post("/catalog/ideas")
def draw_ideas(body: IdeasIn, db: Session = Depends(get_db)):
    """De belles cartes dans cette fourchette, parmi celles que tu n'as ni possedees ni deja vues."""
    sections = ideas.daily(db, body.low, body.high, body.seen)
    # Tout a ete vu : on repart du debut.
    restarted = not sections and bool(body.seen)
    if restarted:
        sections = ideas.daily(db, body.low, body.high)
    return {"sections": sections, "restarted": restarted, "prices_at": catalog.prices_at(db)}


@router.post("/catalog/prices/refresh")
def refresh_prices(background_tasks: BackgroundTasks, db: Session = Depends(get_db)):
    """Relit tout de suite les prix Cardmarket."""
    changed = catalog.refresh_prices_now(db)
    if changed is None:
        raise HTTPException(status_code=503, detail="Cardmarket ne répond pas. Les prix d'avant sont gardés.")
    if changed:
        background_tasks.add_task(after_prices_job)
    return {"changed": changed, "prices_at": catalog.prices_at(db)}


@router.get("/catalog/scan")
def scan_list(db: Session = Depends(get_db)):
    """Liste compacte de toutes les cartes, pour le scanner."""
    return _written(scanner.card_list(db))


@router.post("/scan")
def save_scan(body: ScanIn, db: Session = Depends(get_db)):
    """Ajoute les cartes lues a la collection et les range dans un classeur."""
    binder = None if body.binder_id is None else _free_binder(db, body.binder_id)
    return scanner.save(db, body.cards, body.add, binder, body.page)


@router.post("/check")
def check_listing(body: CheckIn, db: Session = Depends(get_db)):
    """Retrouve la carte d'une annonce d'apres son lien ou son titre."""
    return checker.check(db, body.text)


@router.get("/catalog/search")
def search(q: str = Query(min_length=1, max_length=100), db: Session = Depends(get_db)):
    return collection.with_ownership(db, catalog.search_cards(db, q))


@router.get("/catalog/cards/{card_id}")
def get_card(card_id: str, db: Session = Depends(get_db)):
    card = _get(db, CatalogCard, card_id, "Carte")
    items = (
        db.query(CollectionItem).filter_by(card_id=card_id).order_by(CollectionItem.id).all()
    )
    entry = db.query(WishlistEntry).filter_by(card_id=card_id).first()
    versions = catalog.versions_of(db, [card.code])[card.code]
    return {
        **catalog.card_to_dict(card),
        "items": [collection.item_to_dict(i) for i in items],
        "place": binders.place_of(db, card_id) if items else None,
        "versions": collection.with_ownership(db, [c for c in versions if c.id != card.id]),
        "wish": {"id": entry.id, "max_price_eur": entry.max_price_eur} if entry else None,
        "offers": [wishlist.offer_to_dict(l) for l in wishlist.offers_for(db, card)],
        "search_query": wishlist.hunt_query(card),
    }


# --------------------------------------------------------------------------
# Collection
# --------------------------------------------------------------------------

@router.get("/collection")
def get_collection(db: Session = Depends(get_db)):
    shelf = binders.Shelf(db)
    summary = collection.summarize(shelf.items)
    places = shelf.places()
    body = {
        "protected": managed_by(db) is not None,
        "summary": summary,
        "movers": movers.movers(shelf.items, load_app_settings(db)["value_alert_percent"]),
        "items": [
            {**collection.item_to_dict(i), "place": places.get(i.card_id)} for i in shelf.items
        ],
    }
    # En dernier : apres un enregistrement, la session oublie les cartes lues et
    # les redemanderait une par une.
    collection.record_value(db, summary)
    return _written({**body, "history": collection.value_history(db)})


@router.post("/collection", status_code=201)
def add_to_collection(body: ItemIn, db: Session = Depends(get_db)):
    fields = body.model_dump()
    card = _get(db, CatalogCard, fields.pop("card_id"), "Carte")
    return collection.item_to_dict(collection.add_item(db, card, **fields))


@router.post("/marks")
def apply_marks(body: MarksIn, db: Session = Depends(get_db)):
    """Cartes cochees et favoris gardes par un appareil. Renvoyer deux fois le
    meme changement ne le compte qu'une fois."""
    return {"unknown": marks.apply(db, [mark.model_dump() for mark in body.marks])}


@router.post("/collection/quick")
def quick_add(body: QuickIn, db: Session = Depends(get_db)):
    """Ajout ou retrait en un geste depuis la grille d'une extension."""
    card = _get(db, CatalogCard, body.card_id, "Carte")
    if body.delta > 0:
        collection.add_item(db, card, language=card.set.language)
    else:
        collection.remove_one(db, card.id)
    return {"card_id": card.id, "owned": collection.owned_by_card(db).get(card.id, 0)}


@router.get("/collection/export.csv")
def export_collection(db: Session = Depends(get_db)):
    # Le BOM fait reconnaitre l'UTF-8 aux tableurs : sans lui, « Évoli »
    # s'ouvre en « Ã‰voli ».
    content = "\ufeff" + collection.export_csv(collection.load_items(db))
    return Response(content, media_type="text/csv; charset=utf-8")


@router.post("/collection/import/preview")
def preview_import(body: PreviewIn, db: Session = Depends(get_db)):
    """Lit un fichier et propose une carte par ligne, sans rien enregistrer."""
    try:
        return _written(importer.preview(db, body.csv))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.post("/collection/import")
def import_collection(body: ImportIn, db: Session = Depends(get_db)):
    """Enregistre les lignes validees a l'ecran."""
    return {"added": collection.add_many(db, [row.model_dump() for row in body.rows])}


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
    if body.kind == "auto":
        if body.rule is None or (body.rule != "rares" and not body.rule_value):
            raise HTTPException(status_code=400, detail="Choisis ce que ce classeur doit contenir.")
    else:
        body.rule = None
    if body.rule in (None, "rares"):
        body.rule_value = None
    binder = Binder(**body.model_dump())
    db.add(binder)
    db.commit()
    return binders.Shelf(db).describe(binder)


@router.get("/binders/unfiled")
def list_unfiled(everything: bool = False, db: Session = Depends(get_db)):
    """Cartes a ranger ; avec `everything`, toutes les cartes possedees."""
    shelf = binders.Shelf(db)
    card_ids = list(shelf.quantity) if everything else shelf.unfiled()
    return [shelf.card_entry(card_id) for card_id in card_ids]


@router.get("/binders/suggestions")
def binder_suggestions(db: Session = Depends(get_db)):
    """Personnages et couleurs de ta collection, les plus presents d'abord."""
    return binders.Shelf(db).suggestions()


@router.get("/binders/{binder_id}")
def get_binder(binder_id: int, db: Session = Depends(get_db)):
    binder = _get(db, Binder, binder_id, "Classeur")
    shelf = binders.Shelf(db)
    slots = shelf.contents(binder)
    return _written({
        **shelf.describe(binder, slots), "slots": slots, "unfiled_count": len(shelf.unfiled()),
    })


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
            detail="Ce classeur se remplit tout seul depuis ta collection.",
        )
    return binder


@router.put("/binders/{binder_id}/slots", status_code=204)
def put_slot(binder_id: int, body: SlotIn, db: Session = Depends(get_db)):
    binder = _free_binder(db, binder_id)
    _get(db, CatalogCard, body.card_id, "Carte")
    binders.place(db, binder, body.position, body.card_id)


@router.delete("/binders/{binder_id}/slots/{position}", status_code=204)
def clear_slot(binder_id: int, position: int, db: Session = Depends(get_db)):
    binder = _free_binder(db, binder_id)
    db.query(BinderSlot).filter_by(binder_id=binder.id, position=position).delete()
    db.commit()


@router.post("/binders/{binder_id}/move", status_code=204)
def move_slot(binder_id: int, body: MoveIn, db: Session = Depends(get_db)):
    binders.move(db, _free_binder(db, binder_id), body.source, body.target)


@router.post("/binders/{binder_id}/fill")
def fill_binder(binder_id: int, body: FillIn, db: Session = Depends(get_db)):
    binder = _free_binder(db, binder_id)
    return {"placed": binders.fill(db, binder, body.order, body.rule, body.rule_value)}


# --------------------------------------------------------------------------
# Recherches
# --------------------------------------------------------------------------

@router.get("/wishlist")
def list_wishlist(db: Session = Depends(get_db)):
    entries = wishlist.load_entries(db)
    offers = wishlist.offers_by_card(db, [entry.card for entry in entries])
    return {
        "alerts_enabled": is_configured(db),
        "radar": radar_status.read(db),
        "entries": [wishlist.entry_to_dict(entry, offers[entry.card_id]) for entry in entries],
    }


@router.post("/wishlist", status_code=201)
def add_wish(body: WishIn, db: Session = Depends(get_db)):
    card = _get(db, CatalogCard, body.card_id, "Carte")
    entry = wishlist.add(db, card, body.max_price_eur)
    return {"id": entry.id, "max_price_eur": entry.max_price_eur}


@router.post("/wishlist/many")
def add_wishes(body: WishesIn, db: Session = Depends(get_db)):
    """Cherche plusieurs cartes d'un coup, au prix du marche."""
    cards = db.query(CatalogCard).filter(CatalogCard.id.in_(body.card_ids)).all()
    return {"added": wishlist.add_many(db, cards)}


@router.patch("/wishlist/{entry_id}")
def update_wish(entry_id: int, body: WishPatch, db: Session = Depends(get_db)):
    entry = _get(db, WishlistEntry, entry_id, "Recherche")
    wishlist.set_max_price(entry, body.max_price_eur)
    db.commit()
    return {"id": entry.id, "max_price_eur": entry.max_price_eur}


@router.delete("/wishlist/cards/{card_id}", status_code=204)
def unwish_card(card_id: str, db: Session = Depends(get_db)):
    """Retire une carte des favoris depuis le catalogue ; sans effet si elle n'y est pas."""
    entry = db.query(WishlistEntry).filter_by(card_id=card_id).first()
    if entry is not None:
        db.delete(entry)
        db.commit()


@router.delete("/wishlist/{entry_id}", status_code=204)
def delete_wish(entry_id: int, db: Session = Depends(get_db)):
    db.delete(_get(db, WishlistEntry, entry_id, "Recherche"))
    db.commit()
