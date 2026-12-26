"""Collection personnelle : valeur, ajouts, ventes, sauvegarde CSV."""
import csv
import io
import re
from datetime import datetime
from typing import Dict, List, Optional

from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.models import CatalogCard, CatalogSet, CollectionItem, CollectionSale, WishlistEntry
from app.services.catalog import card_to_dict

# Echelle Cardmarket. La tendance Cardmarket est portee par des cartes en
# Near Mint : on decote selon l'etat. Ce sont des ordres de grandeur usuels,
# pas des mesures — l'interface les presente comme une estimation.
CONDITION_COEF = {
    "MT": 1.0, "NM": 1.0, "EX": 0.85, "GD": 0.7, "LP": 0.55, "PL": 0.4, "PO": 0.25,
}
CONDITIONS = tuple(CONDITION_COEF)
# "normal" = la version standard de la carte, meme quand celle-ci n'existe
# qu'en holo : les autres valeurs ne servent qu'a distinguer un tirage.
VARIANTS = ("normal", "holo", "reverse", "firstEdition")
LANGUAGES = ("fr", "en", "jp", "de", "it", "es", "pt", "kr", "cn")

SALE_SPEEDS = (("rapide", 0.85), ("marche", 1.0), ("patient", 1.1))

_LABELS_VARIANT = {"holo": "Holo", "reverse": "Reverse", "firstEdition": "1ère édition"}
_LABELS_CONDITION = {
    "MT": "Mint", "NM": "Near Mint", "EX": "Excellent", "GD": "Bon",
    "LP": "Légèrement joué", "PL": "Joué", "PO": "Abîmé",
}
_LABELS_LANGUAGE = {
    "fr": "française", "en": "anglaise", "jp": "japonaise", "de": "allemande", "it": "italienne",
    "es": "espagnole", "pt": "portugaise", "kr": "coréenne", "cn": "chinoise",
}


def market_price(card: CatalogCard, variant: str) -> Optional[float]:
    if variant == "reverse" and card.price_reverse_eur is not None:
        return card.price_reverse_eur
    return card.price_eur


def unit_value(item: CollectionItem) -> Optional[float]:
    if item.manual_value_eur is not None:
        return item.manual_value_eur
    price = market_price(item.card, item.variant)
    return None if price is None else round(price * CONDITION_COEF.get(item.condition, 1.0), 2)


def load_items(db: Session) -> List[CollectionItem]:
    return (
        db.query(CollectionItem)
        .options(joinedload(CollectionItem.card).joinedload(CatalogCard.set))
        .order_by(CollectionItem.created_at.desc(), CollectionItem.id.desc())
        .all()
    )


def item_to_dict(item: CollectionItem) -> dict:
    return {
        "id": item.id,
        "variant": item.variant,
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
        if item.manual_value_eur is None and item.variant != "reverse" and item.card.avg30_eur:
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
    "card_id": None, "variant": "normal", "condition": "NM", "language": "fr",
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
    number = f"{card.local_id}/{card_set.count_official}" if card_set.count_official else card.local_id
    title_parts = [f"{card.name} {number}", card_set.name]
    if item.variant in _LABELS_VARIANT:
        title_parts.append(_LABELS_VARIANT[item.variant])
    title_parts.append(f"{item.condition} {item.language.upper()}")
    title = "Carte Pokémon " + " - ".join(title_parts)

    lines = [
        f"Carte Pokémon {card.name}",
        f"Extension : {card_set.name}" + (f" ({card_set.code})" if card_set.code else ""),
        f"Numéro : {number}",
    ]
    if card.rarity:
        lines.append(f"Rareté : {card.rarity}")
    if item.variant in _LABELS_VARIANT:
        lines.append(f"Version : {_LABELS_VARIANT[item.variant]}")
    lines += [
        f"Langue : {_LABELS_LANGUAGE.get(item.language, item.language)}",
        f"État : {_LABELS_CONDITION.get(item.condition, item.condition)} ({item.condition}), voir photos",
        "",
        "Envoi soigné sous sleeve et protection rigide.",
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
        card_id=item.card_id, card=item.card, variant=item.variant, condition=item.condition,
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
        db, sale.card, sale.quantity, variant=sale.variant, condition=sale.condition,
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
        "variant": sale.variant,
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
# CSV
# --------------------------------------------------------------------------

CSV_COLUMNS = [
    "id_carte", "extension", "code", "numero", "nom", "version", "etat", "langue",
    "quantite", "prix_achat", "valeur_manuelle", "a_vendre", "prix_demande", "notes",
    "valeur_unitaire",
]


def _csv_number(value: Optional[float]) -> str:
    return "" if value is None else f"{value:.2f}".replace(".", ",")


def export_csv(items: List[CollectionItem]) -> str:
    """Point-virgule et virgule decimale : s'ouvre tel quel dans un tableur
    regle en francais."""
    out = io.StringIO()
    writer = csv.writer(out, delimiter=";")
    writer.writerow(CSV_COLUMNS)
    for item in items:
        writer.writerow([
            item.card_id, item.card.set.name, item.card.set.code or "", item.card.local_id,
            item.card.name, item.variant, item.condition, item.language, item.quantity,
            _csv_number(item.purchase_price_eur), _csv_number(item.manual_value_eur),
            "oui" if item.for_sale else "", _csv_number(item.asking_price_eur),
            item.notes or "", _csv_number(unit_value(item)),
        ])
    return out.getvalue()


def _parse_number(raw: Optional[str]) -> Optional[float]:
    cleaned = re.sub(r"[€\s]", "", raw or "").replace(",", ".")
    if not cleaned:
        return None
    if not re.fullmatch(r"\d{1,7}(\.\d+)?", cleaned):
        raise ValueError(f"montant invalide « {raw} »")
    return float(cleaned)


def _choice(raw: str, default: str, allowed: tuple, label: str) -> str:
    """Valeur d'une liste fermee, sans tenir compte des majuscules."""
    wanted = (raw or default).lower()
    match = next((value for value in allowed if value.lower() == wanted), None)
    if match is None:
        raise ValueError(f"{label} « {raw} » inconnu(e), attendu : {', '.join(allowed)}")
    return match


def import_csv(db: Session, content: str) -> dict:
    """
    Ajoute les lignes d'un CSV a la collection. Une carte est retrouvee par
    `id_carte`, sinon par `code` + `numero`. Les lignes illisibles sont
    signalees une a une au lieu de faire echouer tout l'import.

    Tout est charge en memoire d'abord : a ~100 ms par aller-retour vers
    Neon, une requete par ligne ferait expirer l'import d'une grosse
    collection.
    """
    content = content.lstrip("\ufeff")
    header = content.split("\n", 1)[0]
    delimiter = max(";,\t", key=header.count)
    reader = csv.DictReader(io.StringIO(content), delimiter=delimiter)
    reader.fieldnames = [(name or "").strip().lower() for name in reader.fieldnames or []]
    if "id_carte" not in reader.fieldnames and not {"code", "numero"} <= set(reader.fieldnames):
        raise ValueError("Colonnes attendues : « id_carte », ou « code » et « numero ».")

    by_id, by_code = {}, {}
    for card, code in db.query(CatalogCard, CatalogSet.code).join(CatalogSet):
        by_id[card.id] = card
        by_code[((code or "").upper(), card.local_id.lstrip("0").upper())] = card
    held = {
        tuple(getattr(item, key) for key in _IDENTITY): item for item in db.query(CollectionItem)
    }

    added, errors, added_ids = 0, [], set()
    for line, raw in enumerate(reader, start=2):
        row = {key: value.strip() for key, value in raw.items() if isinstance(value, str)}
        if not any(row.values()):
            continue
        number = row.get("numero", "").split("/")[0].strip().lstrip("0").upper()
        card = by_id.get(row.get("id_carte")) or by_code.get((row.get("code", "").upper(), number))
        if card is None:
            label = row.get("nom") or row.get("id_carte") or f"{row.get('code')} {row.get('numero')}"
            errors.append(f"Ligne {line} : « {label} » introuvable dans le catalogue.")
            continue
        try:
            raw_quantity = row.get("quantite") or "1"
            if not re.fullmatch(r"[1-9]\d{0,2}", raw_quantity):
                raise ValueError(f"quantité invalide « {raw_quantity} »")
            identity = {
                "card_id": card.id,
                "variant": _choice(row.get("version", ""), "normal", VARIANTS, "version"),
                "condition": _choice(row.get("etat", ""), "NM", CONDITIONS, "état"),
                "language": _choice(row.get("langue", ""), "fr", LANGUAGES, "langue"),
                "purchase_price_eur": _parse_number(row.get("prix_achat")),
                "manual_value_eur": _parse_number(row.get("valeur_manuelle")),
                "notes": row.get("notes") or None,
            }
            asking = _parse_number(row.get("prix_demande"))
        except ValueError as exc:
            errors.append(f"Ligne {line} : {exc}.")
            continue
        key = tuple(identity.values())
        item = held[key] = _deposit(db, held.get(key), card, identity, int(raw_quantity))
        if row.get("a_vendre", "").lower() in ("oui", "1", "true"):
            item.for_sale, item.asking_price_eur = True, asking
        added += int(raw_quantity)
        added_ids.add(card.id)

    for entry in db.query(WishlistEntry):
        if entry.card_id in added_ids:
            db.delete(entry)
    db.commit()
    return {"added": added, "errors": errors}
