from fastapi import APIRouter, BackgroundTasks, Depends, Query
from sqlalchemy.orm import Session

from app.config import settings
from app.core.access import require_access
from app.database import SessionLocal, get_db
from app.pipeline import check_vinted_availability, refilter_listings, rescore_unpriced_listings
from app.core.language_filter import detect_language
from app.collectors.vinted_scraper import VintedScraper
from app.scheduler import catalog_job, run_check
from app.services.catalog import catalog_status
from app.services.pricing import find_price

router = APIRouter(prefix="/api/admin", tags=["admin"])

# Outils de diagnostic et d'entretien : ils font travailler le serveur ou
# interrogent Vinted, donc reserves a qui a le code d'acces.
private = [Depends(require_access)]


@router.post("/run-check-now")
def run_check_now(background_tasks: BackgroundTasks):
    """Declenche un cycle de collecte immediatement, en tache de fond.
    Sans code d'acces : c'est l'appel de l'automate GitHub qui reveille le
    serveur. Deux appels rapproches ne font qu'un seul cycle."""
    background_tasks.add_task(run_check)
    return {"status": "cycle de verification lance en arriere-plan"}


@router.post("/rescore-unpriced", dependencies=private)
def rescore_unpriced(
    limit: int = Query(120, ge=1, le=2000),
    include_uncertain: bool = Query(True, description="Inclure aussi les prix en confiance faible"),
    db: Session = Depends(get_db),
):
    """
    Retente le rapprochement sur les annonces sans prix de reference et,
    par defaut, sur celles dont le prix a ete trouve en confiance faible.
    Tourne aussi automatiquement a chaque cycle.
    """
    return {"status": "ok", **rescore_unpriced_listings(
        db, limit=limit, include_uncertain=include_uncertain
    )}


@router.post("/refilter", dependencies=private)
def refilter_now(limit: int = Query(2000, ge=1, le=10000), db: Session = Depends(get_db)):
    """
    Repasse les filtres (jeu, contrefacon, langue) sur les annonces deja en
    base. A lancer apres une amelioration : sans ca, seules les NOUVELLES
    annonces en beneficient.
    """
    return {"status": "ok", **refilter_listings(db, limit=limit)}


def _check_availability_with_own_session(limit: int):
    db = SessionLocal()
    try:
        check_vinted_availability(db, limit=limit)
    finally:
        db.close()


@router.post("/check-availability", dependencies=private)
def check_availability_now(background_tasks: BackgroundTasks, limit: int = Query(10, ge=1, le=200)):
    """
    Verifie que les meilleures annonces Vinted sont toujours en ligne et
    masque celles qui ont disparu.

    Lance en tache de fond : 8 s de politesse par annonce, soit plus de
    cinq minutes des 40 annonces. Faire attendre la reponse HTTP aussi
    longtemps la faisait echouer (meme raison que la recherche ciblee, voir
    app/services/search_jobs.py). Suivre l'avancement dans les logs Render.
    """
    background_tasks.add_task(_check_availability_with_own_session, limit)
    return {"status": f"verification de {limit} annonce(s) lancee en arriere-plan"}


@router.post("/sync-catalog", dependencies=private)
def sync_catalog(background_tasks: BackgroundTasks):
    """Relit la liste des cartes et les prix Cardmarket s'ils ont vieilli."""
    background_tasks.add_task(catalog_job)
    return {"status": "mise a jour du catalogue lancee en arriere-plan"}


@router.get("/catalog-status")
def get_catalog_status(db: Session = Depends(get_db)):
    return catalog_status(db)


@router.get("/test-price-match", dependencies=private)
def test_price_match(
    title: str = Query(..., description="Titre d'annonce a tester"), db: Session = Depends(get_db),
):
    """
    Teste la lecture d'un titre, sans rien enregistrer. Utile pour comprendre
    pourquoi une annonce n'a pas de prix.
    """
    detail = find_price(db, title)
    if detail is None:
        return {"matched": False, "title": title, "hint": "aucun code de carte connu dans ce titre"}
    return {"matched": True, "title": title, **detail}


@router.get("/test-language", dependencies=private)
def test_language(title: str = Query(..., description="Titre d'annonce a tester")):
    """
    Explique pourquoi une annonce est jugee francaise ou non. Sans ca, une
    annonce ecartee disparait du dashboard sans qu'on sache pourquoi.
    """
    verdict = detect_language(title)
    return {"title": title, **verdict.to_dict()}


@router.get("/debug-vinted", dependencies=private)
def debug_vinted(search_text: str = "carte one piece"):
    """Diagnostic lecture seule du scraper Vinted."""
    scraper = VintedScraper(request_delay_seconds=settings.vinted_request_delay_seconds)
    return scraper.diagnostic_fetch(search_text=search_text)
