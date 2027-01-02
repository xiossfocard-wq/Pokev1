"""
Rentabilite d'une extension : ce que valent les cartes d'un display (ou d'un
deck) neuf, compare a son prix.

Bandai ne publie pas ses taux de tirage. Ceux d'ici viennent de displays
ouverts et comptes par des joueurs (optcgquotas.com, foilkraken.com,
worthripping.com, tcgtrading.cards). C'est une estimation, et elle est
prudente : dans le doute, une carte compte pour moins.
"""
import random
from collections import defaultdict
from statistics import fmean, median
from typing import Dict, List, Optional, Sequence, Tuple

from sqlalchemy.orm import Session

from app.models import CatalogCard, CatalogSet

# (rarete, version, prix)
Card = Tuple[Optional[str], str, Optional[float]]

# Cartes par display de 24 boosters. « rarissime » : les mangas et les cartes
# aussi rares qu'elles, toutes ensemble.
_RATES = {
    "C": 168, "UC": 72, "R": 34, "L": 4, "SR": 7, "SEC": 2 / 3,
    "alternative": 1.3, "leader": 1 / 3, "speciale": 1 / 6, "tresor": 1 / 12, "rarissime": 1 / 40,
}
# Les PRB n'ont que 20 boosters, et leurs propres taux.
_PREMIUM_RATES = {
    "R": 20, "SR": 20, "SEC": 2, "alternative": 2, "leader": 1 / 20, "speciale": 1 / 7, "rarissime": 1 / 40,
}
# Cinq mangas et des cartes d'equipage : bien plus frequentes qu'ailleurs.
_OWN_RATES = {"op17": {"rarissime": 1 / 14}}
# Il y en a dans tous les displays : leur valeur moyenne suffit.
_STEADY = ("C", "UC", "R", "L")

# En dessous, une carte ne se revend pas vraiment.
MIN_PRICE = 1.0
# Certaines alternatives sortent aussi rarement qu'une manga sans que la liste
# officielle le dise : un prix hors de proportion avec les autres les trahit.
_ODD_RATIO, _ODD_FROM = 10, 300.0
# Une carte ne compte jamais pour plus de dix displays. Au-dela, son prix dit
# surtout qu'elle sort encore moins souvent que prevu.
_MAX_DISPLAYS = 10
# Displays ouverts pour de faux, toujours avec les memes tirages.
_OPENED = 2000

# Booster offert dans le deck, d'apres les fiches officielles. Les decks qui ont
# des versions alternatives en offrent trois au hasard.
_GIFTS = {
    f"st{number}": booster
    for numbers, booster in ((range(15, 21), "prb01"), (range(23, 29), "op11"), (range(31, 37), "op16"))
    for number in numbers
}
_GIFT_CARDS = 3
_DECK_SIZE, _SUPER_RARE_COPIES = 50, 2

# Score a partir duquel l'achat se rembourse, a la precision du calcul pres, et
# celui en dessous duquel la moitie de la mise est perdue.
PAYS_BACK, HALF = 90, 50
# Prix a partir duquel c'est cher : pres du double du prix en boutique.
EXPENSIVE, EXPENSIVE_DECK = 200.0, 30.0
# Une extension qui vient de sortir n'a pas encore tous ses prix.
MIN_COVERAGE = 0.75


def _worth(price: Optional[float]) -> float:
    return price if price and price >= MIN_PRICE else 0.0


def _kind(rarity: Optional[str], version: str) -> Optional[str]:
    if version in ("manga", "manga_rouge"):
        return "rarissime"
    if version == "wanted":
        return "speciale"
    if version == "alternative" and rarity == "L":
        return "leader"
    return version if version in ("alternative", "speciale", "tresor") else rarity


def _draws(set_id: str, cards: Sequence[Card]) -> List[Tuple[str, float, List[float]]]:
    """Pour chaque sorte de carte : combien par display, et leurs valeurs."""
    groups: Dict[Optional[str], List[float]] = defaultdict(list)
    for rarity, version, price in cards:
        groups[_kind(rarity, version)].append(_worth(price))
    for kind in ("alternative", "speciale"):
        limit = max(_ODD_FROM, _ODD_RATIO * median(groups[kind] or [0]))
        groups["rarissime"] += [value for value in groups[kind] if value > limit]
        groups[kind] = [value for value in groups[kind] if value <= limit]

    rates = {**(_PREMIUM_RATES if set_id.startswith("prb") else _RATES), **_OWN_RATES.get(set_id, {})}
    if not groups["UC"]:   # les EB n'en ont pas : des rares prennent leur place
        rates["R"] += rates.get("UC", 0)
    return [(kind, rate, groups[kind]) for kind, rate in rates.items() if groups[kind]]


def open_display(set_id: str, cards: Sequence[Card], price: float) -> dict:
    """Ce que rend un display : en moyenne, une fois sur deux, et combien de
    fois sur cent il rembourse son prix."""
    draws = _draws(set_id, cards)
    average = sum(
        rate * fmean(min(value, _MAX_DISPLAYS * price) for value in values) for _, rate, values in draws
    )
    steady = sum(rate * fmean(values) for kind, rate, values in draws if kind in _STEADY)
    luck = random.Random(set_id)
    opened = []
    for _ in range(_OPENED):
        found = steady
        for kind, rate, values in draws:
            if kind not in _STEADY:
                found += sum(luck.choices(values, k=int(rate) + (luck.random() < rate % 1)))
        opened.append(found)
    return {
        "value_eur": round(average, 2),
        "typical_eur": round(median(opened), 2),
        "repaid_percent": round(100 * sum(found >= price for found in opened) / _OPENED),
    }


def open_deck(set_id: str, cards: Sequence[Card], boosters: Dict[str, float]) -> dict:
    """Le contenu d'un deck ne change pas : seul le cadeau depend de la chance."""
    extras = [_worth(price) for _, version, price in cards if version == "alternative"]
    fixed = [(rarity, _worth(price)) for rarity, version, price in cards if version != "alternative"]
    leaders = [value for rarity, value in fixed if rarity == "L"]
    super_rares = [value for rarity, value in fixed if rarity == "SR"]
    others = [value for rarity, value in fixed if rarity not in ("L", "SR")]
    # Les autres cartes se partagent les places restantes, a parts egales.
    left = _DECK_SIZE - _SUPER_RARE_COPIES * len(super_rares)
    value = sum(leaders) + _SUPER_RARE_COPIES * sum(super_rares) + left * fmean(others or [0])

    booster = _GIFTS.get(set_id)
    gift = boosters.get(booster, 0.0) if booster else _GIFT_CARDS * fmean(extras or [0])
    return {
        "value_eur": round(value + gift, 2),
        "gift": booster or ("alternatives" if extras else None),
        "gift_eur": round(gift, 2),
    }


def verdict(score: int, expensive: bool) -> str:
    if score >= PAYS_BACK:
        return "cher_rentable" if expensive else "rentable"
    return "accessible" if score >= HALF and not expensive else "pas_rentable"


def all_sets(db: Session) -> List[dict]:
    """La rentabilite de chaque extension vendue neuve, None sans assez de prix."""
    cards: Dict[str, List[Card]] = defaultdict(list)
    for set_id, rarity, version, price, trend in db.query(
        CatalogCard.set_id, CatalogCard.rarity, CatalogCard.version, CatalogCard.price_eur, CatalogCard.trend_eur,
    ):
        # Les cartes d'une extension recente baissent vite : le plus bas des deux.
        cards[set_id].append((rarity, version, min(price, trend) if price and trend else price))
    sets = db.query(CatalogSet.id, CatalogSet.family, CatalogSet.sealed).filter(CatalogSet.family != "promo").all()
    prices = {
        (set_id, product["kind"]): product["price_eur"]
        for set_id, _, sealed in sets for product in sealed or []
        if product["price_eur"] and not product["asian"]
    }
    boosters = {set_id: price for (set_id, kind), price in prices.items() if kind == "booster"}

    rows = []
    for set_id, family, _ in sets:
        own, deck = cards[set_id], family == "deck"
        price = prices.get((set_id, "deck" if deck else "display"))
        profit = None
        if price and own and sum(card[2] is not None for card in own) >= MIN_COVERAGE * len(own):
            opened = open_deck(set_id, own, boosters) if deck else open_display(set_id, own, price)
            score = min(100, round(100 * opened["value_eur"] / price))
            profit = {
                "score": score,
                "verdict": verdict(score, price > (EXPENSIVE_DECK if deck else EXPENSIVE)),
                "price_eur": price,
                **opened,
            }
        rows.append({"id": set_id, "profit": profit})
    return rows
