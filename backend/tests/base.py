"""Base en memoire, catalogue charge et vrai client HTTP."""
import os
import sys
import unittest
from unittest import mock

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.config import settings
from app.core import access
from app.database import Base, get_db
from app.models import CatalogCard, Listing, ListingStatus, SourcePlatform
from app.services import catalog
from tests.onepiece_data import Site

try:
    from fastapi.testclient import TestClient
except Exception:  # httpx absent, voir requirements-dev.txt
    TestClient = None

LUFFY, MANGA, TEACH, NAMI, NAMI_ALT = "OP09-119", "OP09-093_p2", "OP09-093", "OP09-050", "OP09-050_p1"
SHANKS, LUFFY_05 = "OP09-001", "en-OP05-119"


@unittest.skipIf(TestClient is None, "httpx absent")
class BaseCase(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine(
            "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
        )
        Base.metadata.create_all(self.engine)
        self.db = sessionmaker(bind=self.engine, autoflush=False)()
        self.site = Site()

        from app.main import app
        app.dependency_overrides[get_db] = lambda: self.db
        self.addCleanup(app.dependency_overrides.clear)
        for name, value in (
            ("catalog_sync_enabled", False), ("access_code", None),
            ("telegram_bot_token", None), ("telegram_chat_id", None), ("smtp_host", None),
            ("anthropic_api_key", None),
        ):
            patcher = mock.patch.object(settings, name, value)
            patcher.start()
            self.addCleanup(patcher.stop)
        access.reset()
        self.addCleanup(access.reset)
        self.api = TestClient(app)
        self.sync()

    def tearDown(self):
        self.db.close()
        self.engine.dispose()

    def sync(self):
        return catalog.run_catalog_sync(self.db, self.site.cards, self.site.prices)

    def call(self, method, path, expected=200, **kwargs):
        response = self.api.request(method, f"/api{path}", **kwargs)
        self.assertEqual(response.status_code, expected, response.text)
        return response.json() if response.content and expected != 204 else None

    def card(self, card_id):
        return self.db.get(CatalogCard, card_id)

    def add(self, card_id, **fields):
        return self.call("POST", "/collection", 201, json={"card_id": card_id, **fields})

    def listing(self, title, price, **fields):
        row = Listing(
            source=SourcePlatform.VINTED, external_id=f"{title}-{price}", title=title,
            url="https://v.fr/1", price=price, status=ListingStatus.SCORED, photo_urls=[],
            **{"shipping_price": 0.0, "currency": "EUR", **fields},
        )
        self.db.add(row)
        self.db.commit()
        return row
