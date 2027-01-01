"""
Version de chaque carte et fiche Cardmarket qui lui correspond.

Chaque cas reprend une anomalie relevee dans les vrais fichiers : une erreur
ici affiche une carte a 20 centimes au prix de sa version de collection.
"""
import unittest

from app.collectors.cardmarket_files import match_products, price_values
from app.collectors.onepiece_cards import build_catalog
from tests.onepiece_data import card, pack


def catalog_of(*cards, packs):
    """{identifiant: fiche} pour un catalogue purement francais."""
    empty = {"packs": {}, "cards": {}}
    return {c["id"]: c for c in build_catalog({
        "fr": {"packs": {p["id"]: p for p in packs}, "cards": {c["card_id"]: c for c in cards}},
        "en": empty,
    })["cards"]}


def prices_of(cards, products, sealed=()):
    """{identifiant: prix}. `products` : (fiche, extension Cardmarket, code, prix)."""
    files = {
        "singles": [{"idProduct": i, "name": f"Carte ({code})", "idExpansion": e} for i, e, code, _ in products],
        "sealed": [{"idProduct": 1000 + n, "name": name, "idExpansion": e} for n, (e, name) in enumerate(sealed)],
        "prices": {i: {"idProduct": i, "trend": p, "avg7": p, "avg30": p} for i, _, _, p in products},
    }
    matches, _ = match_products(list(cards.values()), files)
    return {i: price_values(m, files["prices"])["price_eur"] for i, m in matches.items()}


BEST = pack("1", "PRB-01", "ONE PIECE CARD THE BEST")
BOOSTER = pack("2", "OP-02", "PARAMOUNT WAR")
ANIME = pack("3", "EB-02", "ANIME 25TH COLLECTION")
DECK = pack("4", "ST-11", "UTA")


class VersionTests(unittest.TestCase):
    def versions(self, *cards):
        found = catalog_of(*cards, packs=[BEST, BOOSTER, ANIME, DECK])
        return [found[c["card_id"]]["version"] for c in cards]

    def test_the_best_goes_from_plain_reprint_to_new_artwork(self):
        four = [card(f"OP06-065_p{n}", "1", "Niji Vinsmoke", "Rare") for n in (1, 2, 3, 4)]
        self.assertEqual(self.versions(*four), ["reedition", "reedition", "alternative", "alternative"])
        three = [card(i, "1", "Raizo", "Uncommon") for i in ("OP01-052_r1", "OP01-052_p2", "OP01-052_p3")]
        self.assertEqual(self.versions(*three), ["reedition", "reedition", "alternative"])

    def test_the_best_rare_cards_have_no_shiny_reprint(self):
        two = [card(f"OP01-024_p{n}", "1", "Monkey D. Luffy", "SuperRare") for n in (1, 2)]
        self.assertEqual(self.versions(*two), ["reedition", "alternative"])
        common = [card(i, "1", "Baggy", "Common") for i in ("OP09-079_r1", "OP09-079_p1")]
        self.assertEqual(self.versions(*common), ["reedition", "reedition"])
        # Une manga ne compte pas parmi les reeditions.
        secret = [card(f"OP05-119_p{n}", "1", "Monkey D. Luffy", "SecretRare") for n in (2, 3, 4)]
        self.assertEqual(self.versions(*secret), ["reedition", "alternative", "manga"])

    def test_card_from_another_set(self):
        self.assertEqual(self.versions(
            card("OP05-060_p2", "3", "Monkey D. Luffy", "Leader", category="Leader"),
            card("OP02-041_p2", "4", "Monkey D. Luffy", "Rare"),
        ), ["alternative", "reedition"])


class PriceTests(unittest.TestCase):
    def test_common_version_never_costs_more_than_the_rare_one(self):
        # Le Leader alternatif de l'OP-02 a ete mis en vente avant la carte
        # ordinaire : sa fiche est la premiere.
        cards = catalog_of(
            card("OP02-026", "2", "Sanji", "Leader", category="Leader"),
            card("OP02-026_p1", "2", "Sanji", "Leader", category="Leader"),
            card("OP02-030", "2", "Oden", "SuperRare"), card("OP02-030_p1", "2", "Oden", "SuperRare"),
            packs=[BOOSTER],
        )
        self.assertEqual(prices_of(cards, [
            (1, 50, "OP02-026", 101.87), (2, 50, "OP02-026", 0.26),
            (3, 50, "OP02-030", 0.7), (4, 50, "OP02-030", 0.65),
        ]), {"OP02-026": 0.26, "OP02-026_p1": 101.87, "OP02-030": 0.7, "OP02-030_p1": 0.65})

    def test_unknown_price_does_not_hide_a_swap(self):
        cards = catalog_of(
            *[card(i, "2", "Ace", "SecretRare") for i in ("OP02-013", "OP02-013_p1", "OP02-013_p3")],
            packs=[BOOSTER],
        )
        self.assertEqual(prices_of(cards, [
            (1, 50, "OP02-013", 30.0), (2, 50, "OP02-013", 2.5), (3, 50, "OP02-013", None),
        ]), {"OP02-013": 2.5, "OP02-013_p1": 30.0, "OP02-013_p3": None})

    def test_reprint_added_months_later(self):
        # La reedition simple n'a eu sa fiche que quatre mois apres les autres.
        cards = catalog_of(
            *[card(f"OP06-065_p{n}", "1", "Niji Vinsmoke", "Rare") for n in (1, 2, 3, 4)], packs=[BEST],
        )
        self.assertEqual(prices_of(cards, [
            (10, 60, "OP06-065", 0.06), (11, 60, "OP06-065", 5.02),
            (12, 60, "OP06-065", 6.62), (90, 60, "OP06-065", 0.04),
        ]), {"OP06-065_p1": 0.04, "OP06-065_p2": 0.06, "OP06-065_p3": 5.02, "OP06-065_p4": 6.62})

    def test_stamped_print_is_not_the_deck_card(self):
        # Cardmarket ouvre deux fiches, le catalogue officiel une seule.
        cards = catalog_of(card("OP02-001", "2", "Barbe Blanche", "Leader"), packs=[BOOSTER])
        self.assertEqual(
            prices_of(cards, [(1, 50, "OP02-001", 149.08), (2, 50, "OP02-001", 1.94)]), {"OP02-001": 1.94}
        )

    def test_deck_made_of_reprints_keeps_its_own_prices(self):
        reprints = [f"OP02-0{n}" for n in range(28, 36)]
        cards = catalog_of(
            *[card(i, "2", "Oden") for i in reprints], *[card(f"{i}_p1", "4", "Oden") for i in reprints],
            card("ST11-001", "4", "Uta", "Leader"), packs=[BOOSTER, DECK],
        )
        found = prices_of(cards, [
            *[(n, 50, code, 1.0 + n) for n, code in enumerate(reprints, 1)], (99, 70, "ST11-001", 1.06),
        ])
        self.assertEqual(found["ST11-001"], 1.06)
        # Les reeditions sans fiche valent la carte d'origine.
        self.assertEqual(found["OP02-030_p1"], found["OP02-030"])


if __name__ == "__main__":
    unittest.main()
