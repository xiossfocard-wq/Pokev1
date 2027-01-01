"""
Prix Cardmarket, lus dans les fichiers que Cardmarket publie chaque jour en
libre acces : la liste des produits et le guide des prix.

Ces fichiers donnent le code imprime sur la carte (« OP09-119 ») mais ni
l'extension ni la version en clair. On les retrouve ainsi :
- l'extension : celle dont les codes recouvrent le mieux les notres ;
- l'edition : le nom des boosters scelles distingue l'asiatique
  (« Non-English », « Asia Region Legal ») de l'occidentale, commune au
  francais et a l'anglais. Les prix n'ont rien a voir ;
- la version : Cardmarket cree en general les fiches dans l'ordre officiel
  (normale, alternative, manga...). Une quarantaine de codes y echappent, que
  les prix trahissent : une version courante n'est jamais plus chere qu'une
  version rare. L'edition asiatique, cotee a part, confirme chaque correction.
L'extension trouvee donne aussi ses produits scelles : booster, display, deck.
"""
import logging
import re
from collections import Counter, defaultdict
from itertools import combinations, permutations
from statistics import median
from typing import Dict, List, Optional, Sequence, Tuple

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

_ASIAN = re.compile(r" \((?:non-english|asia region|japanese)[^)]*\)", re.IGNORECASE)
# En dessous, l'extension la plus proche n'est pas la bonne : mieux vaut pas
# de prix qu'un prix d'une autre carte.
MIN_COVERAGE = 0.5

# De la version la plus courante a la plus rare.
_TIER = {
    "normale": 0, "reedition": 0, "alternative": 1, "speciale": 2, "tresor": 2, "wanted": 2,
    "manga": 3, "manga_rouge": 4,
}
# Ecart de prix en dessous duquel l'ordre officiel garde le dernier mot.
_GAP = 1.3

# Une fiche supplementaire (tirage propre a l'edition anglaise) brouille ces
# quatre codes ; les correspondances sont deduites des rapports de prix de
# l'edition japonaise.
_FIXED = {
    "OP13-119_p1": 857343, "OP13-119_p2": 857346, "OP13-119_p3": 857347, "OP13-119_p4": 857344,
    "en-OP01-070_p1": 690897, "en-OP02-004_p1": 700475, "en-OP03-047_p1": 719379,
}


# Produits scelles suivis, d'apres leur nom sans la mention d'edition. Les
# « packs » sont autre chose : bonus d'un deck, tournoi, avant-premiere.
_SEALED = {
    "booster": re.compile(r"(?<!Sleeved )(?<!Promotion )Booster$"),
    "blister": re.compile(r"Sleeved Booster$"),
    "display": re.compile(r"Booster Box$"),
    "carton": re.compile(r"(?:Booster Box Case|\(\d+x Booster Box\))$"),
    "deck": re.compile(r"^(?:Starter|Ultra|Ultimate) Deck"),
}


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


# Une offre la moins chere a ce point au-dessus de la cote : celle-ci vient
# d'une vieille vente isolee, plus personne ne vend a ce prix.
_OUTDATED = 5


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


def _closest(set_id: str, codes: Dict[str, List[dict]], candidates: Dict[int, dict]) -> Optional[int]:
    """
    Extension Cardmarket d'une extension officielle. Les codes qui lui sont
    propres passent d'abord : un deck fait surtout de reeditions ressemble
    plus au booster d'origine qu'a lui-meme.
    """
    prefixes = tuple(f"{part.upper()}-" for part in set_id.split("-"))

    def coverage(products: dict, own: bool) -> float:
        wanted = {c: len(cards) for c, cards in codes.items() if not own or c.startswith(prefixes)}
        shared = sum(min(n, len(products[c])) for c, n in wanted.items() if c in products)
        return shared / sum(wanted.values()) if wanted else 0.0

    best, best_score = None, (0.0, 0.0, 0)
    for expansion, products in candidates.items():
        score = (coverage(products, True), coverage(products, False), -sum(map(len, products.values())))
        if max(score[:2]) >= MIN_COVERAGE and score > best_score:
            best, best_score = expansion, score
    return best


def _misplaced(cards: List[dict], prices: Sequence[Optional[float]]) -> int:
    """Nombre de couples ou la version la plus courante serait la plus chere."""
    count = 0
    known = [(card, price) for card, price in zip(cards, prices) if price]
    for (card, price), (other, other_price) in combinations(known, 2):
        tier, other_tier = _TIER[card["version"]], _TIER[other["version"]]
        # Une reedition simple vient avant la meme en version brillante.
        if tier < other_tier or tier == other_tier == 0:
            count += price > _GAP * other_price
        elif tier > other_tier:
            count += other_price > _GAP * price
    return count


def _pair(cards: List[dict], products: List[int], price) -> Dict[str, int]:
    """Associe les versions d'un meme code aux fiches Cardmarket."""
    cards = sorted(cards, key=lambda c: c["rank"])
    if not products:
        return {}
    prices = {p: price(p) for p in products}
    if len(cards) != len(products):
        # Cardmarket separe des tirages que le catalogue officiel confond : les
        # premiers decks existent aussi en avant-premiere estampillee, parfois
        # cent fois plus chere. Seule la carte courante est sure, et c'est la
        # moins chere.
        sure = cards[0]["version"] == "normale" or len(cards) == 1
        cheapest = min((p for p in products if prices[p]), key=prices.get, default=products[0])
        paired = {cards[0]["id"]: cheapest} if sure else {}
    else:
        # L'ordre qui contredit le moins les prix et, a egalite, celui qui
        # s'ecarte le moins de l'ordre officiel.
        order = min(permutations(products), key=lambda some: (
            _misplaced(cards, [prices[p] for p in some]),
            sum(a > b for a, b in combinations(some, 2)),
        ))
        paired = {c["id"]: p for c, p in zip(cards, order)}
    paired.update({c["id"]: _FIXED[c["id"]] for c in cards if _FIXED.get(c["id"]) in products})
    return paired


def _sealed_kind(name: str) -> Optional[str]:
    name = _ASIAN.sub("", name)
    if " Pack" in name:
        return None
    return next((kind for kind, pattern in _SEALED.items() if pattern.search(name)), None)


def _sealed_products(files: dict, homes: Dict[int, Tuple[str, bool]]) -> Dict[str, List[dict]]:
    """{extension: produits scelles}. `homes` : {extension Cardmarket: (la notre, asiatique)}."""
    out = defaultdict(dict)
    for product in sorted(files["sealed"], key=lambda p: p["idProduct"]):
        kind = _sealed_kind(product["name"])
        if kind and product["idExpansion"] in homes:
            set_id, asian = homes[product["idExpansion"]]
            row = files["prices"].get(product["idProduct"]) or {}
            # Un seul par sorte : la premiere fiche creee est la bonne, les
            # suivantes sont des variantes promotionnelles.
            out[set_id].setdefault((kind, asian), {
                "product_id": product["idProduct"], "kind": kind, "asian": asian,
                "price_eur": market_price(row), "price_low_eur": row.get("low") or None,
            })
    return {set_id: list(found.values()) for set_id, found in out.items()}


def match_products(cards: List[dict], files: dict) -> Tuple[Dict[str, dict], Dict[str, List[dict]]]:
    """
    Les fiches des cartes, {carte: {"product_id", "asian_product_id"}}, et les
    produits scelles de chaque extension. `cards` : dictionnaires avec id,
    set_id, code, rank et version.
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
    homes: Dict[int, Tuple[str, bool]] = {}
    for set_id, codes in regular.items():
        for key, pool in (("product_id", western_pool), ("asian_product_id", asian_pool)):
            expansion = _closest(set_id, codes, pool)
            if expansion is None:
                continue
            homes[expansion] = (set_id, pool is asian_pool)
            for code, versions in codes.items():
                for card_id, product in _pair(versions, pool[expansion].get(code, []), price).items():
                    out[card_id][key] = product

    # Les promos sont eparpillees dans des dizaines d'extensions Cardmarket.
    # On ne retient que les codes sans ambiguite.
    leftovers = defaultdict(list)
    for expansion, codes in western_pool.items():
        if expansion not in homes:
            for code, products in codes.items():
                leftovers[code] += products
    for set_id, codes in by_set.items():
        if set_id in regular:
            continue
        for code, versions in codes.items():
            products = sorted(leftovers.get(code, []))
            if len(products) == len(versions):
                # Ici le prix ne dit rien : une promo courante peut valoir
                # plus que sa variante. On garde l'ordre de creation.
                for card, product in zip(sorted(versions, key=lambda c: c["rank"]), products):
                    out[card["id"]]["product_id"] = product
            elif len(versions) == 1 and _same_price([price(p) for p in products]):
                out[versions[0]["id"]]["product_id"] = products[len(products) // 2]

    # Cardmarket ne cree pas de fiche pour les cartes communes rejouees telles
    # quelles dans un deck : elles valent la carte d'origine.
    normal = {c["code"]: c["id"] for c in cards if c["version"] == "normale"}
    for card in cards:
        original = out.get(normal.get(card["code"]), {}).get("product_id")
        if card["set_id"].startswith("st") and card["version"] == "reedition" and original:
            out[card["id"]].setdefault("product_id", original)
    return dict(out), _sealed_products(files, homes)


def _same_price(values: List[Optional[float]]) -> bool:
    known = [v for v in values if v]
    return bool(known) and max(known) <= max(1.0, 1.5 * min(known))


def price_values(match: dict, prices: Dict[int, dict]) -> dict:
    """Colonnes de prix d'une carte."""
    row = prices.get(match.get("product_id")) or {}
    price, asian = market_price(row), market_price(prices.get(match.get("asian_product_id")))
    if price and asian and price >= 20 and asian < price / 25:
        asian = None  # ecart invraisemblable : la fiche japonaise est une autre version
    if price and (row.get("low") or 0) > _OUTDATED * price:
        price = None  # mieux vaut pas de prix qu'un prix introuvable
    return {
        "product_id": match.get("product_id"),
        "price_eur": price,
        "trend_eur": row.get("trend") or None,
        "price_low_eur": row.get("low") or None,
        "avg7_eur": row.get("avg7") or None,
        "avg30_eur": row.get("avg30") or None,
        "price_asia_eur": asian,
    }
