import logging
import threading
from datetime import datetime, timedelta

from apscheduler.schedulers.background import BackgroundScheduler

from app.config import settings
from app.database import SessionLocal
from app.pipeline import run_full_check
from app.services.catalog import run_catalog_sync
from app.services.collection import record_value
from app.services.movers import send_value_alerts
from app.services.wishlist import send_price_alerts
from app.settings_service import load_app_settings

logger = logging.getLogger(__name__)

scheduler = BackgroundScheduler()


_check_lock = threading.Lock()


def run_check() -> bool:
    """
    Un cycle complet du radar, jamais deux a la fois : la tache interne et
    l'appel exterieur qui reveille le serveur tombent souvent ensemble, et
    doubler les requetes vers Vinted ne serait pas correct envers le site.
    """
    if not _check_lock.acquire(blocking=False):
        logger.info("Verification deja en cours : passage ignore")
        return False
    db = SessionLocal()
    try:
        run_full_check(db)
        return True
    finally:
        db.close()
        _check_lock.release()


def _job():
    run_check()


def after_prices(db) -> None:
    """Suites d'une nouvelle lecture des prix : valeur du jour et alertes."""
    record_value(db)
    send_value_alerts(db)
    send_price_alerts(db)


def after_prices_job() -> None:
    with SessionLocal() as db:
        after_prices(db)


def catalog_job():
    db = SessionLocal()
    try:
        if run_catalog_sync(db)["prices"] is not None:
            after_prices(db)
    finally:
        db.close()


def set_check_interval(minutes: int) -> None:
    """Applique tout de suite un intervalle change depuis les reglages."""
    if scheduler.get_job("deal_check"):
        scheduler.reschedule_job("deal_check", trigger="interval", minutes=minutes)


def start_scheduler():
    with SessionLocal() as db:
        minutes = int(load_app_settings(db)["check_interval_minutes"])
    if settings.catalog_sync_enabled:
        # Peu apres le demarrage, puis regulierement : sur un hebergement qui
        # s'endort, chaque reveil fait ainsi avancer le catalogue.
        scheduler.add_job(
            catalog_job,
            "interval",
            minutes=settings.check_interval_minutes,
            id="catalog_sync",
            replace_existing=True,
            next_run_time=datetime.now(scheduler.timezone) + timedelta(seconds=5),
        )
    scheduler.add_job(
        _job, "interval", minutes=minutes, id="deal_check", replace_existing=True,
    )
    scheduler.start()
    logger.info(
        "Scheduler démarré : vérification toutes les %d minutes", minutes,
    )
