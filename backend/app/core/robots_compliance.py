"""
Vérification du robots.txt avant tout accès à une page publique sans API
officielle (Vinted).

C'est le signal le plus clair qu'un site puisse donner sur ce qu'il autorise
à un accès automatisé — bien plus fiable que « ça répond 200 donc c'est
permis ». Un chemin interdit n'est pas requêté, point final : ce n'est pas
quelque chose à contourner.

Le fichier robots.txt est mis en cache par host pendant `CACHE_TTL_SECONDS`
pour ne pas le retélécharger à chaque annonce traitée.
"""
import logging
import time
import urllib.robotparser
from typing import Dict, Optional
from urllib.parse import urlparse

import requests

logger = logging.getLogger(__name__)

CACHE_TTL_SECONDS = 6 * 3600  # 6h : robots.txt change rarement
# Un fichier illisible n'est pas une interdiction : on redemande bien plus tot,
# sinon une panne d'une seconde couperait le radar pour la demi-journee.
RETRY_AFTER_FAILURE_SECONDS = 10 * 60

DEFAULT_USER_AGENT = "onepiece-collection/1.0 (usage personnel)"


class _RobotsCacheEntry:
    def __init__(self, parser: Optional[urllib.robotparser.RobotFileParser], fetched_at: float,
                 failure: Optional[str] = None):
        self.parser = parser
        self.fetched_at = fetched_at
        self.failure = failure   # pourquoi le fichier n'a pas pu etre lu

    def is_stale(self) -> bool:
        lifetime = RETRY_AFTER_FAILURE_SECONDS if self.parser is None else CACHE_TTL_SECONDS
        return time.time() - self.fetched_at > lifetime


_cache: Dict[str, _RobotsCacheEntry] = {}


def _fetch_robots_txt(base_url: str, session: Optional[requests.Session] = None) -> tuple:
    """(contenu, None) ou (None, raison de l'echec)."""
    robots_url = base_url.rstrip("/") + "/robots.txt"
    http = session or requests
    try:
        resp = http.get(robots_url, timeout=10)
    except requests.RequestException as exc:
        logger.warning("robots.txt: échec réseau sur %s (%s) — accès bloqué par prudence", robots_url, exc)
        return None, "aucune réponse"
    if resp.status_code == 404:
        # Absence de robots.txt = pas de restriction déclarée (comportement
        # standard du protocole d'exclusion des robots).
        return "", None
    if resp.status_code != 200:
        logger.warning(
            "robots.txt: statut %s sur %s — accès bloqué par prudence en attendant de comprendre",
            resp.status_code, robots_url,
        )
        return None, f"HTTP {resp.status_code}"
    return resp.text, None


def refusal(
    url: str,
    user_agent: str = DEFAULT_USER_AGENT,
    session: Optional[requests.Session] = None,
) -> Optional[str]:
    """
    None si `url` est accessible, "forbidden" si robots.txt l'interdit, ou
    "unreadable (raison)" s'il n'a pas pu etre lu : on refuse alors par
    prudence plutot que de supposer une autorisation.
    """
    parsed = urlparse(url)
    host_key = f"{parsed.scheme}://{parsed.netloc}"

    cached = _cache.get(host_key)
    if cached is None or cached.is_stale():
        raw, failure = _fetch_robots_txt(host_key, session=session)
        parser: Optional[urllib.robotparser.RobotFileParser] = None
        if raw is not None:
            parser = urllib.robotparser.RobotFileParser()
            parser.parse(raw.splitlines())
        cached = _RobotsCacheEntry(parser=parser, fetched_at=time.time(), failure=failure)
        _cache[host_key] = cached

    if cached.parser is None:
        return f"unreadable ({cached.failure})"
    if not cached.parser.can_fetch(user_agent, url):
        logger.warning("robots.txt: accès à %s interdit pour '%s' — requête annulée", url, user_agent)
        return "forbidden"
    return None


def is_allowed(
    url: str,
    user_agent: str = DEFAULT_USER_AGENT,
    session: Optional[requests.Session] = None,
) -> bool:
    return refusal(url, user_agent=user_agent, session=session) is None


def reset_cache_for_tests():
    _cache.clear()
