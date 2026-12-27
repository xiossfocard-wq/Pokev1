"""Personnages, equipages et verification d'une annonce."""
from app.collectors.onepiece_cards import CardListClient, SAME_CHARACTER
from app.models import CatalogCard
from app.services import explore
from tests.base import LUFFY, LUFFY_05, MANGA, NAMI, NAMI_ALT, TEACH, BaseCase


class ExploreTests(BaseCase):
    def types(self, card_id, *types):
        self.card(card_id).types = list(types)
        self.db.commit()

    def test_progress_by_character(self):
        self.add(LUFFY, quantity=3)
        people = {c["name"]: c for c in self.call("GET", "/catalog/explore")["characters"]}
        luffy = people["Monkey D. Luffy"]
        # OP09-119, ST21-001, et les trois OP05-119 anglaises.
        self.assertEqual((luffy["cards"], luffy["owned"]), (5, 1))
        self.assertEqual((luffy["rares"], luffy["rares_owned"], luffy["rare_from_eur"]), (4, 1, 13.0))
        # Une seule des belles cartes manquantes coute 20 euros ou moins.
        self.assertEqual(luffy["rares_cheap"], 1)
        self.assertEqual(luffy["cover"], self.card("en-OP05-119_p2").image)

    def test_cards_of_a_character(self):
        self.add(TEACH)
        body = self.call("GET", "/catalog/explore/character", params={"name": "Marshall D. Teach"})
        self.assertEqual([(c["id"], c["owned"]) for c in body["cards"]], [(TEACH, 1), ("OP09-093_p1", 0), (MANGA, 0)])
        self.call("GET", "/catalog/explore/character", 404, params={"name": "Personne"})

    def test_aliases_are_one_person(self):
        self.assertEqual(SAME_CHARACTER["Zorojuro"], "Roronoa Zoro")
        self.assertFalse(set(SAME_CHARACTER.values()) & set(SAME_CHARACTER))

    def test_french_and_english_types_make_one_crew(self):
        for card in self.db.query(CatalogCard):
            card.types = []
        self.types(LUFFY, "Équipage de Chapeau de paille", "Supernovae")
        self.types(LUFFY_05, "Straw Hat Crew", "Supernovas")
        self.types(NAMI, "Germa 66", "Famille Vinsmoke")
        self.types(TEACH, "Pays de Wano")
        crews = {c["key"]: c for c in self.call("GET", "/catalog/explore")["crews"]}
        self.assertEqual({k: c["cards"] for k, c in crews.items()}, {
            "equipage-de-chapeau-de-paille": 2, "supernovae": 2, "famille-vinsmoke": 1,
        })
        body = self.call("GET", "/catalog/explore/crew", params={"key": "equipage-de-chapeau-de-paille"})
        self.assertEqual(body["name"], "Équipage de Chapeau de paille")
        self.assertEqual({c["id"] for c in body["cards"]}, {LUFFY, LUFFY_05})
        self.call("GET", "/catalog/explore/crew", 404, params={"key": "inconnu"})

    def test_a_future_crew_appears_by_itself(self):
        cards = self.db.query(CatalogCard).limit(explore._NEW_CREW_CARDS).all()
        for card in self.db.query(CatalogCard):
            card.types = []
        for card in cards:
            card.types = ["Équipage d'Imu"]
        self.db.commit()
        crews = self.call("GET", "/catalog/explore")["crews"]
        self.assertEqual([(c["key"], c["name"]) for c in crews], [("equipage-d-imu", "Équipage d'Imu")])
        found = self.call("GET", "/catalog/explore/crew", params={"key": "equipage-d-imu"})
        self.assertEqual(len(found["cards"]), len(cards))

    def test_curated_crews_do_not_overlap(self):
        kinds = [kind for types in explore._TYPES.values() for kind in types]
        self.assertEqual(len(kinds), len(set(kinds)))


class CheckTests(BaseCase):
    LINK = "https://www.vinted.fr/items/9559647063-carte-one-piece-{}?referrer=catalog"

    def check(self, text):
        return self.call("POST", "/check", json={"text": text})

    def ids(self, text):
        return [c["id"] for c in self.check(text)["cards"]]

    def test_a_shared_link_is_enough(self):
        body = self.check("Regarde ça sur Vinted : " + self.LINK.format("teach-manga-op09-093-fr"))
        self.assertEqual(body["url"], "https://www.vinted.fr/items/9559647063-carte-one-piece-teach-manga-op09-093-fr")
        self.assertEqual((body["codes"], body["version"], body["certain"]), (["OP09-093"], "manga", True))
        self.assertEqual(body["cards"][0]["id"], MANGA)
        self.assertEqual(len(body["cards"]), 3)   # les autres versions suivent

    def test_an_unnamed_version_is_a_guess(self):
        body = self.check("Teach OP09-093 45 €")
        self.assertEqual((body["cards"][0]["id"], body["certain"], body["asked_eur"]), (TEACH, False, 45.0))
        self.assertTrue(self.check("Luffy OP09-119")["certain"])   # une seule version existe

    def test_prices_as_people_write_them(self):
        for text, expected in (
            ("OP09-119 12,50 €", 12.5), ("OP09-119 1 200€", 1200.0), ("OP09-119 1.200 €", 1200.0),
            ("OP09-119 8.5 eur", 8.5), ("OP09-119", None), ("OP09-119 Europe", None),
        ):
            with self.subTest(text):
                self.assertEqual(self.check(text)["asked_eur"], expected)

    def test_without_a_code_the_name_gives_candidates(self):
        self.assertEqual(set(self.ids("carte one piece nami rare neuve")), {NAMI, NAMI_ALT, "OP08-106_p1", "P-084"})
        self.assertEqual(self.ids(self.LINK.format("nami-alternative-full-art")), [NAMI_ALT])
        self.assertEqual(self.ids("Barbe noire manga carte one piece"), [MANGA])
        self.assertEqual(self.ids("lot de cartes diverses"), [])
        self.assertEqual(self.ids("https://www.vinted.fr/items/123"), [])

    def test_warnings_and_what_you_already_have(self):
        self.add(TEACH, quantity=2)
        body = self.check("Lot Teach OP09-093 proxy japonais")
        self.assertEqual((body["fake"], body["lot"], body["asian"]), (True, True, True))
        self.assertEqual((body["cards"][0]["owned"], body["cards"][0]["place"]), (2, None))
