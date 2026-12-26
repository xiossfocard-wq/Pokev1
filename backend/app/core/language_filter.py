"""
Détection best-effort « cette annonce est-elle probablement une carte NON
française ? » à partir d'un texte libre (titre d'annonce, description...).

Principe (inchangé) : on suppose une annonce française SAUF indice
contraire. Sur Vinted.fr, la majorité des vendeurs ne précisent pas la
langue quand la carte est française — c'est l'implicite. Exiger un mot
« français » explicite exclurait donc à tort la majorité des annonces
réellement françaises.

Les vendeurs étrangers ne déclarent pas leur langue : ils écrivent simplement
dans la leur (« Einzelkarte », « Carta », « kaart »). D'où plusieurs familles
de signaux, combinées plutôt qu'un veto au premier mot croisé : un veto sur
un mot ambigu comme « card » rejetterait des annonces françaises tout à fait
valables, d'autant que le jeu s'appelle « One Piece Card Game » en France.

Les noms de personnages ne servent pas d'indice : Luffy, Nami ou Shanks
s'écrivent pareil dans toutes les langues.

Aucune clé API n'est nécessaire : tout est lexical et tourne en local.
"""
import re
import unicodedata
from dataclasses import dataclass, field
from typing import List, Optional


def _strip_accents(text: str) -> str:
    return unicodedata.normalize("NFKD", text or "").encode("ascii", "ignore").decode()


# ---------------------------------------------------------------------------
# 1. Déclarations explicites de langue (signal le plus sûr)
# ---------------------------------------------------------------------------

_EXPLICIT_LANGUAGE = {
    "en": ["anglaise", "anglais", "english", "version us", "version anglaise",
           "import us", "import usa", "us version", "eng version",
           "english version"],
    "ja": ["japonaise", "japonais", "japan", "jap", "jp version",
           "ver. jap", "ver jap"],
    "de": ["allemande", "allemand", "german", "deutsch"],
    "it": ["italienne", "italien", "italian", "italiana", "italiano"],
    "es": ["espagnole", "espagnol", "spanish", "espanol"],
    "ko": ["coreenne", "coreen", "korean"],
    "zh": ["chinoise", "chinois", "chinese"],
    "nl": ["neerlandaise", "dutch", "nederlands", "nederlandse"],
    "pt": ["portugaise", "portugais", "portuguese"],
}

# ---------------------------------------------------------------------------
# 2. Mots qui n'existent QUE dans une langue étrangère
# ---------------------------------------------------------------------------
# Critère d'entrée dans cette liste : le mot ne doit jamais apparaître
# naturellement dans une annonce française. « carta » (it/es) oui,
# « carte » (fr) non. « karte » (de) oui, « kaart » (nl) oui.

_STRONG_FOREIGN_MARKERS = {
    "de": ["karte", "karten", "einzelkarte", "einzelkarten", "sammelkarte",
           "sammelkarten", "sammlung", "zustand", "neuwertig", "geprueft",
           "seltene", "unbespielt", "originalverpackt", "kaufen",
           "versand", "sehr gut"],
    "it": ["carta", "carte da collezione", "collezione", "promozionale",
           "spedizione", "condizioni", "gradazione", "cercasi", "raro", "nuova",
           # Articles contractes : souvent le SEUL indice, les noms de
           # personnages s'ecrivant pareil dans les deux langues.
           "del", "della", "dello", "dei", "delle",
           "ottime", "ottimo", "nuovo", "nuove"],
    "nl": ["kaart", "kaarten", "verzamelkaart", "graad", "zeldzaam",
           "nieuwstaat"],
    "es": ["brillante", "envio", "coleccion", "raras", "nueva"],
    "pt": ["colecao", "raro brilhante"],
}

# Mots anglais que des vendeurs FRANÇAIS emploient couramment (« near
# mint », « holo », « full art »...). Un seul ne prouve rien ; on n'agit
# qu'à partir de deux, et seulement en l'absence de marqueur français.
_WEAK_ENGLISH_MARKERS = [
    "near mint", "mint condition", "trick or trade", "booster box",
    "sealed", "shipping", "brand new", "condition", "graded", "card lot",
    "single card", "very rare", "pack fresh", "please", "worldwide",
    "trading card", "foil", "original", "english text",
]

def _compile_words(words) -> re.Pattern:
    """Motif qui n'accepte que des mots entiers, accents déjà retirés."""
    escaped = [re.escape(_strip_accents(w).lower()) for w in words]
    return re.compile(r"(?<![a-z0-9])(?:" + "|".join(escaped) + r")(?![a-z0-9])")


def _compile_prefixes(words) -> re.Pattern:
    """
    Comme `_compile_words`, mais SANS frontière à droite : la terminaison
    du mot est libre.

    Indispensable pour les déclarations de langue, dont la racine se
    décline : « japan » doit attraper « japanese » et « japanisch »,
    « italian » doit attraper « italiano ». Sans ça, « Luffy OP05-119
    japanese » passerait sans être inquiété.
    """
    escaped = [re.escape(_strip_accents(w).lower()) for w in words]
    return re.compile(r"(?<![a-z0-9])(?:" + "|".join(escaped) + r")")


_EXPLICIT_PATTERNS = {
    lang: _compile_prefixes(words) for lang, words in _EXPLICIT_LANGUAGE.items()
}
_STRONG_PATTERNS = {
    lang: _compile_words(words) for lang, words in _STRONG_FOREIGN_MARKERS.items()
}
_WEAK_ENGLISH_PATTERN = _compile_words(_WEAK_ENGLISH_MARKERS)

# Mots qui affirment le caractère français de la carte. Leur présence
# désarme les signaux étrangers indirects.
_FRENCH_ASSERTIONS = _compile_words([
    "francaise", "francais", "vf", "fr", "version francaise", "edition francaise",
    "en francais",
])

# Sigles de langue que les vendeurs collent dans le titre : « Luffy OP05-119
# JAP », « Zoro OP01-025 JPN ».
#
# N'y figurent QUE des sigles qui ne sont pas aussi des mots francais. « DE »,
# « IT », « US » en sont volontairement absents : « lot DE 10 cartes »
# declencherait le filtre a tort. « EN » a sa propre regle, ci-dessous.
_LANGUAGE_CODES = {
    "jp": "ja", "jpn": "ja", "jap": "ja",
    "kr": "ko", "kor": "ko",
    "eng": "en",
    "ita": "it",
    "esp": "es",
    "ger": "de", "deu": "de",
    "chn": "zh",
    "ned": "nl",
}

_SHORT_TOKEN_PATTERN = re.compile(
    r"(?<![a-z0-9])(" + "|".join(sorted(_LANGUAGE_CODES, key=len, reverse=True)) + r")(?![a-z0-9])"
)

# « EN » n'est un sigle qu'en majuscules et en fin de titre, ou entre
# parentheses : « OP05-119 EN » oui, « carte EN très bon état » non.
_ENGLISH_CODE_PATTERN = re.compile(r"[(\[]EN[)\]]|\bEN\W*$")

_NON_LATIN_SCRIPT_PATTERN = re.compile(
    "["
    "぀-ヿ"
    "一-鿿"
    "가-힣"
    "]"
)


@dataclass
class LanguageVerdict:
    """Verdict détaillé, pour pouvoir expliquer une exclusion (voir
    l'endpoint /api/admin/test-language) plutôt que de faire disparaître
    une annonce sans dire pourquoi."""
    is_french: bool
    language: Optional[str] = None      # "de", "it", "en", "nl"... ou None
    confidence: str = "low"             # "high" | "medium" | "low"
    reasons: List[str] = field(default_factory=list)

    def to_dict(self) -> dict:
        return {
            "is_french": self.is_french,
            "language": self.language,
            "confidence": self.confidence,
            "reasons": self.reasons,
        }


def detect_language(*texts) -> LanguageVerdict:
    combined_raw = " ".join(t for t in texts if t)
    if not combined_raw.strip():
        return LanguageVerdict(is_french=True, confidence="low",
                               reasons=["texte vide"])

    if _NON_LATIN_SCRIPT_PATTERN.search(combined_raw):
        return LanguageVerdict(False, "ja/ko/zh", "high",
                               ["alphabet non latin dans le titre"])

    text = _strip_accents(combined_raw).lower()
    french_asserted = bool(_FRENCH_ASSERTIONS.search(text))

    for lang, pattern in _EXPLICIT_PATTERNS.items():
        found = pattern.search(text)
        if found:
            return LanguageVerdict(False, lang, "high",
                                   [f"langue annoncee explicitement : « {found.group(0)} »"])

    sigle = _SHORT_TOKEN_PATTERN.search(text)
    if sigle:
        code = sigle.group(1)
        return LanguageVerdict(False, _LANGUAGE_CODES[code], "high",
                               [f"sigle de langue « {code.upper()} » dans le titre"])

    if not french_asserted and any(_ENGLISH_CODE_PATTERN.search(t) for t in texts if t):
        return LanguageVerdict(False, "en", "high", ["sigle de langue « EN » dans le titre"])

    for lang, pattern in _STRONG_PATTERNS.items():
        found = pattern.findall(text)
        if found:
            mots = ", ".join(f"« {m} »" for m in sorted(set(found))[:3])
            if french_asserted:
                return LanguageVerdict(
                    True, None, "low",
                    [f"mots {lang} ({mots}) mais l'annonce comporte aussi "
                     f"un indice francais net"],
                )
            return LanguageVerdict(False, lang, "high",
                                   [f"mot(s) exclusivement {lang} : {mots}"])

    weak = set(_WEAK_ENGLISH_PATTERN.findall(text))
    if len(weak) >= 2 and not french_asserted:
        mots = ", ".join(f"« {m} »" for m in sorted(weak)[:3])
        return LanguageVerdict(False, "en", "medium",
                               [f"plusieurs expressions anglaises : {mots}"])

    return LanguageVerdict(True, None, "low" if not french_asserted else "high",
                           ["aucun indice de langue etrangere"])


def looks_non_french(*texts) -> bool:
    """
    True si un des textes fournis (titre, description...) contient un
    indice clair de langue non française. Ignore les valeurs None/vides.
    Ne garantit PAS l'inverse : une annonce sans aucun indice est traitée
    comme probablement française.
    """
    verdict = detect_language(*texts)
    return not verdict.is_french and verdict.confidence in ("high", "medium")
