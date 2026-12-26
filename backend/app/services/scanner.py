"""
Le scanner : on vise une carte avec la caméra, et l'application dit laquelle
c'est et ce qu'elle vaut.

Deux façons de la reconnaître :
- le texte lu par le navigateur (OCR) : on y cherche le code imprimé en bas
  à droite de la carte (« OP14-027 ») ; l'OCR confond souvent O et 0, I et 1,
  d'où la tolérance ;
- la photo envoyée au serveur, lue par Claude quand une clé
  ANTHROPIC_API_KEY est configurée : le code, le nom, la langue, et si
  c'est une illustration alternative.

Un même code désigne plusieurs cartes (l'ordinaire, la parallèle, le
manga, en français et en anglais) : on les rend toutes, avec leur cote, et
on met en avant celle qui correspond le mieux à ce qui a été lu.
"""
import base64
import json
import logging
import re
from typing import List, Optional

import requests
from sqlalchemy.orm import Session

from app.collectors.cardlist_fr import rang_de_parallele
from app.config import settings
from app.models import MarketCardPrice
from app.services import card_catalog

logger = logging.getLogger(__name__)

_VERSIONS = {0: "ordinaire", 1: "parallèle", 2: "manga"}
# Les codes imprimés : OP14-027, ST10-001, EB03-012, PRB02-005, P-045.
# L'OCR lit volontiers « 0P14-O27 » ou « OP14 027 ».
_CODE_TOLERANT = re.compile(
    r"(?<![A-Z0-9])(?P<prefixe>[O0]P|ST|EB|PRB|P)\s?(?P<serie>[0-9OIlS]{2})?\s?[-–_.]?\s?(?P<numero>[0-9OIlS]{3})(?![0-9])",
    re.I,
)
_CHIFFRES = str.maketrans({"O": "0", "o": "0", "I": "1", "l": "1", "S": "5"})

TAILLE_MAX_IMAGE = 6 * 1024 * 1024


def codes_dans(texte: str) -> List[str]:
    """Les codes de carte trouvés dans un texte, dans l'ordre, sans doublon.
    « 0P14-O27 » -> « OP14-027 » ; « P-045 » -> « P-045 »."""
    vus: List[str] = []
    for m in _CODE_TOLERANT.finditer(texte or ""):
        prefixe = m.group("prefixe").upper().replace("0", "O")
        serie = (m.group("serie") or "").translate(_CHIFFRES)
        numero = m.group("numero").translate(_CHIFFRES)
        if not numero.isdigit() or (serie and not serie.isdigit()):
            continue
        if prefixe == "P" and serie:
            continue   # « P14-027 » n'existe pas : bruit d'OCR
        if prefixe != "P" and not serie:
            continue
        code = f"{prefixe}{serie}-{numero}"
        if code not in vus:
            vus.append(code)
    return vus


def candidats(db: Session, code: str) -> List[dict]:
    """Toutes les cartes de ce code : françaises d'abord, puis par version."""
    lignes = db.query(MarketCardPrice).filter(MarketCardPrice.card_code == code.upper()).all()
    lignes.sort(key=lambda l: (l.language != "fr", rang_de_parallele(l.name_slug)))
    return [{**card_catalog.carte_en_dict(l), "version": _VERSIONS.get(rang_de_parallele(l.name_slug), "variante"),
             "rang": rang_de_parallele(l.name_slug)} for l in lignes]


def depuis_texte(db: Session, texte: str) -> dict:
    """Ce que le scanner retient d'un texte lu par OCR : le premier code qui
    existe au catalogue, et ses cartes."""
    codes = codes_dans(texte)
    for code in codes:
        cartes = candidats(db, code)
        if cartes:
            return {"code": code, "codes_lus": codes, "candidats": cartes}
    return {"code": None, "codes_lus": codes, "candidats": []}


# --- lecture par Claude --------------------------------------------------

_CONSIGNE = (
    "Tu identifies une carte One Piece Card Game sur une photo prise au téléphone. "
    "Lis le code imprimé en bas à droite (format OP14-027, ST10-001, EB03-012, PRB02-005 ou P-045), "
    "le nom du personnage, la langue du texte de règles (pas du nom : les noms ne sont pas traduits), "
    "et dis si c'est une illustration alternative (parallèle : illustration qui déborde du cadre, "
    "fond différent de l'impression ordinaire) ou une carte manga (planche de manga en noir et blanc). "
    "Si un élément est illisible, laisse-le vide plutôt que de deviner. "
    'Réponds UNIQUEMENT en JSON : {"code": "", "nom": "", "langue": "français|anglais|japonais|autre|", '
    '"version": "ordinaire|parallèle|manga|", "confiance": "low|medium|high"}'
)


def lecture_ia_disponible() -> bool:
    return bool(settings.anthropic_api_key)


def _decoder_image(image: str):
    """« data:image/jpeg;base64,… » ou base64 nu -> (données base64, type)."""
    m = re.match(r"^data:(image/(?:jpeg|png|webp));base64,(.+)$", image or "", re.S)
    type_media, donnees = (m.group(1), m.group(2)) if m else ("image/jpeg", image or "")
    brut = base64.b64decode(donnees, validate=False)
    if not brut:
        raise ValueError("image vide")
    if len(brut) > TAILLE_MAX_IMAGE:
        raise ValueError("image trop lourde (6 Mo au plus)")
    return base64.b64encode(brut).decode(), type_media


def lire_par_ia(image: str) -> dict:
    """Ce que Claude lit sur la photo. Lève ValueError si l'image est
    inutilisable, RuntimeError si l'appel échoue."""
    donnees, type_media = _decoder_image(image)
    try:
        reponse = requests.post(
            "https://api.anthropic.com/v1/messages",
            headers={"x-api-key": settings.anthropic_api_key, "anthropic-version": "2023-06-01",
                     "content-type": "application/json"},
            json={"model": settings.vision_model, "max_tokens": 300, "system": _CONSIGNE,
                  "messages": [{"role": "user", "content": [
                      {"type": "image", "source": {"type": "base64", "media_type": type_media, "data": donnees}},
                      {"type": "text", "text": "Quelle est cette carte ?"}]}]},
            timeout=60,
        )
        reponse.raise_for_status()
        texte = "".join(b.get("text", "") for b in reponse.json().get("content", []) if b.get("type") == "text")
    except requests.RequestException as erreur:
        # Le message d'origine peut citer la requête : on n'en garde que le type.
        raise RuntimeError(f"lecture par IA impossible ({type(erreur).__name__})") from None
    m = re.search(r"\{.*\}", texte, re.S)
    try:
        lu = json.loads(m.group(0)) if m else {}
    except json.JSONDecodeError:
        lu = {}
    return {k: str(lu.get(k) or "").strip() for k in ("code", "nom", "langue", "version", "confiance")}


def depuis_image(db: Session, image: str) -> dict:
    lu = lire_par_ia(image)
    resultat = depuis_texte(db, lu.get("code", ""))
    # La carte la plus probable : même version et même langue que la photo.
    langue = {"français": "fr", "anglais": "en"}.get(lu.get("langue", "").lower())
    for c in resultat["candidats"]:
        c["probable"] = (bool(lu.get("version")) and c["version"] == lu["version"]
                         and (langue is None or c.get("language") == langue))
    return {**resultat, "lu": lu}
