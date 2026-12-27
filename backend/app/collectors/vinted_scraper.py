"""
Scraper "respectueux" pour les annonces Vinted (pas d'API officielle).

Principes suivis (voir README > "Limites légales") :
- Aucune connexion à un compte Vinted : on ne lit que des pages publiques.
- Fréquence limitée et configurable (VINTED_REQUEST_DELAY_SECONDS), avec
  jitter aléatoire pour ne pas taper à intervalle parfaitement régulier.
- User-Agent honnête de navigateur standard (nécessaire pour obtenir une
  réponse correcte), mais AUCUNE impersonation de fingerprint TLS, AUCUNE
  rotation de proxy, AUCUN contournement d'anti-bot (Datadome). Si Vinted
  bloque (403/429), le scraper recule et alerte — il n'insiste pas.
- Un cooldown prolongé s'active automatiquement après plusieurs blocages
  consécutifs, pour ne pas s'acharner sur une IP qui semble flaggée.

Stratégie technique : les pages Vinted (catalogue + fiche article) sont
rendues côté serveur avec un état JSON embarqué dans le HTML (pattern
classique des apps Nuxt/Next). On essaie d'extraire ce JSON plutôt que de
parser le texte visible, ce qui est plus robuste... mais reste dépendant
de la structure réelle de la page au moment de l'exécution.

Vérification faite pendant le développement (août 2026, via un outil de
fetch web, PAS depuis ce conteneur qui n'a pas d'accès réseau sortant) :
- L'endpoint JSON interne "/api/v2/catalog/items" est bloqué d'emblée par
  la protection anti-bot (Datadome) même pour une requête ponctuelle et
  bien formée : on ne l'utilise donc PAS.
- Les pages HTML "humaines" du catalogue (ex:
  https://www.vinted.fr/catalog/4875?search_text=one+piece — 4875 étant
  l'ID catégorie "Cartes à collectionner à l'unité") répondent normalement
  et affichent bien les annonces (prix, état, vendeur...). C'est donc cette
  famille d'URL "catalogue humain" qui est utilisée ci-dessous, combinée à
  `search_text` pour filtrer sur "one piece".
- Le contenu exact du JSON embarqué (__NEXT_DATA__ / __NUXT__) n'a en
  revanche pas pu être inspecté brut (le fetch de vérification renvoie du
  texte déjà extrait/converti, pas le HTML source), donc la fonction
  `_walk_for_items` reste volontairement générique et tolérante. Si elle
  ne trouve rien lors du premier lancement réel, le plus rapide est de
  m'envoyer un extrait du `<script>` JSON de la page pour l'ajuster.
- Les ID de catégorie/marque Vinted peuvent changer : à revérifier
  ponctuellement si le scraper cesse de remonter des résultats.
"""
import html
import json
import logging
import random
import re
import time
from dataclasses import dataclass, field
from typing import Optional

import requests

from app.core import robots_compliance

logger = logging.getLogger(__name__)

DEFAULT_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
    ),
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "fr-FR,fr;q=0.9",
}

# Motifs de scripts susceptibles de contenir l'état JSON hydraté de la page
# — gardés pour fetch_item_detail (page fiche article, structure non confirmée
# séparément), mais confirmés INUTILISABLES pour la page catalogue (voir plus
# bas _parse_catalog_html, basé sur un vrai échantillon récupéré en prod le
# 04/08/2026 via /api/admin/debug-vinted : ni __NEXT_DATA__ ni __NUXT__ ne
# sont présents sur cette page).
_JSON_BLOB_PATTERNS = [
    re.compile(r'<script[^>]+id="__NEXT_DATA__"[^>]*>(.*?)</script>', re.DOTALL),
    re.compile(r'window\.__NUXT__\s*=\s*(\{.*?\});?\s*</script>', re.DOTALL),
    re.compile(r'<script[^>]+type="application/json"[^>]*>(.*?)</script>', re.DOTALL),
]

# Chaque annonce sur la page catalogue est un <a href="/items/{id}-{slug}">
# avec un attribut title="{titre}, Marque: {marque}, État: {état}, {prix} €,
# {prix avec protection acheteur} €" — confirmé sur un vrai échantillon prod
# le 04/08/2026. La marque est facultative : un vendeur sur deux l'oublie. La photo associée est un <img> voisin partageant le même id
# dans son data-testid.
_ITEM_LINK_PATTERN = re.compile(
    r'<a\s+href="(/items/(\d+)-[^"?]*)[^"]*"[^>]*'
    r'data-testid="product-item-id-\d+--overlay-link"[^>]*title="([^"]*)"'
)
_ITEM_IMAGE_PATTERN = re.compile(
    r'<img\s+src="([^"]+)"[^>]*data-testid="product-item-id-(\d+)--image--img"'
)
_PRICE_IN_TITLE_PATTERN = re.compile(r'(\d+[.,]\d{2})\s*€')
_TITLE_END_PATTERN = re.compile(r",\s*(?:Marque\s*:|État\s*:|Taille\s*:|\d+[.,]\d{2}\s*€)")
_CONDITION_IN_TITLE_PATTERN = re.compile(r'État:\s*([^,]+)')

CONSECUTIVE_BLOCK_THRESHOLD = 3   # après ce nb de 403/429 d'affilée, on met en pause
COOLDOWN_SECONDS_AFTER_BLOCK = 30 * 60

# Catégorie Vinted FR "Cartes à collectionner à l'unité", confirmée le
# 04/08/2026. À revérifier si le scraper cesse de remonter des résultats.
# Pas de filtre par marque : beaucoup de vendeurs ne la renseignent pas, et
# c'est le texte cherché qui cible One Piece.
TRADING_CARDS_SINGLES_CATALOG_ID = 4875


@dataclass
class VintedListing:
    item_id: str
    title: str
    price: float
    currency: str
    url: str
    photo_urls: list = field(default_factory=list)
    description: str = ""
    seller_username: Optional[str] = None
    seller_review_count: Optional[int] = None
    seller_average_rating: Optional[float] = None
    raw: dict = field(default_factory=dict, repr=False)

    def to_dict(self) -> dict:
        d = {k: v for k, v in self.__dict__.items() if k != "raw"}
        return d


class VintedUnavailable(Exception):
    """Vinted n'a rien donne. Le message est ecrit pour etre affiche tel quel.

    `code` : forbidden (robots.txt), unreadable, network, refused, cooldown,
    http ou changed (la page n'a plus la forme attendue).
    """

    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code


class VintedScraper:
    def __init__(
        self,
        base_url: str = "https://www.vinted.fr",
        request_delay_seconds: float = 8.0,
        jitter_seconds: float = 3.0,
    ):
        self.base_url = base_url.rstrip("/")
        self.request_delay_seconds = request_delay_seconds
        self.jitter_seconds = jitter_seconds
        self.session = requests.Session()
        self.session.headers.update(DEFAULT_HEADERS)
        self._last_request_ts = 0.0
        self._consecutive_blocks = 0
        self._cooldown_until = 0.0

    def _check_access(self, url: str) -> None:
        """Leve VintedUnavailable si l'on ne doit pas demander cette page."""
        # Vinted vient de refuser plusieurs fois : on renonce tout de suite.
        # Attendre la fin de la pause ici bloquerait la recherche en cours, et
        # tout le cycle avec elle, pendant une demi-heure.
        left = self._cooldown_until - time.time()
        if left > 0:
            raise VintedUnavailable(
                "cooldown",
                "Vinted a refusé plusieurs demandes de suite. "
                f"Le radar attend encore {int(left // 60) + 1} min avant de réessayer.",
            )
        refusal = robots_compliance.refusal(url, session=self.session)
        if refusal == "forbidden":
            # Pas contournable depuis la config de ce scraper, par choix.
            raise VintedUnavailable("forbidden", "Vinted interdit cette page aux robots : le radar ne la lit pas.")
        if refusal in ("unreadable (HTTP 403)", "unreadable (HTTP 429)"):
            raise VintedUnavailable("refused", f"Vinted refuse les demandes du serveur ({refusal[12:-1]}).")
        if refusal:
            raise VintedUnavailable("unreadable", f"Vinted ne répond pas au serveur ({refusal[12:-1]}).")

    def _wait_for_slot(self):
        elapsed = time.time() - self._last_request_ts
        min_wait = self.request_delay_seconds + random.uniform(0, self.jitter_seconds)
        if elapsed < min_wait:
            time.sleep(min_wait - elapsed)

    def _get(self, path: str) -> requests.Response:
        url = path if path.startswith("http") else f"{self.base_url}{path}"
        self._check_access(url)
        self._wait_for_slot()

        try:
            resp = self.session.get(url, timeout=20)
        except requests.RequestException as exc:
            logger.warning("Vinted: erreur réseau sur %s (%s)", url, exc)
            raise VintedUnavailable("network", "Vinted ne répond pas au serveur.") from exc
        finally:
            self._last_request_ts = time.time()

        if resp.status_code in (403, 429):
            self._consecutive_blocks += 1
            logger.warning(
                "Vinted: statut %s sur %s (blocages consécutifs: %d)",
                resp.status_code, url, self._consecutive_blocks,
            )
            # On ne tente PAS de contourner ce refus : ni proxy, ni
            # deguisement. Au bout de quelques-uns, on se tait un moment.
            if self._consecutive_blocks >= CONSECUTIVE_BLOCK_THRESHOLD:
                self._cooldown_until = time.time() + COOLDOWN_SECONDS_AFTER_BLOCK
            raise VintedUnavailable(
                "refused", f"Vinted refuse les demandes du serveur (HTTP {resp.status_code})."
            )

        self._consecutive_blocks = 0

        if resp.status_code != 200:
            logger.warning("Vinted: statut inattendu %s sur %s", resp.status_code, url)
            raise VintedUnavailable("http", f"Vinted a répondu une erreur (HTTP {resp.status_code}).")

        return resp

    @staticmethod
    def _extract_json_blob(page: str) -> Optional[dict]:
        for pattern in _JSON_BLOB_PATTERNS:
            match = pattern.search(page)
            if not match:
                continue
            raw = match.group(1).strip()
            try:
                return json.loads(raw)
            except json.JSONDecodeError:
                continue
        return None

    @staticmethod
    def _walk_for_items(node) -> list:
        """
        Cherche récursivement une liste de dicts qui ressemble à des items
        Vinted (clés 'id', 'title', 'price' présentes) dans l'état JSON.
        Volontairement générique car la forme exacte de l'état hydraté n'a
        pas pu être confirmée hors-ligne.
        """
        found = []
        if isinstance(node, dict):
            for key, value in node.items():
                if key == "items" and isinstance(value, list):
                    if all(isinstance(v, dict) and "id" in v for v in value[:1]):
                        found.extend(value)
                found.extend(VintedScraper._walk_for_items(value))
        elif isinstance(node, list):
            for value in node:
                found.extend(VintedScraper._walk_for_items(value))
        return found

    def diagnostic_fetch(self, search_text: str = "one piece") -> dict:
        """
        Fait exactement la même requête que search_listings, mais
        retourne des infos de diagnostic au lieu d'essayer de parser des
        annonces. Utilisé via GET /api/admin/debug-vinted quand l'extraction
        échoue en prod, pour obtenir un vrai échantillon de HTML sans avoir
        besoin d'accéder aux logs bruts. Volontairement en lecture seule et
        peu coûteux (une seule requête, comme un cycle normal).

        v2 (04/08/2026) : première diagnostic en prod a révélé que la page
        ne contient NI __NEXT_DATA__ NI __NUXT__ (mon hypothèse de départ
        était fausse) — donc on cherche maintenant autour des liens
        d'annonces (/items/...) plutôt qu'un blob JSON hydraté.
        """
        path = self._search_path(search_text)
        try:
            resp = self._get(path)
        except VintedUnavailable as exc:
            return {
                "ok": False, "code": exc.code, "reason": str(exc),
                "url_tentee": f"{self.base_url}{path}",
            }

        page = resp.text

        def sample_around(needle: str, before: int = 150, after: int = 900, occurrence: int = 0):
            positions = [m.start() for m in re.finditer(re.escape(needle), page)]
            if len(positions) <= occurrence:
                return None
            idx = positions[occurrence]
            return page[max(0, idx - before): idx + after]

        items_positions = [m.start() for m in re.finditer(r'"/items/\d+', page)]

        return {
            "ok": True,
            "status_code": resp.status_code,
            "url_tentee": f"{self.base_url}{path}",
            "html_length": len(page),
            "contains___NEXT_DATA__": "__NEXT_DATA__" in page,
            "contains___NUXT__": "__NUXT__" in page,
            "script_tag_count": page.count("<script"),
            "application_json_script_count": page.count('type="application/json"'),
            "items_link_count": len(items_positions),
            "sample_around_first_items_link": sample_around('"/items/', occurrence=0),
            "sample_around_second_items_link": sample_around('"/items/', occurrence=1),
            "sample_around_first_euro_sign": sample_around("€", before=400, after=400),
        }

    @classmethod
    def _parse_catalog_html(cls, page: str) -> list:
        """
        Extrait les annonces directement depuis le HTML de la page
        catalogue (voir constantes _ITEM_LINK_PATTERN / _ITEM_IMAGE_PATTERN
        ci-dessus pour le format réel, confirmé en prod le 04/08/2026).
        Ne dépend d'aucun blob JSON. Dédoublonne par item_id (chaque annonce
        apparaît une fois comme lien cliquable, potentiellement croisée
        avec d'autres occurrences du même id ailleurs sur la page).
        """
        images_by_id = {}
        for match in _ITEM_IMAGE_PATTERN.finditer(page):
            src, item_id = match.groups()
            images_by_id.setdefault(item_id, src)

        listings = []
        seen_ids = set()
        for match in _ITEM_LINK_PATTERN.finditer(page):
            href, item_id, title_attr = match.groups()
            if item_id in seen_ids:
                continue
            seen_ids.add(item_id)

            parsed = cls._parse_title_attr(title_attr)
            if parsed is None:
                continue

            listings.append(VintedListing(
                item_id=item_id,
                title=parsed["title"],
                price=parsed["price"],
                currency="EUR",
                url=f"https://www.vinted.fr{href}",
                photo_urls=[images_by_id[item_id]] if item_id in images_by_id else [],
                description="",  # pas dispo sur la page catalogue, voir fetch_item_detail
                raw={
                    "condition": parsed.get("condition"),
                    "price_incl_protection_acheteur": parsed.get("price_incl"),
                    "title_attr": title_attr,
                },
            ))
        return listings

    @staticmethod
    def _parse_title_attr(title_attr: str) -> Optional[dict]:
        """
        title_attr ressemble à :
        "Luffy OP09-119 SEC - Excellent, Marque: Bandai, État: Très bon état, 2.99 €, 3.84 €"
        Le titre peut être générique ("One Piece" tout seul) si le vendeur n'a
        pas mis de titre descriptif — on garde quand même l'annonce, la
        lecture des photos servira de filet de rattrapage.
        """
        title_attr = html.unescape(title_attr)
        end = _TITLE_END_PATTERN.search(title_attr)
        if end is None:
            return None
        title = title_attr[:end.start()].strip()
        if not title:
            return None

        prices = _PRICE_IN_TITLE_PATTERN.findall(title_attr)
        if not prices:
            return None
        try:
            price = float(prices[0].replace(",", "."))
        except ValueError:
            return None

        price_incl = None
        if len(prices) > 1:
            try:
                price_incl = float(prices[1].replace(",", "."))
            except ValueError:
                pass

        condition_match = _CONDITION_IN_TITLE_PATTERN.search(title_attr)
        return {
            "title": title,
            "condition": condition_match.group(1).strip() if condition_match else None,
            "price": price,
            "price_incl": price_incl,
        }

    def _search_path(self, search_text: str, sort_order: str = "newest_first") -> str:
        return (
            f"/catalog/{TRADING_CARDS_SINGLES_CATALOG_ID}"
            f"?search_text={requests.utils.quote(search_text)}"
            f"&order={sort_order}"
        )

    def search_listings(
        self, search_text: str = "one piece", per_page: int = 48, sort_order: str = "newest_first"
    ) -> list:
        """
        Récupère les annonces du catalogue de recherche Vinted pour les
        cartes One Piece, via parsing HTML direct (_parse_catalog_html).
        Liste vide : Vinted a bien répondu, mais n'a rien pour cette
        recherche. S'il n'a pas répondu, lève VintedUnavailable : confondre
        les deux ferait croire qu'aucune carte n'est en vente.

        `sort_order` : "newest_first" (défaut) ne remonte que les annonces
        les plus récentes — utile pour la fraîcheur, mais rate les bonnes
        affaires plus anciennes toujours en vente. Voir run_vinted_check
        (pipeline.py) qui appelle cette méthode 2x avec des tris différents
        pour élargir la couverture, suite à un retour utilisateur.
        """
        resp = self._get(self._search_path(search_text, sort_order))
        listings = self._parse_catalog_html(resp.text)[:per_page]
        if not listings and '"/items/' in resp.text:
            logger.warning("Vinted: annonces présentes mais illisibles. Voir /api/admin/debug-vinted.")
            raise VintedUnavailable("changed", "La page de Vinted a changé : le radar ne sait plus lire ses annonces.")
        return listings

    @staticmethod
    def _parse_raw_item(raw: dict) -> VintedListing:
        price_field = raw.get("price", {})
        price_value = (
            price_field.get("amount") if isinstance(price_field, dict) else price_field
        )
        photo = raw.get("photo") or {}
        user = raw.get("user") or {}

        return VintedListing(
            item_id=str(raw.get("id")),
            title=raw.get("title", ""),
            price=float(price_value or 0),
            currency=(price_field.get("currency_code") if isinstance(price_field, dict) else "EUR") or "EUR",
            url=raw.get("url", ""),
            photo_urls=[photo.get("url")] if photo.get("url") else [],
            seller_username=user.get("login"),
            seller_review_count=user.get("feedback_count"),
            seller_average_rating=user.get("feedback_reputation"),
            raw=raw,
        )

    def is_listing_online(self, item_url: str) -> Optional[bool]:
        """
        True si l'annonce existe encore, False si Vinted repond 404, None si
        on ne peut pas conclure (blocage, erreur reseau, statut inattendu).

        Le None est important : en cas de doute on ne masque RIEN. Il vaut
        mieux laisser un lien mort de temps en temps que faire disparaitre
        une bonne affaire bien vivante parce que Vinted nous a bloques.

        Passe par les memes garde-fous que le reste du scraper : robots.txt
        verifie, delai entre requetes respecte.
        """
        try:
            self._check_access(item_url)
        except VintedUnavailable as exc:
            logger.info("Vinted: verification impossible pour %s (%s)", item_url, exc)
            return None

        self._wait_for_slot()
        try:
            resp = self.session.get(item_url, timeout=20, allow_redirects=True)
        except requests.RequestException as exc:
            logger.info("Vinted: verification impossible pour %s (%s)", item_url, exc)
            self._last_request_ts = time.time()
            return None
        self._last_request_ts = time.time()

        if resp.status_code == 404:
            return False
        if resp.status_code == 200:
            return True
        return None

    def fetch_item_detail(self, item_url: str) -> Optional[VintedListing]:
        """
        Récupère la fiche détaillée d'une annonce (description complète,
        toutes les photos) pour l'analyse qualité. Appelé seulement pour
        les annonces déjà jugées intéressantes après le scan de catalogue,
        pas pour chaque item du catalogue, afin de limiter le volume de
        requêtes.
        """
        resp = self._get(item_url)
        blob = self._extract_json_blob(resp.text)
        if blob is None:
            logger.warning("Vinted: état JSON introuvable sur la fiche %s", item_url)
            return None
        items = self._walk_for_items(blob)
        if not items:
            return None
        return self._parse_raw_item(items[0])
