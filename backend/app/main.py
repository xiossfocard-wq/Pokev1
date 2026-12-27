import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware

from app.config import settings
from app.core.access import managed_by
from app.database import SessionLocal, init_db
from app.scheduler import start_scheduler
from app.routers import account, admin, collection, listings, settings_router

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    missing = settings.missing_required_for_startup()
    if missing:
        logger.warning(
            "Démarrage avec des modules inactifs faute de configuration :\n- %s",
            "\n- ".join(missing),
        )
    with SessionLocal() as db:
        if managed_by(db) is None:
            logger.warning("Collection non protégée : choisir un code d'accès dans les réglages de l'app.")
    start_scheduler()
    yield


app = FastAPI(title="Berry API — collection One Piece", lifespan=lifespan)

# Une collection de 5 000 cartes pese plusieurs megaoctets en JSON, dix fois
# moins une fois compressee : indispensable en 4G.
# Le niveau 9 par defaut prend six fois plus de temps que le 5 pour gagner 12 %.
app.add_middleware(GZipMiddleware, minimum_size=1000, compresslevel=5)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # à restreindre à l'URL du frontend en production
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(listings.router)
app.include_router(settings_router.router)
app.include_router(admin.router)
app.include_router(collection.router)
app.include_router(account.router)


@app.get("/api/health")
def health():
    return {"status": "ok"}
