"""Cartes cochees et favoris renvoyes par un telephone jusqu'a confirmation."""
from unittest import mock

from app.services import collection
from tests.base import LUFFY, NAMI, SHANKS, BaseCase


class MarksTests(BaseCase):
    def send(self, *marks, expected=200):
        body = [{"id": f"appareil-{n:010d}", "card_id": card, "action": action, **more}
                for n, card, action, more in ((*m, {}) if len(m) == 3 else m for m in marks)]
        return self.call("POST", "/marks", expected, json={"marks": body})

    def state(self, card_id):
        card = next(c for c in self.call("GET", "/catalog/sets/op09")["cards"] if c["id"] == card_id)
        return card["owned"], card["wished"]

    def test_marks_are_applied_in_order(self):
        self.assertEqual(self.send((1, LUFFY, "add"), (2, NAMI, "wish"), (3, SHANKS, "add"), (4, SHANKS, "remove")),
                         {"unknown": []})
        self.assertEqual([self.state(c) for c in (LUFFY, NAMI, SHANKS)], [(1, False), (0, True), (0, False)])
        self.send((5, NAMI, "add"))   # trouvee : n'est plus cherchee
        self.assertEqual(self.state(NAMI), (1, False))

    def test_sending_twice_counts_once(self):
        for _ in range(3):
            self.send((1, LUFFY, "add"), (2, NAMI, "wish"))
        self.assertEqual(self.state(LUFFY), (1, False))
        self.send((2, NAMI, "wish"), (3, NAMI, "unwish"))
        self.send((2, NAMI, "wish"), (3, NAMI, "unwish"))
        self.assertEqual(self.state(NAMI), (0, False))
        self.send((4, LUFFY, "add"), (4, LUFFY, "add"))
        self.assertEqual(self.state(LUFFY), (2, False))

    def test_failure_leaves_no_trace_and_can_be_sent_again(self):
        real = collection.add_item
        with mock.patch.object(collection, "add_item", side_effect=RuntimeError):
            with self.assertRaises(RuntimeError):
                self.send((1, LUFFY, "add"))
        self.db.rollback()
        self.assertIs(collection.add_item, real)
        self.send((1, LUFFY, "add"))
        self.assertEqual(self.state(LUFFY), (1, False))

    def test_details_from_the_card_sheet(self):
        self.send((1, LUFFY, "add", {"item": {"condition": "EX", "quantity": 2, "purchase_price_eur": 4.5}}),
                  (2, NAMI, "wish", {"max_price_eur": 7}), (3, NAMI, "wish"))
        item = self.call("GET", "/collection")["items"][0]
        self.assertEqual((item["condition"], item["quantity"], item["purchase_price_eur"]), ("EX", 2, 4.5))
        # Un coeur ne remplace pas un prix maximum deja choisi.
        self.assertEqual(self.call("GET", "/wishlist")["entries"][0]["max_price_eur"], 7)

    def test_unknown_card_does_not_block_the_others(self):
        self.assertEqual(self.send((1, "XX99-999", "add"), (2, LUFFY, "add")), {"unknown": ["XX99-999"]})
        self.assertEqual(self.state(LUFFY), (1, False))

    def test_unreadable_marks_are_refused(self):
        self.send((1, LUFFY, "voler"), expected=422)
        self.call("POST", "/marks", 422, json={"marks": []})
