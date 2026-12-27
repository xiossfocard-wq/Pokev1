"""Collection personnelle : valeur, ajouts, ventes, sauvegarde CSV."""
import csv
import io
from datetime import datetime
from typing import Dict, List, Optional

from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.models import (
    CatalogCard, CollectionItem, CollectionSale, CollectionValue, WishlistEntry,
)
from app.services.catalog import RARITY_LABELS, VERSION_LABELS, card_to_dict

# Echelle Cardmarket. La tendance Cardmarket est portee par des cartes en
# Near Mint : on decote selon l'etat. Ce sont des ordres de grandeur usuels,
# pas des mesures — l'interface les presente comme une estimation.
CONDITION_COEF = {
    "MT": 1.0, "NM": 1.0, "EX": 0.85, "GD": 0.7, "LP": 0.55, "PL": 0.4, "PO": 0.25,
}
CONDITIONS = tuple(CONDITION_COEF)
LANGUAGES = ("fr", "en", "jp", "cn", "kr")
# Editions asiatiques : Cardmarket les vend sur des fiches a part.
ASIAN = ("jp", "cn", "kr")

SALE_SPEEDS = (("rapide", 0.85), ("marche", 1.0), ("patient", 1.1))

_LABELS_CONDITION = {
    "MT": "Mint", "NM": "Near Mint", "EX": "Excellent", "GD": "Bon",
    "LP": "Légèrement joué", "PL": "Joué", "PO": "Abîmé",
}
_LABELS_LANGUAGE = {
    "fr": "française", "en": "anglaise", "jp": "japonaise", "cn": "chinoise", "kr": "coréenne",
}


def market_price(card: CatalogCard, language: str) -> Optional[float]:
    if language in ASIAN and card.price_asia_eur is not None:
        return card.price_asia_eur
    return card.price_eur


def unit_value(item: CollectionItem) -> Optional[float]:
    if item.manual_value_eur is not None:
        return item.manual_value_eur
    price = market_price(item.card, item.language)
    return None if price is None else round(price * CONDITION_COEF.get(item.condition, 1.0), 2)


def load_items(db: Session, card_id: Optional[str] = None) -> List[CollectionItem]:
    """Toute la collection, ou les exemplaires d'une seule carte."""
    rows = (
        db.query(CollectionItem)
        .options(joinedload(CollectionItem.card).joinedload(CatalogCard.set))
        .order_by(CollectionItem.created_at.desc(), CollectionItem.id.desc())
    )
    return rows.all() if card_id is None else rows.filter(CollectionItem.card_id == card_id).all()


def item_to_dict(item: CollectionItem) -> dict:
    return {
        "id": item.id,
        "condition": item.condition,
        "language": item.language,
        "quantity": item.quantity,
        "purchase_price_eur": item.purchase_price_eur,
        "manual_value_eur": item.manual_value_eur,
        "notes": item.notes,
        "for_sale": item.for_sale,
        "asking_price_eur": item.asking_price_eur,
        "created_at": item.created_at,
        "unit_value_eur": unit_value(item),
        "card": card_to_dict(item.card),
    }


def summarize(items: List[CollectionItem]) -> dict:
    value, invested, invested_value, month_ago, month_now = 0.0, 0.0, 0.0, 0.0, 0.0
    unpriced = 0
    for item in items:
        unit = unit_value(item)
        if unit is None:
            unpriced += item.quantity
            continue
        value += unit * item.quantity
        # La plus-value ne compare que les cartes dont on connait le prix
        # d'achat : melanger les autres la gonflerait artificiellement.
        if item.purchase_price_eur is not None:
            invested += item.purchase_price_eur * item.quantity
            invested_value += unit * item.quantity
        if item.manual_value_eur is None and item.language not in ASIAN and item.card.avg30_eur:
            coef = CONDITION_COEF.get(item.condition, 1.0) * item.quantity
            month_ago += item.card.avg30_eur * coef
            month_now += (item.card.price_eur or 0.0) * coef
    return {
        "total_value_eur": round(value, 2),
        "cards_count": sum(i.quantity for i in items),
        "distinct_count": len({i.card_id for i in items}),
        "unpriced_count": unpriced,
        "invested_eur": round(invested, 2) if invested else None,
        "gain_eur": round(invested_value - invested, 2) if invested else None,
        "trend_30d_eur": round(month_now - month_ago, 2) if month_ago else None,
        "for_sale_count": sum(i.quantity for i in items if i.for_sale),
    }


def owned_by_card(db: Session) -> Dict[str, int]:
    rows = db.query(CollectionItem.card_id, func.sum(CollectionItem.quantity)).group_by(
        CollectionItem.card_id
    )
    return {card_id: int(quantity) for card_id, quantity in rows}


def with_ownership(db: Session, cards: List[CatalogCard]) -> List[dict]:
    """Cartes du catalogue, avec ce que tu en possedes et cherches."""
    owned = owned_by_card(db)
    wished = {row[0] for row in db.query(WishlistEntry.card_id)}
    return [
        {**card_to_dict(c), "owned": owned.get(c.id, 0), "wished": c.id in wished} for c in cards
    ]


def owned_by_set(db: Session) -> Dict[str, int]:
    """Nombre de cartes DIFFERENTES possedees par extension."""
    rows = (
        db.query(CatalogCard.set_id, func.count(func.distinct(CollectionItem.card_id)))
        .join(CollectionItem, CollectionItem.card_id == CatalogCard.id)
        .group_by(CatalogCard.set_id)
    )
    return {set_id: int(count) for set_id, count in rows}


# Deux exemplaires ne sont regroupes que si TOUT ceci est identique.
_IDENTITY = {
    "card_id": None, "condition": "NM", "language": "fr",
    "purchase_price_eur": None, "manual_value_eur": None, "notes": None,
}


def _deposit(db: Session, item: Optional[CollectionItem], card: CatalogCard,
             identity: dict, quantity: int) -> CollectionItem:
    if item is None:
        item = CollectionItem(card=card, quantity=0, for_sale=False, **identity)
        db.add(item)
    item.quantity += quantity
    return item


def add_item(db: Session, card: CatalogCard, quantity: int = 1, **fields) -> CollectionItem:
    """Ajoute des exemplaires, en les regroupant avec un lot strictement
    identique s'il existe. Retire la carte des recherches : elle est trouvee."""
    identity = {**_IDENTITY, **fields, "card_id": card.id}
    existing = db.query(CollectionItem).filter_by(**identity).first()
    item = _deposit(db, existing, card, identity, quantity)
    entry = db.query(WishlistEntry).filter_by(card_id=card.id).first()
    if entry is not None:
        db.delete(entry)
    db.commit()
    return item


def remove_one(db: Session, card_id: str) -> None:
    """Annule un ajout rapide : retire un exemplaire du lot le plus recent."""
    item = (
        db.query(CollectionItem).filter_by(card_id=card_id)
        .order_by(CollectionItem.id.desc()).first()
    )
    if item is None:
        return
    take(db, item, 1)
    db.commit()


def take(db: Session, item: CollectionItem, quantity: int) -> None:
    item.quantity -= quantity
    if item.quantity <= 0:
        db.delete(item)


# --------------------------------------------------------------------------
# Vente
# --------------------------------------------------------------------------

def round_price(value: float) -> float:
    """Arrondit comme on affiche un prix de vente : 3,40 / 27,50 / 142."""
    step = 0.1 if value < 5 else 0.5 if value < 50 else 1.0
    return round(max(step, round(value / step) * step), 2)


def sale_kit(item: CollectionItem) -> dict:
    """De quoi publier une annonce : prix conseilles, titre et description."""
    card, card_set = item.card, item.card.set
    version = "" if card.version == "normale" else VERSION_LABELS[card.version]
    title = " ".join(filter(None, [
        "Carte One Piece", card.name, card.code, version, f"{item.condition} {item.language.upper()}",
    ]))
    lines = [
        f"Carte One Piece Card Game : {card.name}",
        f"Numéro : {card.code}",
        f"Extension : {card_set.name}" + (f" ({card_set.code})" if card_set.code else ""),
        f"Rareté : {RARITY_LABELS.get(card.rarity, card.rarity)}",
    ]
    if version:
        lines.append(f"Version : {version}")
    lines += [
        f"Langue : {_LABELS_LANGUAGE.get(item.language, item.language)}",
        f"État : {_LABELS_CONDITION.get(item.condition, item.condition)} ({item.condition}), voir photos",
        "",
        "Carte officielle Bandai. Envoi soigné sous sleeve et protection rigide.",
        "Envoi groupé possible, regarde mes autres cartes.",
    ]

    value = unit_value(item)
    return {
        "title": title,
        "description": "\n".join(lines),
        "reference_eur": value,
        "prices": [] if value is None else [
            {"speed": speed, "price_eur": round_price(value * coef)} for speed, coef in SALE_SPEEDS
        ],
    }


def sell(db: Session, item: CollectionItem, quantity: int, unit_price_eur: float,
         fees_eur: float = 0.0, platform: Optional[str] = None) -> CollectionSale:
    sale = CollectionSale(
        card_id=item.card_id, card=item.card, condition=item.condition,
        language=item.language, quantity=quantity, unit_price_eur=unit_price_eur,
        fees_eur=fees_eur, purchase_price_eur=item.purchase_price_eur, platform=platform,
        sold_at=datetime.utcnow(),
    )
    db.add(sale)
    take(db, item, quantity)
    db.commit()
    return sale


def cancel_sale(db: Session, sale: CollectionSale) -> None:
    """Vente annulee : les exemplaires retournent dans la collection."""
    db.delete(sale)
    add_item(
        db, sale.card, sale.quantity, condition=sale.condition,
        language=sale.language, purchase_price_eur=sale.purchase_price_eur,
    )


def sale_profit(sale: CollectionSale) -> Optional[float]:
    if sale.purchase_price_eur is None:
        return None
    return round(
        (sale.unit_price_eur - sale.purchase_price_eur) * sale.quantity - sale.fees_eur, 2
    )


def sale_to_dict(sale: CollectionSale) -> dict:
    return {
        "id": sale.id,
        "condition": sale.condition,
        "language": sale.language,
        "quantity": sale.quantity,
        "unit_price_eur": sale.unit_price_eur,
        "fees_eur": sale.fees_eur,
        "purchase_price_eur": sale.purchase_price_eur,
        "platform": sale.platform,
        "sold_at": sale.sold_at,
        "profit_eur": sale_profit(sale),
        "card": card_to_dict(sale.card),
    }


# --------------------------------------------------------------------------
# Courbe de valeur
# --------------------------------------------------------------------------

def record_value(db: Session, summary: Optional[dict] = None) -> None:
    """Note la valeur du jour, en remplacant celle deja notee aujourd'hui.
    Rien tant que la collection est vide."""
    summary = summary or summarize(load_items(db))
    day = datetime.utcnow().date().isoformat()
    row = db.get(CollectionValue, day)
    if row is None:
        if not summary["cards_count"]:
            return
        row = CollectionValue(day=day)
        db.add(row)
    row.value_eur, row.cards_count = summary["total_value_eur"], summary["cards_count"]
    db.commit()


def value_history(db: Session, days: int = 365) -> List[dict]:
    rows = db.query(CollectionValue).order_by(CollectionValue.day.desc()).limit(days).all()
    return [{"day": r.day, "value_eur": r.value_eur} for r in reversed(rows)]


# --------------------------------------------------------------------------
# Sauvegarde et ajout en nombre
# --------------------------------------------------------------------------

CSV_COLUMNS = [
    "id_carte", "code", "nom", "version", "extension", "rarete", "etat", "langue", "quantite",
    "prix_achat", "valeur_manuelle", "a_vendre", "prix_demande", "notes", "valeur_unitaire",
]


def _csv_number(value: Optional[float]) -> str:
    return "" if value is None else f"{value:.2f}".replace(".", ",")


def export_csv(items: List[CollectionItem]) -> str:
    """Point-virgule et virgule decimale : s'ouvre tel quel dans un tableur
    regle en francais. Se reimporte tel quel (services/importer.py)."""
    out = io.StringIO()
    writer = csv.writer(out, delimiter=";")
    writer.writerow(CSV_COLUMNS)
    for item in items:
        card = item.card
        writer.writerow([
            item.card_id, card.code, card.name, VERSION_LABELS[card.version],
            card.set.code or card.set.name, card.rarity, item.condition, item.language, item.quantity,
            _csv_number(item.purchase_price_eur), _csv_number(item.manual_value_eur),
            "oui" if item.for_sale else "", _csv_number(item.asking_price_eur),
            item.notes or "", _csv_number(unit_value(item)),
        ])
    return out.getvalue()


def add_many(db: Session, rows: List[dict]) -> int:
    """
    Ajoute un import entier en une seule ecriture. Tout est charge en memoire
    d'abord : a ~100 ms par aller-retour vers Neon, une requete par ligne
    ferait expirer l'import d'une grosse collection.
    """
    wanted = {row["card_id"] for row in rows}
    cards = {
        card.id: card for card in db.query(CatalogCard) if card.id in wanted
    }
    held = {
        tuple(getattr(item, key) for key in _IDENTITY): item for item in db.query(CollectionItem)
    }
    added = 0
    for row in rows:
        card = cards.get(row["card_id"])
        if card is None:
            continue
        identity = {key: row.get(key, default) for key, default in _IDENTITY.items()}
        key = tuple(identity.values())
        item = held[key] = _deposit(db, held.get(key), card, identity, row["quantity"])
        if row.get("for_sale"):
            item.for_sale, item.asking_price_eur = True, row.get("asking_price_eur")
        added += row["quantity"]
    for entry in db.query(WishlistEntry):
        if entry.card_id in cards:
            db.delete(entry)
    db.commit()
    return added
