"""
Le catalogue rangé par set (« OP14 », « EB03 », « ST10 »…) : chaque set avec
son nombre de cartes et sa fourchette de prix, puis toutes ses cartes, de la
première à la dernière, avec leur cote.

Le set d'une carte se lit dans son code : « OP14-027 » est dans OP14. Les
promos (« P-001 ») forment le set « P ».
"""
import re
from collections import Counter
from typing import Dict, List, Optional

from sqlalchemy.orm import Session

from app.collectors.cardlist_fr import rang_de_parallele
from app.collectors.opecards_prices import SERIES_FR_CONNUES
from app.models import MarketCardPrice
from app.services import card_catalog

_CODE = re.compile(r"^([A-Z]+)(\d*)-(\d+)")
# L'ordre d'affichage des familles : boosters d'abord, puis extras, coffrets,
# decks de demarrage et promos.
_ORDRE_FAMILLES = ["OP", "EB", "PRB", "ST", "P"]
_VERSIONS = {0: "ordinaire", 1: "parallèle", 2: "manga"}


def set_de(card_code: Optional[str]) -> Optional[str]:
    """« OP14-027 » -> « OP14 », « P-001 » -> « P »."""
    m = _CODE.match((card_code or "").upper())
    return f"{m.group(1)}{m.group(2)}" if m else None


def _cle_de_tri(code: str):
    m = re.match(r"([A-Z]+)(\d*)", code)
    famille, numero = (m.group(1), m.group(2)) if m else (code, "")
    rang = _ORDRE_FAMILLES.index(famille) if famille in _ORDRE_FAMILLES else len(_ORDRE_FAMILLES)
    # Les plus recents d'abord dans chaque famille.
    return (rang, -(int(numero) if numero else 0))


def _sets_mis_a_jour_possibles() -> set:
    """Les sets dont la source de prix (OPECards) publie la version française."""
    return {re.sub(r"[^A-Z0-9]", "", libelle.split(" - ")[0].upper()) for libelle in SERIES_FR_CONNUES.values()}


def _nom_du_set(noms: Counter) -> Optional[str]:
    """Le nom le plus frequent, sans le code entre parentheses."""
    if not noms:
        return None
    nom = noms.most_common(1)[0][0]
    return re.sub(r"\s*\([^)]*\)\s*$", "", nom).strip(" -") or nom


def liste_des_sets(db: Session) -> List[dict]:
    groupes: Dict[str, dict] = {}
    for ligne in db.query(MarketCardPrice).all():
        code = set_de(ligne.card_code)
        if code is None:
            continue
        g = groupes.setdefault(code, {"code": code, "noms": Counter(), "cartes": 0, "chiffrees": 0,
                                      "prix": [], "francaises": 0, "apercu": None})
        g["cartes"] += 1
        if ligne.series_name:
            g["noms"][ligne.series_name] += 1
        if ligne.language == "fr":
            g["francaises"] += 1
        if ligne.price_eur:
            g["chiffrees"] += 1
            g["prix"].append(ligne.price_eur)
            if ligne.image_url and (g["apercu"] is None or ligne.price_eur > g["apercu"][0]):
                g["apercu"] = (ligne.price_eur, ligne.image_url)
    possibles = _sets_mis_a_jour_possibles()
    sets = []
    for code, g in groupes.items():
        sets.append({
            "code": code,
            "nom": _nom_du_set(g["noms"]),
            "cartes": g["cartes"],
            "chiffrees": g["chiffrees"],
            "francaises": g["francaises"],
            "prix_min": min(g["prix"]) if g["prix"] else None,
            "prix_max": max(g["prix"]) if g["prix"] else None,
            "valeur_totale": round(sum(g["prix"]), 2),
            "image_url": g["apercu"][1] if g["apercu"] else None,
            "mise_a_jour_possible": code in possibles,
        })
    return sorted(sets, key=lambda s: _cle_de_tri(s["code"]))


def _numero(card_code: Optional[str]) -> int:
    m = _CODE.match((card_code or "").upper())
    return int(m.group(3)) if m else 0


def cartes_du_set(db: Session, code: str) -> Optional[dict]:
    """Toutes les cartes d'un set, dans l'ordre des numeros puis des
    versions. None si le set n'existe pas au catalogue."""
    code = code.upper()
    lignes = [l for l in db.query(MarketCardPrice).filter(MarketCardPrice.card_code.like(f"{code}-%")).all()
              if set_de(l.card_code) == code]
    if not lignes:
        return None
    lignes.sort(key=lambda l: (_numero(l.card_code), rang_de_parallele(l.name_slug), l.language != "fr"))
    cartes = []
    for l in lignes:
        rang = rang_de_parallele(l.name_slug)
        cartes.append({**card_catalog.carte_en_dict(l), "version": _VERSIONS.get(rang, f"variante {rang}")})
    resume = next((s for s in liste_des_sets(db) if s["code"] == code), None)
    return {**(resume or {"code": code}), "liste": cartes}
