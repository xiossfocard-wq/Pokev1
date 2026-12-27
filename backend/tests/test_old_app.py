"""Reprise des cartes de l'ancienne app One Piece."""
from tests.base import LUFFY, LUFFY_05, MANGA, SHANKS, BaseCase


class OldAppTests(BaseCase):
    def card_row(self, card_code, slug, name, *copies, **fields):
        return {
            "id": 1, "card_code": card_code, "name_slug": slug, "display_name": name, "language": "fr",
            "exemplaires": [
                {"id": 1, "prix_paye": price, "etat": condition, "achetee_le": day[0] if day else None}
                for price, condition, *day in copies
            ], **fields,
        }

    def test_cards_and_wishes_come_back(self):
        self.assertIsNone(self.call("GET", "/old-app")["imported_at"])
        body = {
            "cartes": [
                self.card_row("OP09-119", "monkey-d-luffy", "Monkey D. Luffy", (12.5, "NM"), (None, None)),
                self.card_row("OP09-093", "marshall-d-teach-parallele", "Marshall D. Teach (Parallèle)", (30, "MP")),
                self.card_row("OP09-093", "marshall-d-teach-parallele-2", "Marshall D. Teach (Manga)", (900, "DMG")),
                self.card_row("OP05-119", "monkey-d-luffy", "Monkey D. Luffy", (10, "LP"), language="en"),
                self.card_row("OP99-001", "inconnu", "Inconnu", (1, "NM")),
            ],
            "suivi": [
                self.card_row("OP09-001", "shanks", "Shanks", prix_max=5),
                self.card_row("OP09-119", "monkey-d-luffy", "Monkey D. Luffy", prix_max=9),
            ],
        }
        self.assertEqual(self.call("POST", "/old-app", json=body), {"added": 5, "wished": 1, "unknown": ["Inconnu"]})
        items = {
            (i["card"]["id"], i["condition"], i["language"], i["purchase_price_eur"], i["quantity"])
            for i in self.call("GET", "/collection")["items"]
        }
        self.assertEqual(items, {
            (LUFFY, "NM", "fr", 12.5, 1), (LUFFY, "NM", "fr", None, 1), ("OP09-093_p1", "PL", "fr", 30, 1),
            (MANGA, "PO", "fr", 900, 1), (LUFFY_05, "LP", "en", 10, 1),
        })
        entry = self.call("GET", "/wishlist")["entries"][0]
        self.assertEqual((entry["card"]["id"], entry["max_price_eur"]), (SHANKS, 5))
        self.assertIsNotNone(self.call("GET", "/old-app")["imported_at"])

    def test_a_second_import_only_brings_the_new_copies(self):
        before = (12.5, "NM", "2026-12-01T10:00:00.250000")
        body = {"cartes": [self.card_row("OP09-119", "monkey-d-luffy", "Monkey D. Luffy", before)]}
        self.assertEqual(self.call("POST", "/old-app", json=body)["added"], 1)
        self.assertEqual(self.call("GET", "/old-app")["until"], before[2])
        self.assertEqual(self.call("POST", "/old-app", json=body)["added"], 0)

        after = (9, "NM", "2026-12-20T18:30:00")
        body["cartes"][0] = self.card_row("OP09-119", "monkey-d-luffy", "Monkey D. Luffy", before, after)
        self.assertEqual(self.call("POST", "/old-app", json=body)["added"], 1)
        prices = {i["purchase_price_eur"] for i in self.call("GET", "/collection")["items"]}
        self.assertEqual(prices, {12.5, 9})
        # Une reprise a vide ne fait pas oublier la date.
        self.call("POST", "/old-app", json={})
        self.assertEqual(self.call("POST", "/old-app", json=body)["added"], 0)

    def test_an_empty_old_app_changes_nothing(self):
        self.assertEqual(self.call("POST", "/old-app", json={}), {"added": 0, "wished": 0, "unknown": []})
