"""
Reprise de ce qui etait range dans l'ancienne app One Piece.

Elle designe une carte par son code et par un nom dont la fin donne la version
(« ...-parallele », « ...-parallele-2 »), et compte un exemplaire par ligne.
Rien n'y est modifie ni supprime : on ne fait que lire ce qu'elle affiche.
"""
import re
from datetime import datetime
from typing import List, Optional

from sqlalchemy.orm import Session

from app.matching.onepiece import find_version
from app.models import AppSettings, CatalogCard, WishlistEntry
from app.services import collection, wishlist
from app.services.catalog import versions_of

_KEY = "old_app_imported_at"
_RANK = re.compile(r"-(?:parallele|alternative|alt)(?:-(\d+))?$")
_CONDITIONS = {"NM": "NM", "LP": "LP", "MP": "PL", "HP": "PO", "DMG": "PO"}


def imported_at(db: Session) -> Optional[str]:
    row = db.get(AppSettings, _KEY)
    return row.value if row else None


def _pick(versions: List[CatalogCard], row: dict) -> Optional[CatalogCard]:
    if not versions:
        return None
    announced = find_version(row.get("display_name") or "")
    if announced in ("manga", "manga_rouge", "speciale", "wanted", "tresor"):
        named = next((c for c in versions if c.version == announced), None)
        if named is not None:
            return named
    rank = _RANK.search(row.get("name_slug") or "")
    if rank is None:
        return next((c for c in versions if c.version == "normale"), versions[0])
    # « -parallele » est la premiere illustration alternative de la liste
    # officielle (« _p1 »), « -parallele-2 » la deuxieme.
    suffix = f"_p{rank[1] or 1}"
    return (
        next((c for c in versions if c.id.endswith(suffix)), None)
        or next((c for c in versions if c.version != "normale"), versions[0])
    )


def bring_back(db: Session, owned: List[dict], watched: List[dict]) -> dict:
    """Ajoute les cartes possedees et suivies ; rend ce qui n'a pas ete reconnu."""
    versions = versions_of(db, list({r["card_code"] for r in owned + watched if r.get("card_code")}))
    unknown, rows = [], []
    for row in owned:
        card = _pick(versions.get(row.get("card_code"), []), row)
        if card is None:
            unknown.append(row.get("display_name") or row.get("name_slug") or "?")
            continue
        for copy in row.get("exemplaires") or []:
            rows.append({
                "card_id": card.id, "quantity": 1,
                "condition": _CONDITIONS.get(copy.get("etat"), "NM"),
                "language": card.set.language if row.get("language") is None else row["language"],
                "purchase_price_eur": copy.get("prix_paye"),
            })
    for row in rows:
        if row["language"] not in collection.LANGUAGES:
            row["language"] = "fr"
    added = collection.add_many(db, rows)

    have = {card_id for card_id in collection.owned_by_card(db)}
    known = {card_id for (card_id,) in db.query(WishlistEntry.card_id)}
    wished = 0
    for row in watched:
        card = _pick(versions.get(row.get("card_code"), []), row)
        if card is None:
            unknown.append(row.get("display_name") or row.get("name_slug") or "?")
        elif card.id not in have and card.id not in known:
            wishlist.add(db, card, row.get("prix_max"))
            known.add(card.id)
            wished += 1
    db.merge(AppSettings(key=_KEY, value=datetime.utcnow().isoformat()))
    db.commit()
    return {"added": added, "wished": wished, "unknown": unknown}
