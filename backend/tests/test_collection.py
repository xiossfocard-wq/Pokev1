"""
Collection, classeurs, recherches et catalogue, a travers la vraie API.

TCGdex est remplace par un faux client : aucun acces reseau. La forme des
extensions et des cartes reprend une reponse reelle de l'API (extension
sv04.5, relevee le 26/12/2026) ; celle des prix suit sa documentation.
"""
import os
import sys
import unittest
from datetime import datetime, timedelta
from unittest import mock

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.collectors import tcgdex
from app.config import settings
from app.database import Base, get_db
from app.models import (
    CatalogCard, CatalogSet, CollectionItem, Listing, ListingStatus, MarketCardPrice,
    SourcePlatform, WishlistAlert, WishlistEntry,
)
from app.services import catalog, price_index, wishlist

try:
    from fastapi.testclient import TestClient
except Exception:  # httpx absent, voir requirements-dev.txt
    TestClient = None

IMAGE = "https://assets.tcgdex.net/fr"


def raw_set(set_id, name, code, official, cards, release, serie="sv"):
    return {
        "id": set_id, "name": name, "releaseDate": release,
        "cardCount": {"official": official, "total": len(cards)},
        "logo": f"{IMAGE}/{serie}/{set_id}/logo",
        "serie": {"id": serie, "name": "Bloc"},
        "abbreviation": {"official": code, "localized": f"{code}F"},
        "cards": [
            {"id": f"{set_id}-{local}", "localId": local, "name": card_name,
             "image": f"{IMAGE}/{serie}/{set_id}/{local}"}
            for local, card_name in cards
        ],
    }


SETS = {
    "sv04.5": raw_set("sv04.5", "Destinées de Paldea", "PAF", 91, [
        ("001", "Pomdepik"), ("002", "Foretress-ex"), ("010", "Mew"),
        ("232", "Mew-ex"), ("233", "Dracaufeu-ex"),
    ], "2024-01-26"),
    "base1": raw_set("base1", "Set de Base", "BS", 102, [
        ("4", "Dracaufeu"), ("58", "Pikachu"),
    ], "1999-01-09", serie="base"),
    "A1": raw_set("A1", "Puissance Génétique", "A1", 226, [("001", "Bulbizarre")], "2024-10-30", serie="tcgp"),
}
PRICES = {
    "sv04.5-001": {"trend": 0.1, "avg30": 0.08, "trend-holo": 0.4},
    "sv04.5-002": {"trend": 2.0, "avg7": 1.8, "avg30": 1.6},
    "sv04.5-010": {"trend": 1.0, "avg30": 1.0},
    "sv04.5-232": {"trend": 400.0, "avg7": 410.0, "avg30": 380.0, "low": 300},
    "sv04.5-233": {"trend": 0, "avg30": None},
    "base1-4": {"trend": 250.0, "avg30": 260.0},
    "base1-58": {"trend": 5.0},
}


class FakeClient(tcgdex.TCGdexClient):
    """Remplace uniquement l'appel HTTP : le vrai decodage est execute."""

    def __init__(self):
        super().__init__()
        self.calls = []

    def _get(self, path):
        self.calls.append(path)
        if path == "/sets":
            keys = ("id", "name", "cardCount", "logo")
            return [{k: s[k] for k in keys} for s in SETS.values()]
        kind, key = path.strip("/").split("/")
        if kind == "sets":
            return SETS.get(key)
        return {
            "id": key, "rarity": "Illustration spéciale rare",
            "variants": {"normal": True, "reverse": True, "holo": False},
            "pricing": {"cardmarket": PRICES[key]},
        }


@unittest.skipIf(TestClient is None, "httpx absent")
class BaseCase(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine(
            "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
        )
        Base.metadata.create_all(self.engine)
        self.db = sessionmaker(bind=self.engine, autoflush=False)()
        self.fake = FakeClient()

        from app.main import app
        app.dependency_overrides[get_db] = lambda: self.db
        self.addCleanup(app.dependency_overrides.clear)
        for name, value in (
            ("catalog_sync_enabled", False), ("access_code", None),
            ("telegram_bot_token", None), ("telegram_chat_id", None), ("smtp_host", None),
        ):
            patcher = mock.patch.object(settings, name, value)
            patcher.start()
            self.addCleanup(patcher.stop)
        self.api = TestClient(app)
        catalog.run_catalog_sync(self.db, self.fake)

    def tearDown(self):
        self.db.close()
        self.engine.dispose()

    def call(self, method, path, expected=200, **kwargs):
        response = self.api.request(method, f"/api{path}", **kwargs)
        self.assertEqual(response.status_code, expected, response.text)
        return response.json() if response.content and expected != 204 else None

    def add(self, card_id, **fields):
        return self.call("POST", "/collection", 201, json={"card_id": card_id, **fields})

    def listing(self, title, price, **fields):
        row = Listing(
            source=SourcePlatform.VINTED, external_id=title, title=title, url="https://v.fr/1",
            price=price, status=ListingStatus.SCORED, **{"shipping_price": 0.0, **fields},
        )
        self.db.add(row)
        self.db.commit()
        return row


class CatalogTests(BaseCase):
    def test_sets_are_listed_newest_first_without_digital_ones(self):
        body = self.call("GET", "/catalog/sets")
        self.assertEqual([s["id"] for s in body["sets"]], ["sv04.5", "base1"])
        self.assertEqual(self.db.query(CatalogCard).filter_by(set_id="A1").count(), 0)

    def test_set_page_has_images_prices_and_ownership(self):
        self.add("sv04.5-232")
        body = self.call("GET", "/catalog/sets/sv04.5")
        self.assertEqual([c["local_id"] for c in body["cards"]], ["001", "002", "010", "232", "233"])
        mew = body["cards"][3]
        self.assertEqual((mew["price_eur"], mew["owned"]), (400.0, 1))
        self.assertEqual(mew["image"], f"{IMAGE}/sv/sv04.5/232")
        self.assertEqual(mew["trend_30d_percent"], 5.3)

    def test_zero_is_not_a_price(self):
        self.assertIsNone(self.db.get(CatalogCard, "sv04.5-233").price_eur)

    def test_search_understands_what_is_printed_on_the_card(self):
        for query, expected in (
            ("232/091", ["sv04.5-232"]),
            ("4/102", ["base1-4"]),
            ("PAF 232", ["sv04.5-232"]),
            ("paf 1", ["sv04.5-001"]),
            ("dracaufeu 4/102", ["base1-4"]),
            ("dracaufeu ex", ["sv04.5-233"]),
            ("dracaufeu", ["base1-4", "sv04.5-233"]),
            ("mew", ["sv04.5-010", "sv04.5-232"]),
            ("DRACAUFEU  Éx", ["sv04.5-233"]),
            ("EV4.5 232", ["sv04.5-232"]),
            ("ev04,5 mew", ["sv04.5-010", "sv04.5-232"]),
            ("EV3.5 199", []),
            ("999/999", []),
            ("%", []),
        ):
            with self.subTest(query):
                found = self.call("GET", "/catalog/search", params={"q": query})
                self.assertEqual([c["id"] for c in found], expected)

    def test_set_codes_and_promo_numbers_do_not_hide_names(self):
        """« EX » est le vrai code d'Expedition : « dracaufeu ex » n'y menait qu'a elle."""
        self.db.get(CatalogSet, "base1").code = "EX"
        self.db.commit()
        self.db.get(CatalogCard, "base1-58").local_id = "SWSH285"  # numero de promo
        self.db.commit()
        for query, expected in (
            ("dracaufeu ex", ["sv04.5-233", "base1-4"]),
            ("ex 58", ["base1-58"]),
            ("swsh285", ["base1-58"]),
        ):
            with self.subTest(query):
                found = self.call("GET", "/catalog/search", params={"q": query})
                self.assertEqual([c["id"] for c in found], expected)

    def test_reverse_price_only_when_the_card_exists_in_reverse(self):
        pricing = {"cardmarket": {"trend": 347.1, "trend-holo": 123.63}}
        old = tcgdex.parse_card_detail({"variants": {"holo": True, "reverse": False}, "pricing": pricing})
        recent = tcgdex.parse_card_detail({"variants": {"normal": True, "reverse": True}, "pricing": pricing})
        self.assertIsNone(old["price_reverse_eur"])
        self.assertEqual(recent["price_reverse_eur"], 123.63)

    def test_second_pass_asks_for_nothing_already_fresh(self):
        self.fake.calls.clear()
        catalog.run_catalog_sync(self.db, self.fake)
        self.assertEqual(self.fake.calls, [])

    def test_owned_cards_are_priced_before_the_others(self):
        old = datetime.utcnow() - timedelta(days=30)
        self.db.query(CatalogCard).update({"price_checked_at": old})
        self.add("base1-58")
        self.assertEqual(catalog._price_queue(self.db, 1), ["base1-58"])

    def test_outage_keeps_everything_and_retries_later(self):
        self.db.query(CatalogCard).update({"price_checked_at": None})
        self.fake._get = lambda path: None
        self.assertEqual(catalog.refresh_prices(self.db, ["base1-4"], self.fake), 0)
        card = self.db.get(CatalogCard, "base1-4")
        self.assertEqual(card.price_eur, 250.0)
        self.assertIsNone(card.price_checked_at)

    def test_same_set_is_not_priced_twice_at_once(self):
        self.db.query(CatalogCard).update({"price_checked_at": None})
        self.assertEqual(len(catalog.start_set_pricing(self.db, "base1")), 2)
        self.addCleanup(catalog._pricing_sets.clear)
        self.assertEqual(catalog.start_set_pricing(self.db, "base1"), [])


class RadarIndexTests(BaseCase):
    def test_radar_finds_a_price_from_the_catalog(self):
        match = price_index.find_price_for_listing(self.db, "Carte pokemon Mew ex PAF 232")
        self.assertEqual((match.row.price_eur, match.row.source), (400.0, "cardmarket"))
        self.assertEqual(match.row.rarity, "Special Illustration Rare")

    def test_old_zebradex_row_is_replaced_not_duplicated(self):
        self.db.query(MarketCardPrice).delete()
        self.db.add(MarketCardPrice(
            card_code="SDB 4", name_slug="dracaufeu", display_name="Dracaufeu",
            series_name="Set De Base", rarity="Rare Holo", price_eur=90.0, source="zebradex",
        ))
        self.db.commit()
        catalog.refresh_prices(self.db, ["base1-4"], self.fake)
        rows = self.db.query(MarketCardPrice).filter_by(name_slug="dracaufeu").all()
        self.assertEqual([(r.price_eur, r.rarity) for r in rows], [(250.0, "Rare Holo")])

    def test_locked_zebradex_stops_after_one_series(self):
        client = price_index.ZebraDexClient(min_delay=0)
        page = (
            '<a href="https://zebradex.fr/fr/tcg/pokemon/wizards/jungle/jungle/ju-1/melodelfe/16549">'
            '</a><span class="zbd-series-finance-locked">Connexion requise</span>'
        )
        with mock.patch.object(client, "_get", return_value=page) as get, \
                mock.patch.object(price_index, "_client", client), \
                mock.patch.object(price_index, "_catalog_needs_refresh", return_value=False):
            for i in range(3):
                self.db.add(price_index.ZebraDexSeriesState(series_id=str(i), name="s", url="u"))
            self.db.commit()
            price_index.sync_series_batch(self.db, batch_size=3)
        self.assertEqual(get.call_count, 1)


class CollectionTests(BaseCase):
    def summary(self):
        return self.call("GET", "/collection")["summary"]

    def test_identical_copies_are_grouped_others_are_not(self):
        self.add("base1-4", purchase_price_eur=100)
        self.add("base1-4", purchase_price_eur=100, quantity=2)
        self.add("base1-4", purchase_price_eur=120)
        self.add("base1-4", purchase_price_eur=100, condition="GD")
        items = self.call("GET", "/collection")["items"]
        self.assertEqual(sorted(i["quantity"] for i in items), [1, 1, 3])

    def test_value_uses_condition_variant_and_manual_value(self):
        self.assertEqual(self.add("base1-4", condition="GD")["unit_value_eur"], 175.0)
        self.assertEqual(self.add("sv04.5-001", variant="reverse")["unit_value_eur"], 0.4)
        self.assertEqual(self.add("base1-58", manual_value_eur=80)["unit_value_eur"], 80.0)
        self.assertEqual(self.summary()["total_value_eur"], 255.4)

    def test_gain_ignores_cards_without_purchase_price(self):
        self.add("base1-4", purchase_price_eur=100)
        self.add("sv04.5-232")
        summary = self.summary()
        self.assertEqual((summary["invested_eur"], summary["gain_eur"]), (100.0, 150.0))

    def test_card_without_price_is_counted_not_hidden(self):
        self.add("sv04.5-233", quantity=2)
        self.assertEqual(self.summary()["unpriced_count"], 2)

    def test_quick_add_then_undo(self):
        for expected in (1, 2):
            body = self.call("POST", "/collection/quick", json={"card_id": "base1-4", "delta": 1})
            self.assertEqual(body["owned"], expected)
        for expected in (1, 0, 0):
            body = self.call("POST", "/collection/quick", json={"card_id": "base1-4", "delta": -1})
            self.assertEqual(body["owned"], expected)

    def test_patch_changes_only_what_is_sent_and_null_clears_a_price(self):
        item = self.add("base1-4", purchase_price_eur=100, notes="achetée en brocante")
        path = f"/collection/{item['id']}"
        body = self.call("PATCH", path, json={"purchase_price_eur": None, "for_sale": True})
        self.assertIsNone(body["purchase_price_eur"])
        self.assertTrue(body["for_sale"])
        self.assertEqual((body["notes"], body["condition"]), ("achetée en brocante", "NM"))

    def test_bad_input_is_refused(self):
        self.call("POST", "/collection", 404, json={"card_id": "inconnue"})
        for bad in ({"quantity": 0}, {"condition": "XX"}, {"purchase_price_eur": -1}):
            self.call("POST", "/collection", 422, json={"card_id": "base1-4", **bad})

    def test_selling_reduces_stock_and_counts_profit(self):
        item = self.add("base1-4", quantity=2, purchase_price_eur=100)
        path = f"/collection/{item['id']}/sell"
        self.call("POST", path, 400, json={"quantity": 3, "unit_price_eur": 200})
        sale = self.call("POST", path, 201, json={"unit_price_eur": 200, "fees_eur": 5})
        self.assertEqual(sale["profit_eur"], 95.0)
        self.assertEqual(self.summary()["cards_count"], 1)
        self.call("POST", path, 201, json={"unit_price_eur": 90})
        self.assertEqual(self.summary()["cards_count"], 0)
        sales = self.call("GET", "/collection/sales")
        self.assertEqual((sales["revenue_eur"], sales["profit_eur"]), (285.0, 85.0))

        self.call("DELETE", f"/collection/sales/{sale['id']}", 204)
        items = self.call("GET", "/collection")["items"]
        self.assertEqual([(i["quantity"], i["purchase_price_eur"]) for i in items], [(1, 100.0)])

    def test_sale_kit_is_ready_to_paste(self):
        item = self.add("sv04.5-232", condition="EX")
        kit = self.call("GET", f"/collection/{item['id']}/sale-kit")
        self.assertEqual(kit["title"], "Carte Pokémon Mew-ex 232/91 - Destinées de Paldea - EX FR")
        self.assertIn("État : Excellent (EX)", kit["description"])
        self.assertEqual([p["price_eur"] for p in kit["prices"]], [289.0, 340.0, 374.0])

    def test_csv_round_trip(self):
        self.add("sv04.5-232", purchase_price_eur=350.5, notes='note ; avec "pièges"\nsur 2 lignes')
        item = self.add("base1-4", quantity=2, condition="LP", language="en")
        self.call("PATCH", f"/collection/{item['id']}", json={"for_sale": True, "asking_price_eur": 99})
        exported = self.api.get("/api/collection/export.csv").content.decode("utf-8")
        before = self.call("GET", "/collection")["items"]
        self.db.query(CollectionItem).delete()
        self.db.commit()
        report = self.call("POST", "/collection/import", json={"csv": exported})
        self.assertEqual(report, {"added": 3, "errors": []})
        after = self.call("GET", "/collection")["items"]
        ignored = ("id", "created_at")
        clean = lambda items: sorted(
            ({k: v for k, v in i.items() if k not in ignored} for i in items),
            key=lambda i: i["card"]["id"],
        )
        self.assertEqual(clean(before), clean(after))

    def test_import_by_code_reports_bad_lines_and_keeps_good_ones(self):
        content = (
            "code,numero,quantite,etat\nPAF,232/091,2,nm\nPAF,999,1,NM\n"
            "BS,4,zéro,NM\nBS,58,1,neuf\nBS,058,1,\n"
        )
        report = self.call("POST", "/collection/import", json={"csv": content})
        self.assertEqual(report["added"], 3)
        self.assertEqual([e.split(" :")[0] for e in report["errors"]], ["Ligne 3", "Ligne 4", "Ligne 5"])
        self.call("POST", "/collection/import", 400, json={"csv": "a;b\n1;2"})


class BinderTests(BaseCase):
    def binder(self, **fields):
        return self.call("POST", "/binders", 201, json={"name": "Mes perles", **fields})

    def slots(self, binder_id):
        body = self.call("GET", f"/binders/{binder_id}")
        return {s["position"]: (s["card"]["id"], s["owned"]) for s in body["slots"]}

    def place(self, binder_id, position, card_id, variant="normal"):
        self.call("PUT", f"/binders/{binder_id}/slots", 204,
                  json={"position": position, "card_id": card_id, "variant": variant})

    def test_place_move_swap_and_clear(self):
        self.add("base1-4")
        self.add("base1-58")
        binder = self.binder()["id"]
        self.place(binder, 0, "base1-4")
        self.place(binder, 5, "base1-58")
        self.call("POST", f"/binders/{binder}/move", 204, json={"source": 0, "target": 5})
        self.assertEqual(self.slots(binder), {0: ("base1-58", True), 5: ("base1-4", True)})
        self.call("POST", f"/binders/{binder}/move", 204, json={"source": 5, "target": 8})
        self.assertEqual(self.slots(binder), {0: ("base1-58", True), 8: ("base1-4", True)})
        self.call("DELETE", f"/binders/{binder}/slots/0", 204)
        self.assertEqual(self.slots(binder), {8: ("base1-4", True)})

    def test_one_copy_cannot_fill_two_pockets(self):
        self.add("base1-4")
        binder = self.binder()["id"]
        self.place(binder, 0, "base1-4")
        self.place(binder, 1, "base1-4")
        self.assertEqual(self.slots(binder), {0: ("base1-4", True), 1: ("base1-4", False)})

    def test_sold_card_leaves_a_visible_gap(self):
        item = self.add("base1-4")
        binder = self.binder()["id"]
        self.place(binder, 3, "base1-4")
        self.call("POST", f"/collection/{item['id']}/sell", 201, json={"unit_price_eur": 200})
        self.assertEqual(self.slots(binder), {3: ("base1-4", False)})

    def test_fill_uses_free_pockets_and_only_unfiled_cards(self):
        for card_id in ("base1-58", "sv04.5-232", "sv04.5-001", "base1-4"):
            self.add(card_id)
        binder = self.binder()["id"]
        self.place(binder, 1, "base1-4")
        self.assertEqual(self.call("GET", "/binders")["unfiled_count"], 3)
        self.assertEqual(self.call("POST", f"/binders/{binder}/fill"), {"placed": 3})
        self.assertEqual({p: c for p, (c, _) in self.slots(binder).items()}, {
            0: "sv04.5-001", 1: "base1-4", 2: "sv04.5-232", 3: "base1-58",
        })
        self.assertEqual(self.call("GET", "/binders")["unfiled_count"], 0)

    def test_set_binder_shows_missing_cards_and_fills_itself(self):
        binder = self.binder(kind="set", set_id="sv04.5")
        self.assertEqual((binder["filled_count"], binder["total_count"]), (0, 5))
        self.add("sv04.5-010")
        self.assertEqual(self.slots(binder["id"])[2], ("sv04.5-010", True))
        self.assertEqual(self.call("GET", "/binders")["unfiled_count"], 0)
        self.call("PUT", f"/binders/{binder['id']}/slots", 400,
                  json={"position": 0, "card_id": "base1-4"})
        small = self.call("PATCH", f"/binders/{binder['id']}", json={"include_secret": False})
        self.assertEqual(small["total_count"], 3)

    def test_deleting_a_binder_keeps_the_cards(self):
        self.add("base1-4")
        binder = self.binder()["id"]
        self.place(binder, 0, "base1-4")
        self.call("DELETE", f"/binders/{binder}", 204)
        self.assertEqual(self.call("GET", "/collection")["summary"]["cards_count"], 1)
        self.assertEqual(len(self.call("GET", "/binders/unfiled")), 1)

    def test_set_binder_needs_a_real_set(self):
        self.call("POST", "/binders", 400, json={"name": "x", "kind": "set"})
        self.call("POST", "/binders", 404, json={"name": "x", "kind": "set", "set_id": "nope"})


class WishlistTests(BaseCase):
    def wish(self, card_id, **fields):
        return self.call("POST", "/wishlist", 201, json={"card_id": card_id, **fields})

    def test_only_solid_evidence_matches(self):
        mew = self.db.get(CatalogCard, "sv04.5-232")
        for title, expected in (
            ("Mew ex 232/091 Destinées de Paldea", True),
            ("carte pokemon PAF 232", True),
            ("MEW EX PAF-232 neuve", True),
            ("Mew ex", False),
            ("Mew ex 232/198", False),
            ("Dracaufeu 232/091", False),
            ("Lot 232 cartes Mew", False),
        ):
            with self.subTest(title):
                self.assertEqual(wishlist.title_matches(title, mew), expected)

    def test_offers_are_sorted_and_compared_to_the_ceiling(self):
        self.wish("sv04.5-232", max_price_eur=300)
        self.listing("Mew ex 232/091", 290, shipping_price=15)
        self.listing("Mew ex PAF 232", 280)
        self.listing("Mew ex PAF 232 vendue", 10, manual_status="hidden")
        entry = self.call("GET", "/wishlist")["entries"][0]
        self.assertEqual([o["total_eur"] for o in entry["offers"]], [280.0, 305.0])
        self.assertEqual(entry["good_offers_count"], 1)

    def test_getting_the_card_closes_the_search(self):
        self.wish("base1-4")
        self.add("base1-4")
        self.assertEqual(self.call("GET", "/wishlist")["entries"], [])

    def test_alert_is_sent_once_and_retried_when_it_fails(self):
        self.wish("sv04.5-232", max_price_eur=300)
        self.listing("Mew ex <3 232/091", 250)
        with mock.patch.object(settings, "telegram_bot_token", "t"), \
                mock.patch.object(settings, "telegram_chat_id", "c"), \
                mock.patch.object(wishlist, "send_telegram_message", side_effect=[False, True]) as send:
            self.assertEqual([wishlist.send_alerts(self.db) for _ in range(3)], [0, 1, 0])
        self.assertEqual(send.call_count, 2)
        self.assertIn("&lt;3", send.call_args.args[2])

    def test_deleting_a_search_with_alerts(self):
        entry = self.wish("base1-4")
        self.db.add(WishlistAlert(entry_id=entry["id"], listing_id=self.listing("x", 1).id))
        self.db.commit()
        self.call("DELETE", f"/wishlist/{entry['id']}", 204)
        self.assertEqual(self.db.query(WishlistAlert).count(), 0)

    def test_hunt_rotates_even_when_the_search_fails(self):
        self.wish("base1-4")
        self.wish("sv04.5-232")
        broken = mock.Mock(side_effect=RuntimeError)
        for _ in range(2):
            with self.assertRaises(RuntimeError):
                wishlist.hunt_next(self.db, broken)
        self.assertEqual(
            [c.args[1] for c in broken.call_args_list], ["Dracaufeu 4", "Mew ex 232"]
        )
        self.assertEqual(
            self.db.query(WishlistEntry).filter(WishlistEntry.last_hunted_at.is_(None)).count(), 0
        )


class AccessTests(BaseCase):
    def test_code_protects_the_collection_but_not_the_radar(self):
        with mock.patch.object(settings, "access_code", "évoli 25"):
            self.call("GET", "/collection", 401)
            self.call("GET", "/collection", 401, headers={"X-Access-Code": "faux"})
            self.call("GET", "/collection", headers={"X-Access-Code": "%C3%A9voli%2025"})
            self.call("GET", "/health")


if __name__ == "__main__":
    unittest.main()
