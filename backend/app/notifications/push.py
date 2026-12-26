"""
Alertes sur le telephone (Web Push), sans compte ni application a installer.

Chaque appareil confie une adresse chez Google, Mozilla, Apple ou Microsoft
et deux cles. Le message est chiffre pour cet appareil seul : le relais ne
peut pas le lire. La paire de cles du serveur (VAPID) est creee au premier
besoin puis gardee en base, car en changer couperait tous les abonnements.
"""
import json
import logging
from datetime import datetime
from typing import List
from urllib.parse import urlparse

import requests
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec
from py_vapid.utils import b64urlencode
from pywebpush import WebPushException, webpush
from sqlalchemy.orm import Session

from app.config import settings
from app.models import AppSettings, PushSubscription

logger = logging.getLogger(__name__)

_KEYS = "push_keys"
MAX_DEVICES = 20
TIMEOUT = 15
# Un telephone eteint pour la nuit doit recevoir l'alerte au reveil.
KEEP_SECONDS = 24 * 3600

# L'adresse vient du navigateur et le serveur y envoie une requete : on
# n'accepte que les relais connus, jamais une adresse quelconque.
_RELAYS = (
    "fcm.googleapis.com", "push.services.mozilla.com", "push.apple.com", "notify.windows.com",
)


def is_known_relay(endpoint: str) -> bool:
    address = urlparse(endpoint)
    host = address.hostname or ""
    return address.scheme == "https" and any(host == r or host.endswith(f".{r}") for r in _RELAYS)


def keys(db: Session) -> dict:
    row = db.get(AppSettings, _KEYS)
    if row is None:
        private = ec.generate_private_key(ec.SECP256R1())
        public = private.public_key().public_bytes(
            serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint
        )
        secret = private.private_numbers().private_value.to_bytes(32, "big")
        row = AppSettings(key=_KEYS, value={
            "public": b64urlencode(public), "private": b64urlencode(secret),
        })
        db.add(row)
        db.commit()
    return row.value


def has_devices(db: Session) -> bool:
    return db.query(PushSubscription.id).first() is not None


def subscribe(db: Session, endpoint: str, p256dh: str, auth: str, label: str) -> PushSubscription:
    device = db.query(PushSubscription).filter_by(endpoint=endpoint).first()
    if device is None:
        device = PushSubscription(endpoint=endpoint)
        db.add(device)
    device.p256dh, device.auth, device.label = p256dh, auth, label
    db.flush()
    # Un navigateur renouvelle parfois son adresse sans prevenir : les plus
    # anciennes finissent par s'effacer d'elles-memes.
    extra = db.query(PushSubscription).order_by(PushSubscription.id.desc()).offset(MAX_DEVICES).all()
    for old in extra:
        db.delete(old)
    db.commit()
    return device


def send(db: Session, title: str, body: str, url: str = "/") -> int:
    """Envoie a tous les appareils et rend le nombre de ceux qui l'ont recu."""
    devices: List[PushSubscription] = db.query(PushSubscription).all()
    if not devices:
        return 0
    message = json.dumps({"title": title, "body": body[:600], "url": url})
    secret = keys(db)["private"]
    reached = 0
    for device in devices:
        try:
            webpush(
                subscription_info={
                    "endpoint": device.endpoint, "keys": {"p256dh": device.p256dh, "auth": device.auth},
                },
                data=message, vapid_private_key=secret, vapid_claims={"sub": settings.push_contact},
                ttl=KEEP_SECONDS, timeout=TIMEOUT, headers={"Urgency": "high"},
            )
        except WebPushException as exc:
            status = getattr(exc.response, "status_code", None)
            logger.warning("Alerte telephone refusee (HTTP %s)", status)
            if status in (404, 410):   # desabonne ou desinstalle : l'adresse est morte
                db.delete(device)
        except (requests.RequestException, ValueError) as exc:
            logger.warning("Alerte telephone non envoyee (%s)", type(exc).__name__)
        else:
            device.last_sent_at = datetime.utcnow()
            reached += 1
    db.commit()
    return reached
