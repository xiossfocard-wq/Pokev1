"""Boosters, displays et decks scelles de chaque extension, et leurs prix."""
import unittest

from sqlalchemy import inspect

from app.models import CatalogSet
from app.services import catalog
from tests.base import BaseCase
from tests.onepiece_data import WEST_09


class SealedTests(BaseCase):
    def sealed(self, set_id):
        return self.call("GET", f"/catalog/sets/{set_id}")["sealed"]

    def prices(self, set_id):
        return {
            (p["kind"], "asie" if p["asian"] else "occident"): (p["price_eur"], p["price_low_eur"])
            for p in self.sealed(set_id)
        }

    def test_booster_display_and_their_other_packagings(self):
        # Ni les lots de cartes, ni les packs, ni les boosters promotionnels.
        self.assertEqual(self.prices("op09"), {
            ("booster", "occident"): (8.15, 6.0),
            ("blister", "occident"): (29.72, 12.5),
            ("display", "occident"): (338.19, 279.0),
            ("carton", "occident"): (5381.51, 3600.0),
            ("booster", "asie"): (3.81, 2.0),
            ("display", "asie"): (85.57, None),
        })
        self.assertEqual(self.prices("op05"), {
            ("booster", "occident"): (18.47, 15.0), ("carton", "occident"): (None, 8699.99),
        })
        self.assertEqual([len(self.sealed(set_id)) for set_id in ("op09", "op05")], [6, 2])

    def test_deck_without_its_bonus_packs(self):
        self.assertEqual(self.prices("st21"), {("deck", "occident"): (42.34, 33.0)})

    def test_promos_have_none(self):
        self.assertEqual(self.sealed("promo-fr"), [])

    def test_links_to_the_right_cardmarket_page_with_the_reading_time(self):
        body = self.call("GET", "/catalog/sets/op09")
        names = {p["idProduct"]: p["name"] for p in self.site.files["products_nonsingles"]["products"]}
        display = next(p for p in body["sealed"] if p["kind"] == "display" and not p["asian"])
        self.assertEqual(names[display["product_id"]], "Emperors in the New World Booster Box")
        self.assertEqual(body["prices_at"], catalog.prices_at(self.db))

    def test_prices_follow_the_market(self):
        self.site.set_price(901, 350.0)
        catalog.refresh_prices(self.db, self.site.prices)
        self.assertEqual(self.prices("op09")["display", "occident"], (350.0, 279.0))

        products = self.site.files["products_nonsingles"]["products"]
        products[:] = [p for p in products if p["idProduct"] != 901]
        catalog.refresh_prices(self.db, self.site.prices)
        self.assertNotIn(("display", "occident"), self.prices("op09"))

        # Plus aucun produit : le fichier est incomplet, on garde ce qu'on a.
        products[:] = [p for p in products if p["idExpansion"] != WEST_09]
        products[:] = [p for p in products if "Non-English" not in p["name"] and "Asia" not in p["name"]]
        catalog.refresh_prices(self.db, self.site.prices)
        self.assertEqual(self.prices("op09")["booster", "occident"], (8.15, 6.0))

    def test_cards_do_not_carry_them(self):
        # Une collection de cinq mille cartes les relirait cinq mille fois.
        self.db.expire_all()
        self.assertIn("sealed", inspect(self.db.query(CatalogSet).first()).unloaded)
        self.assertNotIn("sealed", self.call("GET", "/catalog/sets")["sets"][0])


if __name__ == "__main__":
    unittest.main()
