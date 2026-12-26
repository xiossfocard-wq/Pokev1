import logging
from datetime import datetime, timedelta

from apscheduler.schedulers.background import BackgroundScheduler

from app.config import settings
from app.database import SessionLocal
from app.pipeline import run_full_check
from app.services.catalog import run_catalog_sync

logger = logging.getLogger(__name__)

scheduler = BackgroundScheduler()


def _job():
    db = SessionLocal()
    try:
        run_full_check(db)
    finally:
        db.close()


def _catalog_job():
    db = SessionLocal()
    try:
        run_catalog_sync(db)
    finally:
        db.close()


def start_scheduler():
    if settings.catalog_sync_enabled:
        # Peu apres le demarrage, puis regulierement : sur un hebergement qui
        # s'endort, chaque reveil fait ainsi avancer le catalogue.
        scheduler.add_job(
            _catalog_job,
            "interval",
            minutes=settings.check_interval_minutes,
            id="catalog_sync",
            replace_existing=True,
            next_run_time=datetime.now(scheduler.timezone) + timedelta(seconds=5),
        )
    scheduler.add_job(
        _job,
        "interval",
        minutes=settings.check_interval_minutes,
        id="deal_check",
        replace_existing=True,
        next_run_time=None,  # on laisse APScheduler programmer le premier run après l'intervalle
    )
    scheduler.start()
    logger.info(
        "Scheduler démarré : vérification toutes les %d minutes",
        settings.check_interval_minutes,
    )
