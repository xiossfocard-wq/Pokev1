"""Idees du jour : de belles cartes a ajouter, dans un budget."""
from app.models import CatalogCard
from app.services import ideas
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
            return [card["id"] for section in ideas.daily(self.db, 5.0, day) for card in section["cards"]]

        self.assertEqual(draw("2026-12-27"), draw("2026-12-27"))
        self.assertGreater(len({tuple(draw(f"2026-12-{day}")) for day in range(10, 20)}), 5)
        # Chercher une carte la retire sans rebattre les autres.
        first, second = draw("2026-12-27")[:2]
        self.call("POST", "/wishlist", 201, json={"card_id": first})
        self.assertEqual(draw("2026-12-27")[0], second)
