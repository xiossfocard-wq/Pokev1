"""
Un ecran ne doit pas interroger la base une fois par carte : en ligne, chaque
requete est un aller-retour, et une collection en compte des milliers.
"""
from sqlalchemy import event
from sqlalchemy.orm import sessionmaker

from app.database import get_db
from app.main import app
from app.models import CatalogCard
from tests.base import LUFFY, NAMI_ALT, BaseCase


class QueryCountTests(BaseCase):
    def setUp(self):
        super().setUp()
        self.queries = 0
        event.listen(self.engine, "before_cursor_execute", self.note)
        # Une session neuve par appel, comme en ligne : la session partagee des
        # autres tests garde les cartes en memoire et cacherait le defaut.
        self.sessions = sessionmaker(bind=self.engine, autoflush=False)
        app.dependency_overrides[get_db] = self.session

    def note(self, *_):
        self.queries += 1

    def session(self):
        db = self.sessions()
        try:
            yield db
        finally:
            db.close()

    def counts(self, paths):
        out = {}
        for path in paths:
            self.queries = 0
            self.assertEqual(self.api.get(f"/api{path}").status_code, 200, path)
            out[path] = self.queries
        return out

    def own(self, cards):
        self.call("POST", "/collection/import", json={"rows": [{"card_id": card.id, "quantity": 1} for card in cards]})
        self.call("POST", "/wishlist/many", json={"card_ids": [card.id for card in cards]})
        for card in cards:
            self.listing(f"{card.name} {card.code}", 1.0)

    def test_queries_do_not_grow_with_the_collection(self):
        free, auto, whole = (
            self.call("POST", "/binders", 201, json={"name": "A", **fields})["id"] for fields in (
                {}, {"kind": "auto", "rule": "rares"}, {"kind": "set", "set_id": "op09"},
            )
        )
        paths = [
            "/collection", "/collection/export.csv", "/collection/sales", "/wishlist", "/listings", "/binders",
            f"/binders/{free}", f"/binders/{auto}", f"/binders/{whole}", "/binders/unfiled", "/binders/suggestions",
            "/catalog/sets", "/catalog/sets/op09", "/catalog/explore", "/catalog/scan", "/catalog/ideas?budget=1000",
            "/catalog/explore/character?name=Nami", "/catalog/search?q=nami", f"/catalog/cards/{LUFFY}",
        ]
        cards = self.db.query(CatalogCard).order_by(CatalogCard.id).all()
        few = [card for card in cards if card.id in (LUFFY, NAMI_ALT)]
        self.own(few)
        self.call("POST", f"/binders/{free}/fill", json={"order": "set"})
        self.counts(paths)   # la premiere visite cree les reglages du jour
        before = self.counts(paths)

        self.own([card for card in cards if card not in few])
        self.call("POST", f"/binders/{free}/fill", json={"order": "set"})
        items = self.call("GET", "/collection")["items"]
        self.assertGreater(len(items), 15)
        for item in items[:8]:
            self.call("POST", f"/collection/{item['id']}/sell", 201, json={"quantity": 1, "unit_price_eur": 1})
        after = self.counts(paths)
        # Une etape de plus est permise (rien a charger la premiere fois) ;
        # une requete par carte, non.
        self.assertEqual({path: n for path, n in after.items() if n > before[path] + 2}, {})
