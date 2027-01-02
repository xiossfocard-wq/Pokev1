"""Rentabilite de l'achat d'un display ou d'un deck neuf."""
import unittest
from unittest import mock

from sqlalchemy import create_engine, event, inspect, text
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import database
from app.models import CatalogCard, CatalogSet
from app.services import catalog, profitability
from app.services.profitability import open_deck, open_display, verdict
from tests.base import BaseCase

DISPLAY = 901   # fiche du display OP09, 338,19 EUR


class DisplayTests(unittest.TestCase):
    def value(self, set_id, cards, price=1000.0):
        return open_display(set_id, cards, price)["value_eur"]

    def test_each_kind_counts_as_often_as_it_is_found(self):
        cards = [
            ("C", "normale", 1.0), ("UC", "normale", 1.0), ("R", "normale", 1.0), ("L", "normale", 1.0),
            ("SR", "normale", 2.0), ("SR", "normale", 4.0), ("SEC", "normale", 30.0), ("SR", "alternative", 10.0),
            ("L", "alternative", 30.0), ("SP", "speciale", 60.0), ("SR", "wanted", 60.0), ("TR", "tresor", 120.0),
            ("SEC", "manga", 400.0), ("SEC", "manga_rouge", 800.0),
        ]
        self.assertEqual(self.value("op30", cards), 168 + 72 + 34 + 4 + 7 * 3 + 20 + 13 + 10 + 10 + 10 + 15)

    def test_small_change_and_unpriced_cards_are_worth_nothing(self):
        cards = [("C", "normale", 0.9), ("UC", "normale", None), ("SR", "normale", 2.0), ("SR", "normale", 0.5)]
        self.assertEqual(self.value("op30", cards), 7)

    def test_a_price_out_of_line_reveals_a_card_as_rare_as_a_manga(self):
        cards = [("SR", "alternative", 10.0)] * 9
        self.assertEqual(self.value("op30", cards + [("SEC", "alternative", 290.0)]), 1.3 * 38)
        self.assertEqual(self.value("op30", cards + [("SEC", "alternative", 4000.0)]), 13 + 100)

    def test_no_card_counts_for_more_than_ten_displays(self):
        self.assertEqual(self.value("op30", [("SEC", "manga", 20000.0)], price=100.0), 25)

    def test_extra_boosters_have_rares_instead_of_uncommons(self):
        rares = [("R", "normale", 2.0)]
        self.assertEqual(self.value("eb09", rares), 2 * (34 + 72))
        self.assertEqual(self.value("op30", rares + [("UC", "normale", 0.1)]), 2 * 34)

    def test_premium_boosters_have_their_own_rates(self):
        self.assertEqual(self.value("prb09", [("R", "reedition", 2.0), ("SEC", "reedition", 5.0)]), 2 * 20 + 5 * 2)

    def test_one_great_card_does_not_make_the_usual_display(self):
        cards = [("SR", "normale", 1.0), ("SEC", "manga", 4000.0)]
        found = open_display("op30", cards, 400.0)
        self.assertEqual((found["value_eur"], found["typical_eur"]), (107, 7))
        self.assertIn(found["repaid_percent"], (2, 3))   # un display sur quarante
        self.assertEqual(found, open_display("op30", cards, 400.0))


class DeckTests(unittest.TestCase):
    CARDS = [("L", "normale", 2.0), ("SR", "normale", 3.0), ("SR", "normale", 4.0), *[("C", "normale", 1.0)] * 12]
    OWN = 2 + 2 * (3 + 4) + 46

    def test_content_and_the_booster_given_with_it(self):
        self.assertEqual(open_deck("st16", self.CARDS, {"prb01": 14.5, "op11": 4.5}), {
            "value_eur": self.OWN + 14.5, "gift": "prb01", "gift_eur": 14.5,
        })
        self.assertEqual(open_deck("st16", self.CARDS, {})["gift_eur"], 0)

    def test_three_of_its_alternatives_are_given(self):
        cards = self.CARDS + [("L", "alternative", 9.0), ("SR", "alternative", 5.0), ("C", "alternative", 0.5)]
        found = open_deck("st21", cards, {})
        self.assertEqual((found["gift"], found["gift_eur"], found["value_eur"]), ("alternatives", 14, self.OWN + 14))

    def test_without_gift(self):
        self.assertEqual(open_deck("st01", self.CARDS, {"prb01": 14.5}), {
            "value_eur": self.OWN, "gift": None, "gift_eur": 0,
        })


class VerdictTests(unittest.TestCase):
    def test_labels(self):
        self.assertEqual(
            {score: (verdict(score, False), verdict(score, True)) for score in (90, 89, 50, 49)},
            {
                90: ("rentable", "cher_rentable"), 89: ("accessible", "pas_rentable"),
                50: ("accessible", "pas_rentable"), 49: ("pas_rentable", "pas_rentable"),
            },
        )


class CatalogTests(BaseCase):
    def profit(self, set_id):
        return self.call("GET", f"/catalog/sets/{set_id}")["profit"]

    def refresh(self):
        catalog.refresh_prices(self.db, self.site.prices)

    def test_score_of_a_display(self):
        # Leader 2 EUR, super rares 3 et 4, secrete 20, alternatives 8 et 40, SP 500, manga 1800.
        value = 4 * 2 + 7 * 3.5 + 2 / 3 * 20 + 1.3 * 24 + 500 / 6 + 1800 / 40
        profit = self.profit("op09")
        self.assertAlmostEqual(profit["value_eur"], value, 1)
        self.assertEqual((profit["score"], profit["verdict"], profit["price_eur"]), (61, "pas_rentable", 338.19))

    def test_the_list_gives_the_same_and_nothing_without_a_price(self):
        listed = {s["id"]: s["profit"] for s in self.call("GET", "/catalog/sets")["sets"]}
        self.assertEqual(listed["op09"], self.profit("op09"))
        self.assertEqual(listed["st21"]["verdict"], "pas_rentable")
        # Cardmarket ne vend pas de display OP05 dans ces fiches.
        self.assertEqual((listed["op05"], listed["promo-fr"]), (None, None))

    def test_follows_the_price_of_the_display(self):
        for price, expected in ((150.0, "rentable"), (210.0, "cher_rentable"), (230.0, "pas_rentable")):
            self.site.set_price(DISPLAY, price)
            self.refresh()
            self.assertEqual(self.profit("op09")["verdict"], expected, price)

        products = self.site.files["products_nonsingles"]["products"]
        products[:] = [p for p in products if p["idProduct"] != DISPLAY]
        self.refresh()
        self.assertIsNone(self.profit("op09"))

    def test_a_falling_card_counts_at_its_last_price(self):
        before = self.profit("op09")["value_eur"]
        row = next(r for r in self.site.files["price_guide"]["priceGuides"] if r["idProduct"] == 108)
        row["trend"] = 8.0
        self.refresh()
        self.assertEqual(self.card("OP09-119").price_eur, 20.0)
        self.assertAlmostEqual(self.profit("op09")["value_eur"], before - 2 / 3 * 12, 1)

    def test_no_score_before_most_cards_have_a_price(self):
        self.db.query(CatalogCard).filter(
            CatalogCard.id.in_(["OP09-001", "OP09-050", "OP09-069"])
        ).update({"price_eur": None})
        self.assertIsNone({row["id"]: row["profit"] for row in profitability.all_sets(self.db)}["op09"])

    def test_read_at_once_for_the_list_and_never_with_the_cards(self):
        self.db.expire_all()
        self.assertIn("profit", inspect(self.db.query(CatalogSet).first()).unloaded)

        def session():
            with sessionmaker(bind=self.engine, autoflush=False)() as db:
                yield db

        self.api.app.dependency_overrides[database.get_db] = session
        queries = []
        event.listen(self.engine, "before_cursor_execute", lambda *args: queries.append(args[2]))
        self.call("GET", "/catalog/sets")
        few = len(queries)
        self.db.add_all([
            CatalogSet(id=f"op{n}", code=f"OP{n}", name="Suite", family="booster", language="fr") for n in range(40, 60)
        ])
        self.db.commit()
        queries.clear()
        self.assertGreater(len(self.call("GET", "/catalog/sets")["sets"]), 20)
        self.assertLessEqual(len(queries), few)

    def test_an_older_base_gets_the_columns(self):
        engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
        self.addCleanup(engine.dispose)
        database.Base.metadata.create_all(engine)
        with engine.begin() as connection:
            for column in ("sealed", "profit"):
                connection.execute(text(f"ALTER TABLE op_sets DROP COLUMN {column}"))
        with mock.patch.object(database, "engine", engine):
            database._ajouter_colonnes_manquantes()
        self.assertLessEqual({"sealed", "profit"}, {c["name"] for c in inspect(engine).get_columns("op_sets")})


if __name__ == "__main__":
    unittest.main()
