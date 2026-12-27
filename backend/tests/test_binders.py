"""Classeurs libres, d'extension et automatiques."""
from tests.base import LUFFY, LUFFY_05, MANGA, NAMI, NAMI_ALT, SHANKS, TEACH, BaseCase


class BinderCase(BaseCase):
    def binder(self, **fields):
        return self.call("POST", "/binders", 201, json={"name": "Mes perles", **fields})

    def slots(self, binder_id):
        body = self.call("GET", f"/binders/{binder_id}")
        return {s["position"]: (s["card"]["id"], s["owned"]) for s in body["slots"]}

    def place(self, binder_id, position, card_id):
        self.call("PUT", f"/binders/{binder_id}/slots", 204, json={"position": position, "card_id": card_id})

    def where(self, card_id):
        place = self.call("GET", f"/catalog/cards/{card_id}")["place"]
        return place and (place["binder_id"], place["page"], place["pocket"])


class FreeBinderTests(BinderCase):
    def test_place_move_swap_and_clear(self):
        self.add(LUFFY)
        self.add(TEACH)
        binder = self.binder()["id"]
        self.place(binder, 0, LUFFY)
        self.place(binder, 5, TEACH)
        self.call("POST", f"/binders/{binder}/move", 204, json={"source": 0, "target": 5})
        self.assertEqual(self.slots(binder), {0: (TEACH, True), 5: (LUFFY, True)})
        self.call("POST", f"/binders/{binder}/move", 204, json={"source": 5, "target": 12})
        self.assertEqual(self.where(LUFFY), (binder, 2, 4))
        self.call("DELETE", f"/binders/{binder}/slots/0", 204)
        self.assertEqual(self.slots(binder), {12: (LUFFY, True)})

    def test_one_copy_cannot_fill_two_pockets(self):
        self.add(LUFFY)
        binder = self.binder()["id"]
        self.place(binder, 0, LUFFY)
        self.place(binder, 1, LUFFY)
        self.assertEqual(self.slots(binder), {0: (LUFFY, True), 1: (LUFFY, False)})

    def test_sold_card_leaves_a_visible_gap(self):
        item = self.add(LUFFY)
        binder = self.binder()["id"]
        self.place(binder, 3, LUFFY)
        self.call("POST", f"/collection/{item['id']}/sell", 201, json={"unit_price_eur": 20})
        self.assertEqual(self.slots(binder), {3: (LUFFY, False)})

    def test_fill_uses_free_pockets_and_only_unfiled_cards(self):
        for card_id in (LUFFY_05, MANGA, NAMI, LUFFY):
            self.add(card_id)
        binder = self.binder()["id"]
        self.place(binder, 1, LUFFY)
        self.assertEqual(self.call("GET", "/binders")["unfiled_count"], 3)
        self.assertEqual(self.call("POST", f"/binders/{binder}/fill", json={}), {"placed": 3})
        self.assertEqual({p: c for p, (c, _) in self.slots(binder).items()},
                         {0: NAMI, 1: LUFFY, 2: MANGA, 3: LUFFY_05})
        self.assertEqual(self.call("GET", "/binders")["unfiled_count"], 0)

    def test_fill_with_one_character_only(self):
        for card_id in (LUFFY_05, MANGA, LUFFY):
            self.add(card_id)
        binder = self.binder()["id"]
        rule = {"rule": "character", "rule_value": "Monkey D. Luffy", "order": "value"}
        self.assertEqual(self.call("POST", f"/binders/{binder}/fill", json=rule), {"placed": 2})
        self.assertEqual({p: c for p, (c, _) in self.slots(binder).items()}, {0: LUFFY, 1: LUFFY_05})

    def test_deleting_a_binder_keeps_the_cards(self):
        self.add(LUFFY)
        binder = self.binder()["id"]
        self.place(binder, 0, LUFFY)
        self.call("DELETE", f"/binders/{binder}", 204)
        self.assertEqual(self.call("GET", "/collection")["summary"]["cards_count"], 1)
        self.assertEqual(len(self.call("GET", "/binders/unfiled")), 1)


class SetBinderTests(BinderCase):
    def test_shows_missing_cards_and_fills_itself(self):
        binder = self.binder(kind="set", set_id="op09")
        self.assertEqual((binder["filled_count"], binder["total_count"]), (0, 9))
        self.add(NAMI)
        self.assertEqual(self.slots(binder["id"])[1], (NAMI, True))
        self.assertEqual(self.where(NAMI), (binder["id"], 1, 2))
        self.assertEqual(self.call("GET", "/binders")["unfiled_count"], 0)
        self.call("PUT", f"/binders/{binder['id']}/slots", 400, json={"position": 0, "card_id": LUFFY})
        small = self.call("PATCH", f"/binders/{binder['id']}", json={"include_versions": False})
        self.assertEqual(small["total_count"], 5)

    def test_needs_a_real_set(self):
        self.call("POST", "/binders", 400, json={"name": "x", "kind": "set"})
        self.call("POST", "/binders", 404, json={"name": "x", "kind": "set", "set_id": "nope"})


class AutoBinderTests(BinderCase):
    def auto(self, rule, value=None):
        return self.binder(kind="auto", rule=rule, rule_value=value)["id"]

    def cards(self, binder_id):
        return [c for c, _ in self.slots(binder_id).values()]

    def test_each_card_goes_to_one_binder_rares_first(self):
        purple = self.auto("color", "violet")
        luffy = self.auto("character", "Monkey D. Luffy")
        rares = self.auto("rares")
        for card_id in (LUFFY, LUFFY_05, "ST21-001", MANGA, NAMI, NAMI_ALT, "OP09-069"):
            self.add(card_id)
        self.assertEqual(self.cards(rares), [MANGA, LUFFY, LUFFY_05, NAMI_ALT])
        self.assertEqual(self.cards(luffy), ["ST21-001"])
        self.assertEqual(self.cards(purple), ["OP09-069"])
        self.assertEqual([e["card"]["id"] for e in self.call("GET", "/binders/unfiled")], [NAMI])
        self.assertEqual(self.where(LUFFY), (rares, 1, 2))

    def test_a_card_placed_by_hand_stays_there(self):
        self.add(MANGA)
        rares, hand = self.auto("rares"), self.binder()["id"]
        self.place(hand, 4, MANGA)
        self.assertEqual(self.cards(rares), [])
        self.assertEqual(self.where(MANGA), (hand, 1, 5))
        self.add(MANGA, quantity=2)
        body = self.call("GET", f"/binders/{rares}")
        self.assertEqual([s["copies"] for s in body["slots"]], [2])
        self.assertEqual(body["value_eur"], 3600.0)

    def test_every_screen_gives_the_same_place(self):
        # La fiche ne lit que sa carte, la liste lit tout : meme reponse.
        for card_id in (LUFFY, LUFFY_05, "ST21-001", MANGA, NAMI, NAMI_ALT, TEACH, SHANKS):
            self.add(card_id, quantity=2)
        hand, _, _ = self.binder()["id"], self.auto("rares"), self.auto("color", "violet")
        self.binder(kind="set", set_id="op09")
        self.place(hand, 11, MANGA)     # double : un a la main, un dans les belles cartes
        self.place(hand, 3, SHANKS)
        items = self.call("GET", "/collection")["items"]
        self.assertEqual([i["card"]["id"] for i in items if i["place"] is None], ["ST21-001"])
        for item in items:
            card = item["card"]
            with self.subTest(card["id"]):
                self.assertEqual(self.call("GET", f"/catalog/cards/{card['id']}")["place"], item["place"])
                checked = self.call("POST", "/check", json={"text": f"{card['name']} {card['code']}"})["cards"]
                self.assertEqual({c["id"]: c["place"] for c in checked}[card["id"]], item["place"])

    def test_suggestions_come_from_the_collection(self):
        for card_id in (LUFFY, LUFFY_05, SHANKS):
            self.add(card_id)
        body = self.call("GET", "/binders/suggestions")
        self.assertEqual(body["characters"], [
            {"value": "Monkey D. Luffy", "count": 2}, {"value": "Shanks", "count": 1},
        ])
        self.assertEqual((body["rares"], body["colors"][0]), (2, {"value": "violet", "count": 2}))

    def test_incomplete_rule_is_refused(self):
        self.call("POST", "/binders", 400, json={"name": "x", "kind": "auto"})
        self.call("POST", "/binders", 400, json={"name": "x", "kind": "auto", "rule": "color"})
