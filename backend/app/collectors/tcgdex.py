"""
Client TCGdex (https://tcgdex.dev) : catalogue des cartes Pokemon en
francais, images comprises, et prix Cardmarket.

Pourquoi cette source : API ouverte, documentee, sans cle, faite pour etre
interrogee. ZebraDex, utilise jusqu'ici pour les prix, les reserve depuis
aux membres connectes (constate le 26/12/2026 : chaque carte affiche
« Connexion requise » a la place du prix).

Les prix sont la tendance Cardmarket TOUTES LANGUES confondues, pas un prix
specifique aux cartes francaises.
"""
import logging
import re
from concurrent.futures import ThreadPoolExecutor
from typing import Dict, List, Optional

import requests

from app.collectors.zebradex_prices import slugify_name

logger = logging.getLogger(__name__)

BASE_URL = "https://api.tcgdex.net/v2/fr"
TIMEOUT_SECONDS = 20
MAX_PARALLEL = 4

# Cartes virtuelles du jeu mobile "Pocket" : elles n'existent pas en papier.
DIGITAL_SERIES = {"tcgp"}


class TCGdexClient:
    def __init__(self, session: Optional[requests.Session] = None):
        self.session = session or requests.Session()
        self.session.headers.update({"Accept": "application/json", "User-Agent": "pokeradar/1.0"})

    def _get(self, path: str):
        try:
            resp = self.session.get(f"{BASE_URL}{path}", timeout=TIMEOUT_SECONDS)
            resp.raise_for_status()
            return resp.json()
        except (requests.RequestException, ValueError) as exc:
            logger.warning("TCGdex: echec sur %s (%s)", path, exc)
            return None

    def fetch_sets(self) -> List[dict]:
        payload = self._get("/sets")
        return [parse_set(s) for s in payload] if isinstance(payload, list) else []

    def fetch_set(self, set_id: str) -> Optional[dict]:
        """Une extension et toutes ses cartes (sans prix ni rarete)."""
        payload = self._get(f"/sets/{set_id}")
        if not isinstance(payload, dict) or "id" not in payload:
            return None
        return {**parse_set(payload), "cards": [parse_card_brief(c) for c in payload.get("cards") or []]}

    def fetch_cards(self, card_ids: List[str]) -> Dict[str, dict]:
        """Details et prix de plusieurs cartes. Une carte en echec est absente
        du resultat : elle sera retentee au passage suivant."""
        if not card_ids:
            return {}
        with ThreadPoolExecutor(max_workers=MAX_PARALLEL) as pool:
            payloads = pool.map(lambda card_id: self._get(f"/cards/{card_id}"), card_ids)
            return {
                card_id: parse_card_detail(payload)
                for card_id, payload in zip(card_ids, payloads)
                if isinstance(payload, dict)
            }


def card_number(local_id: str) -> Optional[int]:
    """"232" -> 232, "TG12" -> 12, "SV001" -> 1."""
    found = re.search(r"\d+", local_id or "")
    return int(found.group(0)) if found else None


def parse_set(raw: dict) -> dict:
    counts = raw.get("cardCount") or {}
    serie = raw.get("serie") or {}
    abbreviation = raw.get("abbreviation") or {}
    # Les logos sont servis sans extension, comme les images de cartes.
    logo, symbol = raw.get("logo"), raw.get("symbol")
    return {
        "id": raw["id"],
        "name": raw.get("name") or raw["id"],
        "code": abbreviation.get("official") or raw.get("tcgOnline"),
        "code_fr": abbreviation.get("localized"),
        "series_id": serie.get("id"),
        "series_name": serie.get("name"),
        "logo_url": f"{logo}.webp" if logo else None,
        "symbol_url": f"{symbol}.webp" if symbol else None,
        "release_date": raw.get("releaseDate"),
        "count_official": counts.get("official") or 0,
        "count_total": counts.get("total") or 0,
    }


def parse_card_brief(raw: dict) -> dict:
    local_id = str(raw.get("localId") or raw["id"].rsplit("-", 1)[-1])
    name = raw.get("name") or local_id
    return {
        "id": raw["id"],
        "local_id": local_id,
        "number": card_number(local_id),
        "name": name,
        "name_slug": slugify_name(name),
        "image_base": raw.get("image"),
    }


def _price(value) -> Optional[float]:
    """Cardmarket publie 0 quand il n'a pas de donnee : ce n'est pas un prix."""
    return round(float(value), 2) if isinstance(value, (int, float)) and value > 0 else None


def parse_card_detail(raw: dict) -> dict:
    market = (raw.get("pricing") or {}).get("cardmarket") or {}
    variants = raw.get("variants") or {}

    def first(*keys) -> Optional[float]:
        return next((p for p in (_price(market.get(k)) for k in keys) if p is not None), None)

    return {
        "rarity": raw.get("rarity"),
        "variants": [name for name, exists in variants.items() if exists is True],
        "price_eur": first("trend", "avg30", "avg7", "avg"),
        # Sur les cartes anciennes, ces champs decrivent une autre version que
        # la reverse, qui n'existait pas encore.
        "price_reverse_eur": (
            first("trend-holo", "avg30-holo", "avg7-holo", "avg-holo") if variants.get("reverse") else None
        ),
        "price_low_eur": first("low"),
        "avg7_eur": first("avg7"),
        "avg30_eur": first("avg30"),
    }
