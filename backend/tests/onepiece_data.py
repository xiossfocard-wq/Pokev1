"""
Petit catalogue One Piece pour les tests, sans acces reseau.

Les fiches ont la forme exacte des sources (liste des cartes et fichiers
Cardmarket relevees le 26/12/2026) et passent par le vrai decodage ; les prix
sont arrondis pour rester lisibles.
"""
from unittest import mock

from app.collectors.cardmarket_files import CardmarketFiles
from app.collectors.onepiece_cards import CardListClient


def pack(pack_id, label, title):
    return {"id": pack_id, "raw_title": title, "title_parts": {"label": label, "title": title, "prefix": None}}


def card(card_id, pack_id, name, rarity="Rare", color="Red", category="Character"):
    return {
        "card_id": card_id, "pack_id": pack_id, "name": name, "rarity": rarity, "colors": [color],
        "category": category, "types": ["Équipage"], "cost": 5, "power": 6000,
    }


FRENCH = {
    "packs": {
        "1": pack("1", "OP-09", "LES NOUVEAUX EMPEREURS"),
        "2": pack("2", "ST-21", "GEAR 5TH"),
        "3": pack("3", "", "Cartes Promo"),
    },
    "cards": [
        card("OP09-001", "1", "Shanks", "Leader", "Red", "Leader"),
        card("OP09-050", "1", "Nami", "Rare", "Blue"),
        card("OP09-050_p1", "1", "Nami", "Rare", "Blue"),
        card("OP09-069", "1", "Baggy", "SuperRare", "Purple"),
        card("OP09-093", "1", "Marshall D. Teach", "SuperRare", "Black"),
        card("OP09-093_p1", "1", "Marshall D. Teach", "SuperRare", "Black"),
        card("OP09-093_p2", "1", "Marshall D. Teach", "SuperRare", "Black"),
        card("OP09-119", "1", "Monkey D. Luffy", "SecretRare", "Purple"),
        card("OP08-106_p1", "1", "Nami", "Special", "Yellow"),
        card("ST21-001", "2", "Monkey D. Luffy", "Leader", "Red", "Leader"),
        card("P-084", "3", "Nami", "Promo", "Blue"),
    ],
}
ENGLISH = {
    "packs": {
        "11": pack("11", "OP-09", "EMPERORS IN THE NEW WORLD"),
        "12": pack("12", "OP-05", "AWAKENING OF THE NEW ERA"),
    },
    "cards": [
        card("OP09-119", "11", "Monkey.D.Luffy", "SecretRare", "Purple"),
        card("OP09-069", "11", "Buggy", "SuperRare", "Purple"),
        card("OP05-091", "12", "Rebecca", "Rare", "Black"),
        card("OP05-100", "12", "Buggy", "Rare", "Blue"),
        card("OP05-119", "12", "Monkey.D.Luffy", "SecretRare", "Purple"),
        card("OP05-119_p1", "12", "Monkey.D.Luffy", "SecretRare", "Purple"),
        card("OP05-119_p2", "12", "Monkey.D.Luffy", "SecretRare", "Purple"),
    ],
}

WEST_09, ASIA_09, WEST_05, DECK_21 = 90, 91, 50, 21
# (fiche, extension Cardmarket, code, tendance). La fiche 104 n'a pas de prix.
PRODUCTS = [
    (100, WEST_09, "OP09-001", 2.0),
    (101, WEST_09, "OP09-050", 0.2), (102, WEST_09, "OP09-050", 8.0),
    (103, WEST_09, "OP09-069", 3.0),
    # Ordre volontairement different de l'officiel : la manga d'abord.
    (105, WEST_09, "OP09-093", 1800.0), (106, WEST_09, "OP09-093", 4.0), (107, WEST_09, "OP09-093", 40.0),
    (108, WEST_09, "OP09-119", 20.0),
    (109, WEST_09, "OP08-106", 500.0),
    (200, ASIA_09, "OP09-119", 5.0), (201, ASIA_09, "OP09-001", 1.0),
    (202, ASIA_09, "OP09-050", 0.1), (203, ASIA_09, "OP09-050", 3.0),
    (204, ASIA_09, "OP09-069", 1.0), (205, ASIA_09, "OP08-106", 200.0),
    (300, WEST_05, "OP05-091", 1.0), (104, WEST_05, "OP05-100", None),
    (301, WEST_05, "OP05-119", 13.0), (302, WEST_05, "OP05-119", 300.0), (303, WEST_05, "OP05-119", 11000.0),
    (400, DECK_21, "ST21-001", 1.0),
]
# (extension Cardmarket, nom, tendance, offre la moins chere) : pour le scelle,
# Cardmarket ne publie pas de moyennes. Fiches 900, 901...
SEALED = [
    (WEST_09, "Emperors in the New World Booster", 8.15, 6.0),
    (WEST_09, "Emperors in the New World Booster Box", 338.19, 279.0),
    (WEST_09, "Emperors in the New World Booster Box Case (12x Booster Box)", 5381.51, 3600.0),
    (WEST_09, "Emperors in the New World Sleeved Booster", 29.72, 12.5),
    (WEST_09, "Emperors in the New World Sleeved Booster Pack Case (24x Packs)", 408.85, 290.0),
    (WEST_09, "Double Pack Set Vol.6", 380.0, 80.0),
    (WEST_09, "Full Set - Emperors in the New World (OP09)", 900.0, 800.0),
    (ASIA_09, "Emperors in the New World Booster (Non-English)", 3.81, 2.0),
    (ASIA_09, "Emperors in the New World Booster Box (Asia Region Lega)", 85.57, None),
    (WEST_05, "Awakening of the New Era Booster", 18.47, 15.0),
    (WEST_05, "Awakening of the New Era Box Promotion Booster", 6.0, 5.0),
    (WEST_05, "Awakening of the New Era (12x Booster Box)", None, 8699.99),
    (WEST_05, "Awakening of the New Era Anniversary Booster", 25.0, 20.0),
    (DECK_21, "Starter Deck: EX Gear 5", 42.34, 33.0),
    (DECK_21, 'Starter Deck EX: ""Gear 5"" Bonus Pack Booster', 33.08, 35.0),
    (DECK_21, 'Starter Deck EX: ""Gear 5"" Deck Pack', 27.01, 15.0),
    (DECK_21, "Super PreRelease Starter Deck: EX Gear 5", 1739.63, 35.0),
]


def files():
    return {
        "price_guide": {"priceGuides": [
            {"idProduct": i, "low": p and p / 2, "trend": p, "avg7": p, "avg30": p, "avg1": p}
            for i, _, _, p in PRODUCTS
        ] + [
            {"idProduct": 900 + n, "low": low, "trend": trend, "avg7": None, "avg30": None, "avg1": None}
            for n, (_, _, trend, low) in enumerate(SEALED)
        ]},
        "products_singles": {"products": [
            {"idProduct": i, "name": f"Carte ({code})", "idExpansion": e} for i, e, code, _ in PRODUCTS
        ]},
        "products_nonsingles": {"products": [
            {"idProduct": 900 + n, "name": name, "idExpansion": e} for n, (e, name, _, _) in enumerate(SEALED)
        ]},
    }


class Site:
    """Sert les reponses a la place du reseau et retient les adresses lues."""

    def __init__(self):
        self.calls, self.down, self.files = [], False, files()
        self.sources = {"french": dict(FRENCH), "english": dict(ENGLISH)}
        session = mock.Mock(headers={}, get=self.get)
        self.cards, self.prices = CardListClient(session), CardmarketFiles(session)

    def get(self, url, timeout=None):
        self.calls.append(url)
        if self.down:
            import requests
            raise requests.ConnectionError("panne")
        for name, body in self.files.items():
            if name in url:
                return mock.Mock(json=lambda body=body: body)
        source = self.sources["french" if "/french/" in url else "english"]
        body = source["packs"] if url.endswith("packs.json") else {c["card_id"]: c for c in source["cards"]}
        return mock.Mock(json=lambda: body)

    def set_price(self, product_id, value):
        row = next(r for r in self.files["price_guide"]["priceGuides"] if r["idProduct"] == product_id)
        row.update(trend=value, avg7=value, avg30=value)
