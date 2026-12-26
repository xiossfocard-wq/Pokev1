"""
Prix Cardmarket, lus dans les fichiers que Cardmarket publie chaque jour en
libre acces : la liste des produits et le guide des prix.

Ces fichiers donnent le code imprime sur la carte (« OP09-119 ») mais ni
l'extension ni la version en clair. On les retrouve ainsi :
- l'extension : celle dont les codes recouvrent le mieux les notres ;
- l'edition : le nom des boosters scelles distingue l'asiatique
  (« Non-English », « Asia Region Legal ») de l'occidentale, commune au
  francais et a l'anglais. Les prix n'ont rien a voir ;
- la version : Cardmarket cree les fiches dans l'ordre officiel (normale,
  alternative, manga...), verifie extension par extension.
"""
import logging
import re
from collections import Counter, defaultdict
from statistics import median
from typing import Dict, List, Optional

import requests

from app.collectors.onepiece_cards import CARD_CODE, USER_AGENT

logger = logging.getLogger(__name__)

BASE_URL = "https://downloads.s3.cardmarket.com/productCatalog"
FILES = {
    "prices": f"{BASE_URL}/priceGuide/price_guide_18.json",
    "singles": f"{BASE_URL}/productList/products_singles_18.json",
    "sealed": f"{BASE_URL}/productList/products_nonsingles_18.json",
}
TIMEOUT = 60

_ASIAN = re.compile(r"non-english|asia region|japanese", re.IGNORECASE)
# En dessous, l'extension la plus proche n'est pas la bonne : mieux vaut pas
# de prix qu'un prix d'une autre carte.
MIN_COVERAGE = 0.5

# Rang de prix attendu dans une extension qui contient une carte manga.
_TIER = {"normale": 0, "alternative": 1, "speciale": 2, "tresor": 2, "wanted": 2, "manga": 3, "manga_rouge": 4}

# Une fiche anglaise supplementaire decale l'ordre de ce cas unique ; les
# correspondances sont deduites des rapports de prix de l'edition japonaise.
_FIXED = {"OP13-119_p2": 857346, "OP13-119_p3": 857347, "OP13-119_p4": 857344}


class CardmarketFiles:
    def __init__(self, session: Optional[requests.Session] = None):
        self.session = session or requests.Session()
        self.session.headers["User-Agent"] = USER_AGENT

    def fetch(self) -> Optional[dict]:
        """Les trois fichiers du jour, ou None si l'un d'eux manque."""
        out = {}
        try:
            for name, url in FILES.items():
                response = self.session.get(url, timeout=TIMEOUT)
                response.raise_for_status()
                out[name] = response.json()
            return {
                "prices": {row["idProduct"]: row for row in out["prices"]["priceGuides"]},
                "singles": out["singles"]["products"],
                "sealed": out["sealed"]["products"],
            }
        except (requests.RequestException, ValueError, KeyError) as exc:
            logger.error("Cardmarket : telechargement des prix echoue (%s)", exc)
            return None


def market_price(row: Optional[dict]) -> Optional[float]:
    """
    Prix de marche : mediane de la tendance et des moyennes sur 7 et 30 jours.
    La tendance seule s'emballe sur les cartes cheres, ou une vente isolee
    suffit a la doubler.
    """
    values = [row[k] for k in ("trend", "avg7", "avg30") if row.get(k)] if row else []
    return round(median(values), 2) if values else None


def _expansions(files: dict) -> tuple:
    """({extension: {code: [produits]}}, extensions asiatiques)."""
    expansions = defaultdict(lambda: defaultdict(list))
    for product in sorted(files["singles"], key=lambda p: p["idProduct"]):
        found = CARD_CODE.search(product["name"])
        if found:
            expansions[product["idExpansion"]][found.group(1)].append(product["idProduct"])
    total, asian = Counter(), Counter()
    for product in files["sealed"]:
        total[product["idExpansion"]] += 1
        asian[product["idExpansion"]] += bool(_ASIAN.search(product["name"]))
    return expansions, {e for e in expansions if asian[e] * 2 > total[e]}


def _closest(codes: Dict[str, List[dict]], candidates: Dict[int, dict]) -> Optional[int]:
    size = sum(len(cards) for cards in codes.values())
    best, best_score = None, (0.0, 0)
    for expansion, products in candidates.items():
        shared = sum(min(len(cards), len(products[c])) for c, cards in codes.items() if c in products)
        score = (shared / size, -sum(len(p) for p in products.values()))
        if score > best_score:
            best, best_score = expansion, score
    return best if best_score[0] >= MIN_COVERAGE else None


def _pair(cards: List[dict], products: List[int], price) -> Dict[str, int]:
    """Associe les versions d'un meme code aux fiches Cardmarket."""
    cards = sorted(cards, key=lambda c: c["rank"])
    if not products:
        return {}
    if len(cards) != len(products):
        # Nombre de versions different : seule la version normale est sure.
        sure = cards[0]["version"] == "normale" or len(cards) == 1
        paired = {cards[0]["id"]: products[0]} if sure else {}
    elif any(c["version"] == "manga" for c in cards) and all(price(p) for p in products):
        # Les fiches des cartes rares ne suivent pas toujours l'ordre
        # officiel, mais une manga vaut toujours plus que les autres.
        by_tier = sorted(cards, key=lambda c: (_TIER.get(c["version"], 1), c["rank"]))
        paired = {c["id"]: p for c, p in zip(by_tier, sorted(products, key=price))}
    else:
        paired = {c["id"]: p for c, p in zip(cards, products)}
    paired.update({c["id"]: _FIXED[c["id"]] for c in cards if _FIXED.get(c["id"]) in products})
    return paired


def match_products(cards: List[dict], files: dict) -> Dict[str, dict]:
    """
    {carte: {"product_id", "asian_product_id"}}. `cards` : dictionnaires avec
    id, set_id, code, rank et version.
    """
    expansions, asian = _expansions(files)
    price = lambda product_id: market_price(files["prices"].get(product_id))  # noqa: E731
    western_pool = {e: codes for e, codes in expansions.items() if e not in asian}
    asian_pool = {e: codes for e, codes in expansions.items() if e in asian}

    by_set: Dict[str, Dict[str, List[dict]]] = defaultdict(lambda: defaultdict(list))
    for card in cards:
        by_set[card["set_id"]][card["code"]].append(card)
    regular = {s: codes for s, codes in by_set.items() if not s.startswith(("promo", "autres"))}

    out: Dict[str, dict] = defaultdict(dict)
    used = set()
    for codes in regular.values():
        for key, pool in (("product_id", western_pool), ("asian_product_id", asian_pool)):
            expansion = _closest(codes, pool)
            if expansion is None:
                continue
            used.add(expansion)
            for code, versions in codes.items():
                for card_id, product in _pair(versions, pool[expansion].get(code, []), price).items():
                    out[card_id][key] = product

    # Les promos sont eparpillees dans des dizaines d'extensions Cardmarket.
    # On ne retient que les codes sans ambiguite.
    leftovers = defaultdict(list)
    for expansion, codes in western_pool.items():
        if expansion not in used:
            for code, products in codes.items():
                leftovers[code] += products
    for set_id, codes in by_set.items():
        if set_id in regular:
            continue
        for code, versions in codes.items():
            products = sorted(leftovers.get(code, []))
            if len(products) == len(versions):
                for card_id, product in _pair(versions, products, price).items():
                    out[card_id]["product_id"] = product
            elif len(versions) == 1 and _same_price([price(p) for p in products]):
                out[versions[0]["id"]]["product_id"] = products[len(products) // 2]

    # Cardmarket ne cree pas de fiche pour les cartes communes rejouees telles
    # quelles dans un deck : elles valent la carte d'origine.
    normal = {c["code"]: c["id"] for c in cards if c["version"] == "normale"}
    for card in cards:
        original = out.get(normal.get(card["code"]), {}).get("product_id")
        if card["set_id"].startswith("st") and card["version"] == "reedition" and original:
            out[card["id"]].setdefault("product_id", original)
    return dict(out)


def _same_price(values: List[Optional[float]]) -> bool:
    known = [v for v in values if v]
    return bool(known) and max(known) <= max(1.0, 1.5 * min(known))


def price_values(match: dict, prices: Dict[int, dict]) -> dict:
    """Colonnes de prix d'une carte."""
    row = prices.get(match.get("product_id")) or {}
    price, asian = market_price(row), market_price(prices.get(match.get("asian_product_id")))
    if price and asian and price >= 20 and asian < price / 25:
        asian = None  # ecart invraisemblable : la fiche japonaise est une autre version
    return {
        "product_id": match.get("product_id"),
        "price_eur": price,
        "trend_eur": row.get("trend") or None,
        "price_low_eur": row.get("low") or None,
        "avg7_eur": row.get("avg7") or None,
        "avg30_eur": row.get("avg30") or None,
        "price_asia_eur": asian,
    }
