"""
Code d'acces a la collection.

Le radar n'affiche que des annonces publiques ; la collection, elle, contient
ce que tu possedes, ce que tu as paye et ce que tu vends, et peut etre
modifiee. Des qu'un code existe, toutes les routes concernees exigent
l'en-tete `X-Access-Code`.

Le code vient de la variable ACCESS_CODE du serveur, ou a defaut de l'ecran
Reglages. Dans ce second cas la base ne garde que son empreinte salee : la
lire ne donne pas le code. ACCESS_CODE garde toujours la priorite, c'est la
porte de secours quand on a oublie le sien.
"""
import hashlib
import hmac
import os
import secrets
import time
from collections import deque
from typing import Optional
from urllib.parse import unquote

from fastapi import Depends, Header, HTTPException
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.models import AppSettings

_KEY = "access_code"
_ROUNDS = 200_000
MIN_LENGTH = 6

# Vingt erreurs en dix minutes, tous visiteurs confondus : assez pour se
# tromper, bien trop peu pour deviner. Un appareil deja reconnu n'est jamais
# concerne.
MAX_FAILURES = 20
FAILURE_WINDOW = 600


class _Memory:
    """Ce que le serveur retient entre deux requetes."""

    def __init__(self):
        self.secret = os.urandom(32)       # change a chaque demarrage
        self.known: set = set()            # codes deja verifies, sous forme d'empreinte
        self.failures: deque = deque()
        self.stored: Optional[dict] = None
        self.loaded = False

    def load(self, db: Session) -> Optional[dict]:
        if not self.loaded:   # une requete de moins vers la base a chaque appel
            row = db.get(AppSettings, _KEY)
            self.stored, self.loaded = (row.value if row else None), True
        return self.stored

    def fingerprint(self, code: str) -> bytes:
        return hmac.new(self.secret, code.encode("utf-8"), "sha256").digest()


_memory = _Memory()


def reset() -> None:
    """Oublie tout : au changement de code, et entre deux tests."""
    global _memory
    _memory = _Memory()


def _derive(code: str, salt: str) -> str:
    return hashlib.pbkdf2_hmac("sha256", code.encode("utf-8"), bytes.fromhex(salt), _ROUNDS).hex()


def managed_by(db: Session) -> Optional[str]:
    """« server » (variable ACCESS_CODE), « app » (Reglages) ou None."""
    if settings.access_code:
        return "server"
    return "app" if _memory.load(db) else None


def change(db: Session, code: Optional[str]) -> None:
    """Choisit un nouveau code, ou le supprime avec None."""
    if code is None:
        db.query(AppSettings).filter_by(key=_KEY).delete()
    else:
        salt = secrets.token_hex(16)
        db.merge(AppSettings(key=_KEY, value={"salt": salt, "hash": _derive(code, salt)}))
    db.commit()
    reset()


def _matches(db: Session, code: str) -> bool:
    if settings.access_code:
        return hmac.compare_digest(code.encode("utf-8"), settings.access_code.encode("utf-8"))
    stored = _memory.load(db)
    return hmac.compare_digest(_derive(code, stored["salt"]), stored["hash"])


def require_access(x_access_code: Optional[str] = Header(None), db: Session = Depends(get_db)) -> None:
    if managed_by(db) is None:
        return
    # Le navigateur envoie le code en percent-encoding : un en-tete HTTP ne
    # transporte pas les accents.
    code = unquote(x_access_code or "")
    fingerprint = _memory.fingerprint(code)
    if fingerprint in _memory.known:
        return
    now = time.time()
    while _memory.failures and _memory.failures[0] < now - FAILURE_WINDOW:
        _memory.failures.popleft()
    if code and len(_memory.failures) >= MAX_FAILURES:
        raise HTTPException(status_code=429, detail="Trop d'essais. Réessaie dans dix minutes.")
    if code and _matches(db, code):
        _memory.known.add(fingerprint)
        return
    if code:
        _memory.failures.append(now)
    raise HTTPException(status_code=401, detail="Code d'accès requis ou incorrect.")
