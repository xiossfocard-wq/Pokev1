"""
Catalogue par set, scanner, et mise à jour des prix à la demande.
"""
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.database import get_db
from app.services import scanner, sets
from app.services.price_index import index_stats

router = APIRouter(prefix="/api", tags=["catalogue"])


@router.get("/sets")
def les_sets(db: Session = Depends(get_db)):
    """Chaque set du catalogue : nombre de cartes, cartes chiffrées,
    fourchette de prix, et si ses prix peuvent être mis à jour."""
    return sets.liste_des_sets(db)


@router.get("/sets/{code}")
def un_set(code: str, db: Session = Depends(get_db)):
    """Toutes les cartes d'un set, dans l'ordre, avec leur cote."""
    resultat = sets.cartes_du_set(db, code)
    if resultat is None:
        raise HTTPException(status_code=404, detail="Set inconnu.")
    return resultat


# --- prix ----------------------------------------------------------------

@router.get("/prix/etat")
def etat_des_prix(db: Session = Depends(get_db)):
    """Date du dernier relevé, et avancement d'une mise à jour en cours."""
    from app.scheduler import PROGRESSION, rafraichissement_en_cours

    stats = index_stats(db)
    return {"en_cours": rafraichissement_en_cours(), "progression": dict(PROGRESSION),
            "prix_mis_a_jour_le": stats.get("prices_updated_at")}


@router.post("/prix/mettre-a-jour")
def mettre_a_jour_les_prix(set: Optional[str] = None):
    """Recharge les prix en arrière-plan : tous les sets (noms compris), ou
    un seul avec ?set=OP14. Rend la main tout de suite."""
    from app.scheduler import lancer_prix_d_un_set, lancer_sources_en_arriere_plan

    if set:
        try:
            statut = lancer_prix_d_un_set(set)
        except Exception as erreur:  # noqa: BLE001 - source injoignable
            raise HTTPException(status_code=502, detail=f"Source de prix injoignable ({type(erreur).__name__}).")
        if statut == "inconnu":
            raise HTTPException(status_code=404,
                                detail=f"La source de prix ne publie pas {set.upper()} en français.")
        return {"lance": statut == "lance", "deja_en_cours": statut == "deja"}
    lance = lancer_sources_en_arriere_plan()
    return {"lance": lance, "deja_en_cours": not lance}


# --- scanner -------------------------------------------------------------

class TexteLu(BaseModel):
    texte: str = Field(max_length=5000)


class Photo(BaseModel):
    image: str = Field(max_length=9_000_000)


@router.get("/scanner/etat")
def etat_du_scanner():
    return {"lecture_ia": scanner.lecture_ia_disponible()}


@router.post("/scanner/texte")
def scanner_un_texte(lu: TexteLu, db: Session = Depends(get_db)):
    """Le texte lu par l'OCR du navigateur : on y cherche le code."""
    return scanner.depuis_texte(db, lu.texte)


@router.post("/scanner/photo")
def scanner_une_photo(photo: Photo, db: Session = Depends(get_db)):
    """La photo, lue par Claude (clé ANTHROPIC_API_KEY)."""
    if not scanner.lecture_ia_disponible():
        raise HTTPException(status_code=503, detail="Lecture par IA non configurée (ANTHROPIC_API_KEY).")
    try:
        return scanner.depuis_image(db, photo.image)
    except ValueError as erreur:
        raise HTTPException(status_code=400, detail=str(erreur))
    except RuntimeError as erreur:
        raise HTTPException(status_code=502, detail=str(erreur))
