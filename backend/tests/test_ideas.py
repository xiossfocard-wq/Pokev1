"""Idees du jour : de belles cartes a ajouter, dans un budget."""
from datetime import datetime, timedelta
from unittest import mock

from app.models import AppSettings, CatalogCard
from app.services import catalog, ideas
from tests.base import LUFFY, NAMI, NAMI_ALT, TEACH, BaseCase


class IdeasTests(BaseCase):
    def sections(self, budget=20.0):
        body = self.call("GET", "/catalog/ideas", params={"budget": budget})
        return {section["key"]: section["cards"] for section in body["sections"]}

    def ids(self, budget=20.0):
        return [card["id"] for cards in self.sections(budget).values() for card in cards]

    def test_only_fine_cards_within_the_budget(self):
        for budget in (15.0, 1000.0):
            found = [card for cards in self.sections(budget).values() for card in cards]
            self.assertTrue(found)
            self.assertTrue(all(card["rare"] and card["price_eur"] <= budget for card in found))
            self.assertEqual(len({card["id"] for card in found}), len(found))   # jamais deux fois

    def test_what_you_have_or_want_is_left_out(self):
        # Toutes les cartes d'un personnage : le resultat ne depend plus du jour.
        patcher = mock.patch.object(ideas, "PER_CHARACTER", 50)
        patcher.start()
        self.addCleanup(patcher.stop)
        self.assertIn(LUFFY, self.ids(1000.0))
        self.assertIn(NAMI_ALT, self.ids(1000.0))
        self.add(LUFFY)
        self.call("POST", "/wishlist", 201, json={"card_id": NAMI_ALT})
        self.assertFalse({LUFFY, NAMI_ALT} & set(self.ids(1000.0)))

    def test_your_characters_come_first(self):
        self.assertNotIn("mine", self.sections(1000.0))
        self.add(NAMI)
        found = self.sections(1000.0)
        self.assertEqual({card["character"] for card in found["mine"]}, {"Nami"})
        self.assertEqual({card["yours"] for card in found["mine"]}, {1})
        self.assertNotIn("Nami", {card["character"] for card in found["famous"]})

    def test_what_moved_this_month(self):
        for card_id, average in ((LUFFY, 2.0), (NAMI_ALT, 0.5)):
            card = self.card(card_id)
            card.avg30_eur = round(card.price_eur * average, 2)
        self.db.commit()
        found = self.sections(1000.0)
        self.assertIn(LUFFY, [card["id"] for card in found["falling"]])
        self.assertIn(NAMI_ALT, [card["id"] for card in found["rising"]])

    def test_same_draw_all_day_another_one_tomorrow(self):
        # Trente belles cartes du meme personnage : le tirage en montre deux.
        teach = self.card(TEACH)
        for number in range(30):
            self.db.add(CatalogCard(**{
                column.name: getattr(teach, column.name) for column in CatalogCard.__table__.columns
            } | {"id": f"T-{number}", "code": f"T-{number}", "rarity": "SEC", "price_eur": 5.0, "avg30_eur": None}))
        self.db.commit()

        def draw(day):
            return [card["id"] for section in ideas.daily(self.db, high=5.01, day=day) for card in section["cards"]]

        self.assertEqual(draw("2026-12-27"), draw("2026-12-27"))
        self.assertGreater(len({tuple(draw(f"2026-12-{day}")) for day in range(10, 20)}), 5)
        # Chercher une carte la retire sans rebattre les autres.
        first, second = draw("2026-12-27")[:2]
        self.call("POST", "/wishlist", 201, json={"card_id": first})
        self.assertEqual(draw("2026-12-27")[0], second)

    def test_card_on_sale_above_the_budget_only_is_left_out(self):
        self.assertIn(NAMI_ALT, self.ids(1000.0))
        self.card(NAMI_ALT).price_low_eur = 1500.0
        self.db.commit()
        self.assertNotIn(NAMI_ALT, self.ids(1000.0))

    def draw(self, low, high=None, seen=()):
        body = self.call("POST", "/catalog/ideas", json={"low": low, "high": high, "seen": list(seen)})
        return [card for section in body["sections"] for card in section["cards"]], body["restarted"]

    def test_the_price_range_is_strict(self):
        prices = sorted({c["price_eur"] for c in self.draw(0)[0]})
        self.assertGreater(len(prices), 2)
        low, high = prices[1], prices[-1]
        found = {c["price_eur"] for c in self.draw(low, high)[0]}
        self.assertTrue(found)
        self.assertTrue(all(low <= price < high for price in found))
        self.assertTrue(all(c["price_eur"] >= high for c in self.draw(high)[0]))

    def test_every_card_is_shown_before_any_comes_back(self):
        teach = self.card(TEACH)
        for number in range(30):
            self.db.add(CatalogCard(**{
                column.name: getattr(teach, column.name) for column in CatalogCard.__table__.columns
            } | {"id": f"T-{number}", "code": f"T-{number}", "rarity": "SEC", "price_eur": 70.0,
                 "price_low_eur": 60.0, "character": None if number % 3 else "Teach"}))
        self.db.commit()
        seen = []
        for _ in range(40):
            cards, restarted = self.draw(69, 71, seen)
            if restarted:
                break
            ids = [card["id"] for card in cards]
            self.assertTrue(ids)
            self.assertFalse(set(ids) & set(seen))
            seen += ids
        self.assertTrue(restarted)
        self.assertTrue(cards)
        self.assertEqual(len(seen), 30)


class RefreshPricesTests(BaseCase):
    def setUp(self):
        super().setUp()
        for target, value in (("app.services.catalog._prices_client", self.site.prices),
                              ("app.routers.collection.after_prices_job", mock.Mock())):
            patcher = mock.patch(target, value)
            patcher.start()
            self.addCleanup(patcher.stop)

    def press(self, expected=200):
        return self.call("POST", "/catalog/prices/refresh", expected)

    def let_time_pass(self):
        row = self.db.get(AppSettings, catalog.PRICES_KEY)
        row.value = (datetime.utcnow() - timedelta(hours=1)).isoformat()
        self.db.commit()

    def test_the_button_reads_the_new_prices(self):
        card = self.card(LUFFY)
        self.site.set_price(card.product_id, 123.45)
        self.assertEqual(self.press()["changed"], 0)   # lus a l'instant : rien a refaire
        self.let_time_pass()
        body = self.press()
        self.assertEqual(body["changed"], 1)
        self.assertEqual(self.call("GET", "/catalog/ideas")["prices_at"], body["prices_at"])
        self.db.refresh(card)
        self.assertEqual(card.price_eur, 123.45)

    def test_prices_stay_when_cardmarket_is_down(self):
        self.let_time_pass()
        before, self.site.down = self.card(LUFFY).price_eur, True
        self.assertIn("Cardmarket", self.press(503)["detail"])
        self.assertEqual(self.card(LUFFY).price_eur, before)

    def test_old_sale_far_below_every_offer_is_no_price(self):
        # Shanks ST16-004 : une vente a 9,50 EUR, puis plus rien sous 3 000 EUR.
        card = self.card(LUFFY)
        row = next(r for r in self.site.files["price_guide"]["priceGuides"] if r["idProduct"] == card.product_id)
        row.update(trend=9.5, avg7=9.5, avg30=9.5, low=3000)
        self.let_time_pass()
        self.press()
        self.db.refresh(card)
        self.assertIsNone(card.price_eur)
