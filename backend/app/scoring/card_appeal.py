"""
Attrait d'une carte pour un collectionneur, lu dans le titre : version
recherchee (manga, SP, alternative...), rarete, personnage populaire.

Independant de l'etat et du prix. C'est un petit bonus ajoute au score final
(voir pipeline.py), jamais une condition : un titre imprecis n'empeche pas
l'annonce de remonter.
"""
import re

from app.matching.onepiece import find_version, plain
from app.services.catalog import RARITY_LABELS, VERSION_LABELS

_VERSION_BONUS = {
    "manga_rouge": 30, "manga": 30, "wanted": 22, "speciale": 22, "tresor": 22, "alternative": 16,
}
# Du plus recherche au moins recherche : le premier trouve l'emporte.
_RARITY_BONUS = (
    ("SEC", re.compile(r"\b(sec|secrete?|secret rare)\b"), 12),
    ("SR", re.compile(r"\b(sr|super rare)\b"), 4),
    ("L", re.compile(r"\bleader\b"), 2),
)
# Personnages dont les cartes se revendent le plus facilement. Liste courte,
# a ajuster selon tes ventes.
_POPULAR = re.compile(
    r"\b(luffy|zoro|nami|robin|sanji|chopper|ace|sabo|shanks|law|yamato|hancock|roger|"
    r"barbe blanche|mihawk|uta|perona)\b"
)
_POPULAR_BONUS = 6
MAX_BONUS = 30   # pour ne pas ecraser la marge et la qualite


def detect_card_appeal(title: str, description: str = "") -> dict:
    """{"appeal_bonus": 0 a 30, "rarity_tier": libelle ou None}."""
    words = plain(title)
    version = find_version(title)
    if version in _VERSION_BONUS:
        label, bonus = VERSION_LABELS[version], _VERSION_BONUS[version]
    else:
        label, bonus = next(
            ((RARITY_LABELS[code], points) for code, pattern, points in _RARITY_BONUS
             if pattern.search(words)),
            (None, 0),
        )
    if _POPULAR.search(words):
        bonus += _POPULAR_BONUS
    return {"appeal_bonus": min(bonus, MAX_BONUS), "rarity_tier": label}
