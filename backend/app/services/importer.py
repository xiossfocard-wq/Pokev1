"""
Lecture tolerante d'un export venu d'une autre application.

Chaque application a ses colonnes, son separateur et ses mots. Plutot que
d'imposer un modele, on reconnait les intitules usuels en francais et en
anglais, et a defaut on cherche un code de carte n'importe ou dans la ligne.
Rien n'est ajoute ici : la lecture rend une proposition, ligne par ligne, que
l'on corrige a l'ecran avant de valider.
"""
import csv
import io
import math
import re
from typing import Dict, List, Optional

from sqlalchemy.orm import Session

from app.collectors.onepiece_cards import slugify
from app.matching.onepiece import find_codes, find_set_code, find_version, plain
from app.models import CatalogCard
from app.services.catalog import card_to_dict, search_cards, versions_of
from app.services.collection import CONDITIONS

MAX_ROWS = 10_000
MAX_SUGGESTED = 200   # lignes sans code pour lesquelles on cherche par le nom

# Intitules reconnus, en slug. L'ordre des champs departage les ambigus.
_HEADERS = {
    "card_id": {"id-carte", "card-id", "cardid"},
    "code": {
        "code", "numero", "number", "card-number", "cardnumber", "card-code", "n", "no", "num", "ref",
        "reference", "collector-number", "collectornumber", "numero-de-carte", "code-carte", "id",
        "card-no", "sku",
    },
    "name": {"nom", "name", "card-name", "cardname", "carte", "card", "titre", "title", "product-name", "personnage"},
    "set": {"extension", "set", "set-name", "set-code", "setname", "expansion", "serie", "series", "edition", "produit", "collection"},
    "version": {
        "version", "variant", "variante", "variation", "finish", "printing", "art", "type-de-carte",
        "rarete", "rarity", "parallel", "finition",
    },
    "condition": {"etat", "condition", "card-condition"},
    "language": {"langue", "language", "lang"},
    "quantity": {
        "quantite", "quantity", "qte", "qty", "count", "nombre", "nb", "exemplaires", "total-quantity",
        "owned", "possede", "amount", "copies",
    },
    "purchase": {
        "prix-achat", "prix-d-achat", "purchase-price", "buy-price", "cost", "price-paid", "achat",
        "prix-paye", "price-bought", "average-cost-paid", "acquisition-price",
    },
    "market": {
        "valeur-unitaire", "valeur", "value", "market-price", "prix", "price", "prix-marche", "cote",
        "trend", "prix-du-marche", "current-price", "market-value",
    },
    "manual_value": {"valeur-manuelle"},
    "for_sale": {"a-vendre", "for-sale"},
    "asking": {"prix-demande", "asking-price"},
    "notes": {"notes", "note", "commentaire", "comment"},
}

_CONDITIONS = {
    "mint": "MT", "neuf": "MT", "neuve": "MT", "near mint": "NM", "quasi neuf": "NM", "comme neuf": "NM",
    "excellent": "EX", "good": "GD", "bon": "GD", "bon etat": "GD", "tres bon etat": "EX",
    "light played": "LP", "lightly played": "LP", "legerement joue": "LP", "played": "PL", "joue": "PL",
    "moderately played": "PL", "heavily played": "PO", "poor": "PO", "abime": "PO", "damaged": "PO",
    "mp": "PL", "hp": "PO", "dmg": "PO", "m": "MT",
}
_LANGUAGES = (
    ("fr", ("fr", "fra", "french", "francais", "francaise", "vf")),
    ("en", ("en", "eng", "english", "anglais", "anglaise", "us")),
    ("jp", ("jp", "ja", "jap", "jpn", "japanese", "japonais", "japonaise")),
    ("cn", ("cn", "zh", "chn", "chinese", "chinois", "chinoise")),
    ("kr", ("kr", "ko", "kor", "korean", "coreen", "coreenne")),
)


# Le fichier dit lui-meme que c'est la version ordinaire : rien a verifier.
_PLAIN = re.compile(r"\b(normale?|regular|standard)\b")


def _number(raw: str) -> Optional[float]:
    """« 1 234,50 € », « $3.20 » -> nombre. None si ce n'en est pas un."""
    cleaned = re.sub(r"[^\d,.]", "", raw or "")
    if "," in cleaned and "." in cleaned:
        cleaned = cleaned.replace("," if cleaned.rfind(".") > cleaned.rfind(",") else ".", "")
    cleaned = cleaned.replace(",", ".")
    return float(cleaned) if re.fullmatch(r"\d{1,7}(\.\d+)?", cleaned) else None


def _quantity(raw: str) -> int:
    found = re.search(r"\d{1,3}", raw or "")
    return max(1, int(found.group(0))) if found else 1


def _condition(raw: str) -> str:
    text = plain(raw)
    if text.upper() in CONDITIONS:
        return text.upper()
    return _CONDITIONS.get(text, "NM")


def _language(raw: str) -> Optional[str]:
    words = plain(raw).split()
    return next((code for code, names in _LANGUAGES if any(w in names for w in words)), None)


def _table(content: str) -> tuple:
    """(champ -> numero de colonne, lignes de cellules)."""
    content = content.lstrip("\ufeff").replace("\r\n", "\n").replace("\r", "\n")
    first = content.split("\n", 1)[0]
    if first.lower().startswith("sep="):   # ligne ajoutee par certains tableurs
        content = content.split("\n", 1)[1] if "\n" in content else ""
        first = content.split("\n", 1)[0]
    delimiter = max(";,\t|", key=first.count)
    rows = [
        (line, [cell.strip() for cell in cells])
        for line, cells in enumerate(csv.reader(io.StringIO(content), delimiter=delimiter), start=1)
        if any(cell.strip() for cell in cells)
    ]
    if not rows:
        raise ValueError("Le fichier est vide.")
    if len(rows) > MAX_ROWS:
        raise ValueError(f"Fichier trop long : {MAX_ROWS} lignes au maximum.")

    titles = [slugify(cell) for cell in rows[0][1]]
    columns: Dict[str, object] = {}
    for field, names in _HEADERS.items():
        position = next((i for i, t in enumerate(titles) if t in names and i not in columns.values()), None)
        if position is not None:
            columns[field] = position
    # Version, finition, rarete : souvent plusieurs colonnes, toutes utiles.
    columns["hints"] = [i for i, t in enumerate(titles) if t in _HEADERS["version"]]
    # Une premiere ligne qui contient deja un code de carte est une carte.
    if find_codes(" ".join(rows[0][1])) or len(columns) == 1:
        return {}, rows
    return columns, rows[1:]


def _read(cells: List[str], columns: Dict[str, object]) -> dict:
    """Champs utiles d'une ligne, quelle que soit la forme du fichier."""
    get = lambda field: cells[columns[field]] if field in columns and columns[field] < len(cells) else ""  # noqa: E731
    line = " ".join(cells)
    if not columns:
        free = find_codes(line)
        rest = line
        for code in free:   # les chiffres du code ne sont pas une quantite
            rest = re.sub(re.escape(code).replace(r"\-", r"[\s_-]*"), " ", rest, flags=re.IGNORECASE)
        count = re.search(r"(?:^|\s)x?\s?(\d{1,3})\s?x?(?=\s|$)", rest, re.IGNORECASE)
        return {
            "label": line, "codes": free, "hint": line, "set": "", "language": _language(rest),
            "quantity": int(count.group(1)) if count and int(count.group(1)) else 1,
        }

    codes = find_codes(get("code")) or find_codes(get("card_id"))
    if not codes and re.fullmatch(r"\D{0,3}\d{1,3}", get("code")):
        # Extension et numero dans deux colonnes : « OP05 » + « 119 ».
        set_code = find_set_code(get("set"))
        if set_code:
            codes = [f"{set_code}-{int(re.sub(r'[^0-9]', '', get('code'))):03d}"]
    codes = codes or find_codes(line)
    return {
        "label": " ".join(filter(None, [get("code"), get("name")])) or line,
        "card_id": get("card_id") or get("code"),
        "codes": codes,
        "name": get("name"),
        "hint": " ".join([cells[i] for i in columns["hints"] if i < len(cells)] + [get("name")]),
        "set": get("set"),
        "language": _language(get("language")),
        "quantity": _quantity(get("quantity")),
        "condition": _condition(get("condition")),
        "purchase_price_eur": _number(get("purchase")),
        "manual_value_eur": _number(get("manual_value")),
        "market": _number(get("market")),
        "for_sale": plain(get("for_sale")) in ("oui", "yes", "true", "1"),
        "asking_price_eur": _number(get("asking")),
        "notes": get("notes") or None,
    }


def _choose(row: dict, cards: List[CatalogCard]) -> tuple:
    """(carte, raison de verifier) parmi les versions d'un code."""
    by_id = {card.id: card for card in cards}
    raw_id = (row.get("card_id") or "").replace("_P", "_p").replace("_R", "_r")
    options = [raw_id, f"en-{raw_id}"] if row["language"] in (None, "fr") else [f"en-{raw_id}", raw_id]
    if raw_id.startswith("en-") or "_" in raw_id:
        exact = next((by_id[o] for o in options if o in by_id), None)
        if exact is not None:
            return exact, None

    # Une extension nommee dans le fichier ecarte les reeditions.
    set_code = find_set_code(row["set"])
    pool = [c for c in cards if set_code and set_code in (c.set.code or "").split("+")] or cards

    version = find_version(row["hint"])
    if version:
        same = [c for c in pool if c.version == version] or [c for c in cards if c.version == version]
        if same:
            return same[0], "plusieurs versions possibles" if len(same) > 1 else None
    normal = next((c for c in pool if c.version == "normale"), pool[0])
    if version:
        return normal, "version introuvable, la normale est proposée"
    if len(cards) == 1 or _PLAIN.search(plain(row["hint"])):
        return normal, None

    market = row.get("market")
    if market:
        priced = [c for c in pool if c.price_eur]
        if priced:
            best = min(priced, key=lambda c: abs(math.log(market / c.price_eur)))
            if best is not normal and normal.price_eur and market > 3 * normal.price_eur and market >= 3:
                return best, "version devinée d'après le prix du fichier"
        return normal, None
    if any((c.price_eur or 0) >= 10 and (c.price_eur or 0) > 5 * (normal.price_eur or 0) for c in pool):
        return normal, "une version bien plus chère existe"
    return normal, None


def preview(db: Session, content: str) -> dict:
    """Propose une carte par ligne, sans rien enregistrer."""
    columns, table = _table(content)
    rows = [{"line": line, **_read(cells, columns)} for line, cells in table]
    versions = versions_of(db, sorted({row["codes"][0] for row in rows if row["codes"]}))

    out, cards, searched = [], {}, 0
    for row in rows:
        found = versions.get(row["codes"][0], []) if row["codes"] else []
        card, reason = _choose(row, found) if found else (None, None)
        if card is None:
            reason = "code absent du catalogue" if row["codes"] else "aucun code de carte lisible"
            if row.get("name") and searched < MAX_SUGGESTED:
                searched += 1
                found = search_cards(db, row["name"], limit=6)
        options = found if card is None or reason else []
        for option in options + ([card] if card else []):
            cards.setdefault(option.id, card_to_dict(option))
        out.append({
            "line": row["line"],
            "label": row["label"][:120],
            "status": "unknown" if card is None else "check" if reason else "ok",
            "reason": reason,
            "card_id": card.id if card else None,
            "options": [option.id for option in options],
            "quantity": row["quantity"],
            "condition": row.get("condition") or "NM",
            # Une extension jamais sortie en francais : « FR » est une valeur
            # par defaut de l'autre application, pas une information.
            "language": "en" if card and card.set.language == "en" and row["language"] in (None, "fr")
            else row["language"] or "fr",
            "purchase_price_eur": row.get("purchase_price_eur"),
            "manual_value_eur": row.get("manual_value_eur"),
            "for_sale": bool(row.get("for_sale")),
            "asking_price_eur": row.get("asking_price_eur"),
            "notes": row.get("notes"),
        })
    return {"rows": out, "cards": cards}
