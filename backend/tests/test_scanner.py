"""Scanner : liste des cartes et enregistrement d'une page lue."""
from app.models import CatalogCard
from tests.base import LUFFY, LUFFY_05, MANGA, NAMI, SHANKS, TEACH, BaseCase


class ScannerTests(BaseCase):
    def scan(self, cards, expected=200, **body):
        return self.call("POST", "/scan", expected, json={"cards": cards, **body})

    def owned(self):
        return {i["card"]["id"]: (i["quantity"], i["language"]) for i in self.call("GET", "/collection")["items"]}

    def binder(self, **fields):
        return self.call("POST", "/binders", 201, json={"name": "Vrac", "pockets": 9, **fields})["id"]

    def pockets(self, binder_id):
        return {s["position"]: s["card"]["id"] for s in self.call("GET", f"/binders/{binder_id}")["slots"]}

    def test_the_list_has_every_card_with_what_you_own(self):
        self.add(LUFFY, quantity=2)
        self.call("POST", "/wishlist", 201, json={"card_id": NAMI})
        body = self.call("GET", "/catalog/scan")
        cards = {row[0]: dict(zip(body["columns"], row)) for row in body["cards"]}
        self.assertEqual(len(cards), self.db.query(CatalogCard).count())
        self.assertEqual((cards[LUFFY]["owned"], cards[NAMI]["owned"]), (2, 0))
        self.assertEqual([cards[c]["wished"] for c in (LUFFY, NAMI)], [False, True])
        self.assertEqual(cards[MANGA]["version"], "manga")
        self.assertEqual(body["sets"][cards[LUFFY_05]["set_id"]]["language"], "en")

    def test_a_page_is_added_and_filed(self):
        binder = self.binder()
        page = [LUFFY, None, TEACH, LUFFY, "inconnue", None, None, None, LUFFY_05]
        self.assertEqual(self.scan(page, binder_id=binder, page=2), {"added": 4, "placed": 4})
        self.assertEqual(self.owned(), {LUFFY: (2, "fr"), TEACH: (1, "fr"), LUFFY_05: (1, "en")})
        self.assertEqual(self.pockets(binder), {9: LUFFY, 11: TEACH, 12: LUFFY, 17: LUFFY_05})
        # Relue apres un echange : la nouvelle carte remplace, les pochettes
        # non reconnues gardent ce qu'elles avaient.
        self.assertEqual(self.scan([NAMI, *[None] * 8], binder_id=binder, page=2)["placed"], 1)
        self.assertEqual(self.pockets(binder), {9: NAMI, 11: TEACH, 12: LUFFY, 17: LUFFY_05})

    def test_only_what_is_missing(self):
        self.add(LUFFY)
        self.assertEqual(self.scan([LUFFY, LUFFY, SHANKS], add="missing")["added"], 2)
        self.assertEqual(self.owned(), {LUFFY: (2, "fr"), SHANKS: (1, "fr")})
        self.assertEqual(self.scan([LUFFY, SHANKS, NAMI], add="none"), {"added": 0, "placed": 0})
        self.assertNotIn(NAMI, self.owned())

    def test_a_card_filed_elsewhere_is_a_second_copy(self):
        binder = self.binder()
        first, second = [LUFFY, SHANKS, *[None] * 7], [LUFFY, NAMI, *[None] * 7]
        self.assertEqual(self.scan(first, add="missing", binder_id=binder, page=1)["added"], 2)
        # Relire la meme page n'ajoute rien ; la revoir page 2, si.
        self.assertEqual(self.scan(first, add="missing", binder_id=binder, page=1)["added"], 0)
        self.assertEqual(self.scan(second, add="missing", binder_id=binder, page=2)["added"], 2)
        self.assertEqual(self.owned(), {LUFFY: (2, "fr"), SHANKS: (1, "fr"), NAMI: (1, "fr")})
        # Un double deja saisi suffit.
        self.add(SHANKS)
        other = self.binder(name="Doubles")
        self.assertEqual(self.scan([SHANKS], add="missing", binder_id=other)["added"], 0)

    def test_only_a_free_binder_can_be_filled(self):
        rares = self.binder(kind="auto", rule="rares")
        self.scan([LUFFY], 400, binder_id=rares)
        self.scan([LUFFY], 404, binder_id=999)
        self.assertEqual(self.owned(), {})

    def test_a_quick_add_keeps_the_language_of_the_set(self):
        self.call("POST", "/collection/quick", json={"card_id": LUFFY_05, "delta": 1})
        self.assertEqual(self.owned(), {LUFFY_05: (1, "en")})
