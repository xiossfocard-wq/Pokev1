"""Catalogue, prix Cardmarket et recherche de cartes."""
from datetime import datetime, timedelta

from app.models import AppSettings, CatalogCard
from app.services import catalog
from app.services.catalog import PRICES_KEY
from tests.base import LUFFY, LUFFY_05, MANGA, NAMI, NAMI_ALT, TEACH, BaseCase


class SyncTests(BaseCase):
    def test_french_first_then_only_what_french_lacks(self):
        body = self.call("GET", "/catalog/sets")
        self.assertEqual(
            [(s["id"], s["language"], s["count_total"], s["count_base"]) for s in body["sets"]],
            [("op09", "fr", 9, 5), ("op05", "en", 5, 3), ("st21", "fr", 1, 1), ("promo-fr", "fr", 1, 1)],
        )
        self.assertEqual(body["sets"][0]["cover"], "fr/OP09-093_p2")
        self.assertIsNone(self.card("en-OP09-119"))

    def test_versions_and_characters(self):
        self.assertEqual(
            [self.card(c).version for c in (NAMI, NAMI_ALT, MANGA, "OP08-106_p1")],
            ["normale", "alternative", "manga", "speciale"],
        )
        # Meme personnage quelle que soit l'edition : Buggy (en) = Baggy (fr).
        self.assertEqual(self.card("en-OP05-100").character, "Baggy")
        self.assertEqual(self.card(LUFFY_05).character, "Monkey D. Luffy")

    def test_prices_come_from_the_right_edition_and_version(self):
        self.assertEqual((self.card(LUFFY).price_eur, self.card(LUFFY).price_asia_eur), (20.0, 5.0))
        self.assertEqual(
            [self.card(c).price_eur for c in (TEACH, "OP09-093_p1", MANGA)], [4.0, 40.0, 1800.0]
        )
        self.assertIsNone(self.card("en-OP05-100").price_eur)

    def test_nothing_is_downloaded_twice_the_same_day(self):
        self.site.calls.clear()
        self.assertEqual(self.sync(), {"cards": None, "prices": None})
        self.assertEqual(self.site.calls, [])

    def test_new_prices_replace_old_ones_missing_ones_are_kept(self):
        self.db.get(AppSettings, PRICES_KEY).value = (datetime.utcnow() - timedelta(days=1)).isoformat()
        self.db.commit()
        self.site.set_price(108, 30.0)
        self.site.set_price(101, None)
        self.sync()
        self.db.expire_all()
        self.assertEqual((self.card(LUFFY).price_eur, self.card(NAMI).price_eur), (30.0, 0.2))

    def test_outage_changes_nothing_and_is_retried(self):
        self.db.query(AppSettings).delete()
        self.db.commit()
        self.site.down = True
        self.assertEqual(self.sync(), {"cards": None, "prices": None})
        self.assertEqual(self.card(LUFFY).price_eur, 20.0)
        self.assertEqual(self.db.query(AppSettings).count(), 0)

    def test_set_page_is_in_printed_order_with_ownership(self):
        self.add(NAMI)
        cards = self.call("GET", "/catalog/sets/op09")["cards"]
        self.assertEqual([c["id"] for c in cards], [
            "OP09-001", NAMI, NAMI_ALT, "OP09-069", TEACH, "OP09-093_p1", MANGA, LUFFY, "OP08-106_p1",
        ])
        self.assertEqual([c["owned"] for c in cards][:3], [0, 1, 0])
        self.call("GET", "/catalog/sets/op99", 404)


class SearchTests(BaseCase):
    def test_search_understands_what_a_collector_types(self):
        for query, expected in (
            ("OP05-119", [LUFFY_05, "en-OP05-119_p2", "en-OP05-119_p1"]),
            ("op5 119", [LUFFY_05, "en-OP05-119_p2", "en-OP05-119_p1"]),
            ("nami op09", ["OP08-106_p1", NAMI_ALT, NAMI]),
            ("nami alt", [NAMI_ALT]),
            ("barbe noire manga", [MANGA]),
            ("leader rouge", ["OP09-001", "ST21-001"]),
            ("luffy sec op09", [LUFFY]),
            ("buggy", ["OP09-069", "en-OP05-100"]),
            ("baggy", ["OP09-069", "en-OP05-100"]),
            ("luffy gear 5 leader", ["ST21-001"]),
            ("91", ["en-OP05-091"]),
            ("inconnu", []),
            ("%", []),
        ):
            with self.subTest(query):
                found = self.call("GET", "/catalog/search", params={"q": query})
                self.assertEqual([c["id"] for c in found], expected)

    def test_card_page_lists_the_other_versions(self):
        self.add(TEACH)
        body = self.call("GET", f"/catalog/cards/{MANGA}")
        self.assertEqual([(v["id"], v["owned"]) for v in body["versions"]], [(TEACH, 1), ("OP09-093_p1", 0)])
        self.assertEqual(body["search_query"], "one piece OP09-093")

    def test_rare_cards(self):
        rare = {c.id for c in self.db.query(CatalogCard) if catalog.is_rare(c)}
        self.assertIn(MANGA, rare)
        self.assertIn(LUFFY, rare)
        self.assertNotIn(TEACH, rare)
