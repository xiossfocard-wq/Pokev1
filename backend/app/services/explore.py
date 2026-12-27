"""
Personnages et equipages : le catalogue tel qu'on le collectionne.

Une extension melange deux cents personnages ; un collectionneur, lui, cherche
« tous mes Zoro » ou « l'equipage de Barbe Blanche ». Le personnage vient du
nom de la carte (collectors/onepiece_cards.py), l'equipage des types imprimes
dessus. Les cartes absentes du catalogue francais gardent leurs types anglais :
la table ci-dessous reunit les deux.
"""
import json
from typing import Dict, List, Optional

from sqlalchemy import String, or_
from sqlalchemy.orm import Session, joinedload

from app.collectors.onepiece_cards import slugify
from app.models import CatalogCard
from app.services.catalog import is_rare
from app.services.collection import owned_by_card

# (nom affiche, autres types imprimes sur les cartes du meme groupe)
_CREWS = (
    ("Équipage de Chapeau de paille", ("Straw Hat Crew",)),
    ("Marine", ("Navy",)),
    ("Supernovae", ("Supernovas",)),
    ("Quatre Empereurs", ("The Four Emperors",)),
    ("Sept grands corsaires", ("The Seven Warlords of the Sea",)),
    ("Équipage de Barbe Blanche", ("Whitebeard Pirates", "Ex-Équipage de Barbe Blanche", "Former Whitebeard Pirates")),
    ("Équipage du Roux", ("Red-Haired Pirates",)),
    ("Équipage de Barbe Noire", ("Blackbeard Pirates",)),
    ("Équipage de Big Mom", ("Big Mom Pirates", "Ex-Équipage de Big Mom")),
    ("Équipage des cent bêtes", ("Animal Kingdom Pirates",)),
    ("Armée révolutionnaire", ("Revolutionary Army",)),
    ("Équipage de Don Quijote", ("Donquixote Pirates",)),
    ("Équipage du Heart", ("Heart Pirates",)),
    ("Équipage de Kidd", ("Kid Pirates",)),
    ("Équipage de Bonney", ("Bonney Pirates",)),
    ("Équipage de Roger", ("Roger Pirates", "Ex-Équipage de Roger", "Former Roger Pirates")),
    ("Équipage de Rocks", ("Former Rocks Pirates",)),
    ("Équipage des Kuja", ("Kuja Pirates",)),
    ("Équipage de Thriller Bark", ("Thriller Bark Pirates",)),
    ("Équipage des pirates du soleil", ("The Sun Pirates",)),
    ("Équipage du Fire Tank", ("Firetank Pirates",)),
    ("Équipage du On-Air", ("On-Air Pirates",)),
    ("Équipage de Drake", ("Drake Pirates",)),
    ("Équipage de Hawkins", ("Hawkins Pirates",)),
    ("Équipage de Foxy", ("Foxy Pirates",)),
    ("Équipage d'Arlong", ("Arlong Pirates", "Ex-Équipage d'Arlong", "Former Arlong Pirates")),
    ("Équipage de Krieg", ("Krieg Pirates",)),
    ("Équipage du Chat noir", ("Black Cat Pirates",)),
    ("Équipage de Caribou", ("Caribou Pirates",)),
    ("Équipage des jolis pirates", ("Beautiful Pirates",)),
    ("Équipage des moines dépravés", ("Fallen Monk Pirates",)),
    ("Équipage du Lion d'Or", ("Golden Lion Pirates",)),
    ("Bande à Baggy", ("Buggy Pirates", "Baggy's Delivery", "Buggy's Delivery")),
    ("Barto Club", ()),
    ("Cross Guild", ()),
    ("Baroque Works", ("Ex-Baroque Works", "Former Baroque Works")),
    ("CP9", ("Ex-CP9", "Former CP9")),
    ("CP0", ("CP-0",)),
    ("SWORD", ()),
    ("Famille Vinsmoke", ("The Vinsmoke Family", "Germa 66", "GERMA 66")),
    ("Neuf fourreaux rouges", ("The Akazaya Nine",)),
    ("Clan Kozuki", ("Kouzuki Clan",)),
    ("Minks", ()),
    ("Hommes-poissons", ("Fish-Man",)),
    ("Géants", ("Giant",)),
    ("Dragons célestes", ("Dragon céleste", "Celestial Dragons")),
    ("Ordre des chevaliers divins", ()),
    ("Cinq Doyens", ()),
)
_TYPES: Dict[str, tuple] = {slugify(name): (name, *others) for name, others in _CREWS}
_NAMES = {key: types[0] for key, types in _TYPES.items()}
_KEY_OF = {kind: key for key, types in _TYPES.items() for kind in types}

# Un equipage arrive avec une extension future trouve sa place tout seul.
_NEW_CREW = "Équipage "
_NEW_CREW_CARDS = 5

# Une belle version « a petit prix » : de quoi commencer sans se ruiner.
CHEAP_EUR = 20.0


class _Group:
    def __init__(self, name: str):
        self.name = name
        self.cards = self.owned = self.rares = self.rares_owned = self.rares_cheap = 0
        self.cover, self._best = None, -1.0
        self.rare_from: Optional[float] = None

    def add(self, row, owned: bool) -> None:
        self.cards += 1
        self.owned += owned
        price = row.price_eur or 0.0
        if price > self._best:
            self.cover, self._best = row.image, price
        if is_rare(row):
            self.rares += 1
            self.rares_owned += owned
            if not owned and row.price_eur:
                self.rares_cheap += row.price_eur <= CHEAP_EUR
                self.rare_from = min(row.price_eur, self.rare_from or row.price_eur)

    def to_dict(self) -> dict:
        return {
            "name": self.name, "cards": self.cards, "owned": self.owned, "rares": self.rares,
            "rares_owned": self.rares_owned, "cover": self.cover,
            # Belles versions qui te manquent : la moins chere, et combien a petit prix.
            "rare_from_eur": self.rare_from, "rares_cheap": self.rares_cheap,
        }


def _by_size(groups: Dict[str, _Group]) -> list:
    return sorted(groups.items(), key=lambda pair: (-pair[1].cards, pair[1].name))


def overview(db: Session) -> dict:
    """Tous les personnages et equipages, avec ton avancement dans chacun."""
    owned = owned_by_card(db)
    people: Dict[str, _Group] = {}
    crews: Dict[str, _Group] = {}
    rows = db.query(
        CatalogCard.id, CatalogCard.character, CatalogCard.types, CatalogCard.version,
        CatalogCard.rarity, CatalogCard.price_eur, CatalogCard.image,
    )
    for row in rows:
        have = row.id in owned
        if row.character:
            people.setdefault(row.character, _Group(row.character)).add(row, have)
        # Un ensemble : « Germa 66 » et « Famille Vinsmoke » sur la meme carte
        # ne la comptent pas deux fois.
        for key in {_KEY_OF.get(kind) or slugify(kind) for kind in row.types if kind in _KEY_OF or kind.startswith(_NEW_CREW)}:
            name = _NAMES.get(key) or next(kind for kind in row.types if slugify(kind) == key)
            crews.setdefault(key, _Group(name)).add(row, have)
    return {
        "characters": [group.to_dict() for _, group in _by_size(people)],
        "crews": [
            {"key": key, **group.to_dict()} for key, group in _by_size(crews)
            if key in _TYPES or group.cards >= _NEW_CREW_CARDS
        ],
    }


def _load(db: Session, *conditions) -> List[CatalogCard]:
    return db.query(CatalogCard).options(joinedload(CatalogCard.set)).filter(*conditions).all()


def character_cards(db: Session, name: str) -> List[CatalogCard]:
    return _load(db, CatalogCard.character == name)


def crew_cards(db: Session, key: str) -> tuple:
    """(nom affiche, cartes) ; liste vide si l'equipage n'existe pas."""
    kinds = _TYPES.get(key)
    if kinds is None:
        kinds = tuple({
            kind for (types,) in db.query(CatalogCard.types) for kind in types
            if kind.startswith(_NEW_CREW) and slugify(kind) == key
        })
        if not kinds:
            return "", []
    # Les types sont une liste JSON : on cherche le mot entre guillemets, tel
    # qu'il y est ecrit. Le filtre SQL evite de relire tout le catalogue.
    text = CatalogCard.types.cast(String)
    cards = _load(db, or_(*(text.contains(json.dumps(kind), autoescape=True) for kind in kinds)))
    return kinds[0], cards
