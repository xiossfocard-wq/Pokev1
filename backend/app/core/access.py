"""
Code d'acces a la collection.

Le radar n'affiche que des annonces publiques ; la collection, elle, contient
ce que tu possedes, ce que tu as paye et ce que tu vends, et peut etre
modifiee. Des que ACCESS_CODE est defini, toutes les routes concernees
exigent l'en-tete `X-Access-Code`.
"""
import hmac
from typing import Optional
from urllib.parse import unquote

from fastapi import Header, HTTPException

from app.config import settings


def require_access(x_access_code: Optional[str] = Header(None)) -> None:
    if not settings.access_code:
        return
    # Le navigateur envoie le code en percent-encoding : un en-tete HTTP ne
    # transporte pas les accents. Comparaison sur des octets, car
    # compare_digest refuse les chaines non ASCII.
    supplied = unquote(x_access_code or "").encode("utf-8")
    if not hmac.compare_digest(supplied, settings.access_code.encode("utf-8")):
        raise HTTPException(status_code=401, detail="Code d'accès requis ou incorrect.")
