"""
Dernier passage du radar : quand, combien d'annonces, et sinon pourquoi.

Vinted refuse souvent les serveurs. Un radar vide sans explication laisse
croire qu'aucune carte n'est en vente : on garde donc la raison pour l'ecran.
"""
from datetime import datetime
from typing import Optional

from sqlalchemy.orm import Session

from app.config import settings
from app.models import AppSettings

_KEY = "radar_status"


def record(db: Session, seen: int, added: int, trouble: Optional[Exception]) -> None:
    now = datetime.utcnow().isoformat()
    previous = (db.get(AppSettings, _KEY) or AppSettings(value={})).value
    ok = trouble is None or seen > 0
    db.merge(AppSettings(key=_KEY, value={
        "at": now,
        "ok": ok,
        "ok_at": now if ok else previous.get("ok_at"),
        "seen": seen,
        "added": added,
        "code": None if ok else getattr(trouble, "code", "error"),
        "message": None if ok else str(trouble),
    }))
    db.commit()


def read(db: Session) -> dict:
    row = db.get(AppSettings, _KEY)
    empty = {"at": None, "ok": None, "ok_at": None, "seen": 0, "added": 0, "code": None, "message": None}
    return {"enabled": settings.vinted_enabled, **empty, **(row.value if row else {})}
