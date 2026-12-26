"""Code d'acces, alertes sur le telephone, reprise de l'ancienne app."""
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core import access
from app.core.access import require_access
from app.database import get_db
from app.models import PushSubscription
from app.notifications import Alert, channels, notify, push
from app.services import old_app

router = APIRouter(prefix="/api", tags=["account"])
private = [Depends(require_access)]


class AccessIn(BaseModel):
    """`null` retire le code."""
    code: Optional[str] = Field(None, min_length=access.MIN_LENGTH, max_length=128)


class DeviceIn(BaseModel):
    endpoint: str = Field(max_length=1024)
    p256dh: str = Field(min_length=80, max_length=128)
    auth: str = Field(min_length=16, max_length=64)
    label: str = Field("Appareil", min_length=1, max_length=64)


class OldAppIn(BaseModel):
    """Reponses de l'ancienne app, telles quelles."""
    cartes: List[dict] = Field(default_factory=list, max_length=20_000)
    suivi: List[dict] = Field(default_factory=list, max_length=20_000)


@router.get("/access")
def get_access(db: Session = Depends(get_db)):
    return {"managed_by": access.managed_by(db)}


@router.put("/access", dependencies=private)
def change_access(body: AccessIn, db: Session = Depends(get_db)):
    """Choisit, change ou retire le code. Il faut deja connaitre l'actuel."""
    if access.managed_by(db) == "server":
        raise HTTPException(
            status_code=409,
            detail="Le code est fixé par la variable ACCESS_CODE du serveur : change-le là-bas.",
        )
    access.change(db, body.code)
    return {"managed_by": access.managed_by(db)}


def _device(device: PushSubscription) -> dict:
    return {
        "id": device.id, "label": device.label, "created_at": device.created_at,
        "last_sent_at": device.last_sent_at,
    }


@router.get("/alerts", dependencies=private)
def get_alerts(db: Session = Depends(get_db)):
    devices = db.query(PushSubscription).order_by(PushSubscription.id)
    return {
        "public_key": push.keys(db)["public"],
        "channels": channels(),
        "devices": [_device(d) for d in devices],
    }


@router.post("/alerts/devices", status_code=201, dependencies=private)
def add_device(body: DeviceIn, db: Session = Depends(get_db)):
    if not push.is_known_relay(body.endpoint):
        raise HTTPException(status_code=400, detail="Ce navigateur utilise un service de notification inconnu.")
    return _device(push.subscribe(db, **body.model_dump()))


@router.delete("/alerts/devices/{device_id}", status_code=204, dependencies=private)
def remove_device(device_id: int, db: Session = Depends(get_db)):
    db.query(PushSubscription).filter_by(id=device_id).delete()
    db.commit()


@router.post("/alerts/test", dependencies=private)
def test_alerts(db: Session = Depends(get_db)):
    """Envoie une alerte d'essai sur tous les canaux."""
    return {"sent": notify(db, Alert(
        "🏴‍☠️ Les alertes marchent",
        ["Tu seras prévenu ici d'une bonne affaire ou d'une carte qui bouge."],
        "/settings",
    ))}


@router.get("/old-app", dependencies=private)
def old_app_status(db: Session = Depends(get_db)):
    return {"imported_at": old_app.imported_at(db)}


@router.post("/old-app", dependencies=private)
def import_old_app(body: OldAppIn, db: Session = Depends(get_db)):
    return old_app.bring_back(db, body.cartes, body.suivi)
