"""
Lecture d'un texte libre (titre d'annonce, ligne de fichier, recherche) :
code de carte, version annoncee, contrefacon probable.

Sans dependance a la base ni au reseau : c'est la logique la plus delicate,
elle doit rester testable seule. Le nom seul n'identifie jamais une carte :
il existe plus de deux cents « Monkey D. Luffy », de quelques centimes a
plusieurs milliers d'euros. Pas de code, pas de prix.
"""
import re
from typing import List, Optional, Set

from app.collectors.onepiece_cards import slugify

# « OP05-119 », « op5 119 », « OP05119 », « ST01-012 »...
_CODE = re.compile(r"(?<![A-Z0-9])(OP|ST|EB|PRB)[\s_-]?(\d{1,2})[\s_-]*(\d{3})(?!\d)")
_PROMO = re.compile(r"(?<![A-Z0-9])P-?(\d{3})(?!\d)")
_SET = re.compile(r"(?<![A-Z0-9])(OP|ST|EB|PRB)[\s_-]?(\d{1,2})(?!\d)")

# L'ordre compte : le premier motif trouve l'emporte (« manga rouge » avant
# « manga »).
_VERSIONS = (
    ("manga_rouge", re.compile(r"\b(red (super )?(manga|parallel|alternat\w*)|manga rouge|super parallel)\b")),
    ("manga", re.compile(r"\b(manga|comic)\b")),
    ("wanted", re.compile(r"\bwanted\b")),
    ("tresor", re.compile(r"\b(treasure( rare)?|tr)\b")),
    ("speciale", re.compile(r"\b(sp|special card|carte speciale|special rare)\b")),
    ("reedition", re.compile(r"\b(reedition|reimpression|reprint|the best|prb ?\d+)\b")),
    ("alternative", re.compile(r"\b(alt|alter|alternat\w*|parallel\w*|aa|full art|alt art)\b")),
)

_FAKE = re.compile(
    r"\b(proxy|proxys|proxies|fan ?made|fan ?art|orica|replica|replique|custom|imitation|"
    r"non officiel\w*|unofficial|contrefacon|reproduction)\b"
)
_GAME = re.compile(r"\bone ?piece\b")
_OTHER_GAMES = re.compile(
    r"\b(pokemon|yu ?gi ?oh|dragon ball|dbz|naruto|magic|lorcana|digimon|panini|carddass|epic journey)\b"
)
_LOT = re.compile(r"\b(lots?|bundle|x ?\d+ cartes|\d+ cartes)\b")


def plain(text: str) -> str:
    """Texte sans accents ni ponctuation, en minuscules, mots separes d'un espace."""
    return slugify(text).replace("-", " ")


def find_codes(text: str) -> List[str]:
    """Codes de carte presents dans le texte, normalises et sans doublon."""
    upper = (text or "").upper()
    found = [(m.start(), f"{m[1]}{int(m[2]):02d}-{m[3]}") for m in _CODE.finditer(upper)]
    found += [(m.start(), f"P-{m[1]}") for m in _PROMO.finditer(upper)]
    return list(dict.fromkeys(code for _, code in sorted(found)))


def find_set_code(text: str) -> Optional[str]:
    """« Extension OP-05 » -> « OP05 »."""
    found = _SET.search((text or "").upper())
    return f"{found[1]}{int(found[2]):02d}" if found else None


def find_version(text: str) -> Optional[str]:
    words = plain(text)
    return next((version for version, pattern in _VERSIONS if pattern.search(words)), None)


def looks_fake(text: str) -> bool:
    return bool(_FAKE.search(plain(text)))


def looks_like_lot(text: str) -> bool:
    return bool(_LOT.search(plain(text))) or len(find_codes(text)) > 1


def is_one_piece(text: str) -> bool:
    """Faux seulement quand le texte parle clairement d'un autre jeu."""
    words = plain(text)
    return bool(_GAME.search(words) or find_codes(text)) or not _OTHER_GAMES.search(words)


def accepted_versions(version: Optional[str]) -> Set[str]:
    """Versions du catalogue compatibles avec celle annoncee dans un titre."""
    return {
        None: {"normale"},
        "manga": {"manga", "manga_rouge"},
        "speciale": {"speciale", "wanted", "tresor"},
        "wanted": {"wanted", "speciale"},
    }.get(version, {version})
