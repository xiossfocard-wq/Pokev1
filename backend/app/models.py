import enum
from datetime import datetime

from sqlalchemy import (
    Boolean, Column, DateTime, Enum, Float, ForeignKey, Integer, String, Text, JSON,
    UniqueConstraint,
)
from sqlalchemy.orm import deferred, relationship

from app.database import Base


class SourcePlatform(str, enum.Enum):
    # Plus collecte. Garde pour relire les annonces deja en base.
    EBAY = "ebay"
    VINTED = "vinted"


class ListingStatus(str, enum.Enum):
    NEW = "new"                        # détectée, pas encore complètement scorée
    SCORED = "scored"                  # marge + qualité + score final calculés
    NOTIFIED = "notified"              # notification envoyée (score au-dessus du seuil)
    NO_PRICE_MATCH = "no_price_match"  # aucun prix de référence trouvé, mais À AFFICHER
                                        # quand même (comparaison manuelle possible) —
                                        # distinct de IGNORED depuis le 04/08/2026 (avant,
                                        # ce cas utilisait IGNORED par erreur, ce qui la
                                        # faisait disparaître du dashboard aussitôt scorée)
    IGNORED = "ignored"                # exclusion délibérée (ex: langue non française) —
                                        # celle-ci reste masquée du dashboard, à raison
    UNAVAILABLE = "unavailable"        # l'annonce n'existe plus chez le vendeur (vendue ou
                                        # supprimée). Masquée : cliquer dessus menait sur une
                                        # page d'erreur Vinted, signalé par l'utilisateur le
                                        # 25/08/2026
    REMOVED = "removed"                # annonce disparue lors d'un scan ultérieur


class Listing(Base):
    __tablename__ = "listings"

    id = Column(Integer, primary_key=True)
    source = Column(Enum(SourcePlatform, native_enum=False), nullable=False, index=True)
    external_id = Column(String(128), nullable=False, index=True)

    title = Column(String(512), nullable=False)
    description = Column(Text, default="")
    url = Column(String(1024), nullable=False)

    price = Column(Float, nullable=False)
    shipping_price = Column(Float, default=0.0)
    currency = Column(String(8), default="EUR")

    photo_urls = Column(JSON, default=list)

    seller_username = Column(String(256), nullable=True)
    seller_reliability_score = Column(Float, nullable=True)
    seller_reliability_detail = Column(String(512), nullable=True)

    card_name_guess = Column(String(256), nullable=True)  # meilleure estimation du nom de carte

    reference_price = Column(Float, nullable=True)
    reference_price_source = Column(String(64), nullable=True)  # "cardmarket" etc.

    margin_net = Column(Float, nullable=True)
    margin_ratio = Column(Float, nullable=True)

    quality_text_score = Column(Float, nullable=True)
    quality_vision_score = Column(Float, nullable=True)
    quality_vision_detail = Column(JSON, nullable=True)  # explication du modèle vision

    deal_score = Column(Float, nullable=True, index=True)

    rarity_tier = Column(String(64), nullable=True)      # ex "SEC manga"
    condition_tier = Column(String(8), nullable=True)     # "NM" | "LP" | "MP" | "HP" | "DMG"

    # Prix de reference detaille (voir services/pricing.py). La fourchette va
    # de la plus basse a la plus haute des moyennes Cardmarket recentes.
    price_low_eur = Column(Float, nullable=True)
    price_high_eur = Column(Float, nullable=True)
    price_match_confidence = Column(String(16), nullable=True)  # high|medium|low
    price_detail = Column(JSON, nullable=True)

    status = Column(Enum(ListingStatus, native_enum=False), default=ListingStatus.NEW, index=True)

    # --- Corrections saisies a la main depuis le dashboard --------------
    # L'identification automatique se trompe : le titre est ecrit
    # librement, l'index de prix est incomplet, et plusieurs cartes portent
    # souvent le meme nom. Quand l'utilisateur voit que la carte retenue
    # n'est pas la bonne, il doit pouvoir le dire — et son verdict prime
    # sur l'automatique, definitivement. Aucun repassage automatique ne
    # revient dessus.
    manual_status = Column(String(16), nullable=True, index=True)  # wrong_card | hidden
    manual_reference_price = Column(Float, nullable=True)          # prix marche saisi a la main
    manual_reviewed_at = Column(DateTime, nullable=True)

    first_seen_at = Column(DateTime, default=datetime.utcnow, index=True)
    last_seen_at = Column(DateTime, default=datetime.utcnow)
    scored_at = Column(DateTime, nullable=True)

    notifications = relationship("NotificationSent", back_populates="listing")

    def __repr__(self):
        return f"<Listing {self.source}:{self.external_id} score={self.deal_score}>"


class NotificationSent(Base):
    __tablename__ = "notifications_sent"

    id = Column(Integer, primary_key=True)
    listing_id = Column(Integer, ForeignKey("listings.id"), nullable=False)
    channel = Column(String(32), nullable=False)  # "telegram" | "email"
    sent_at = Column(DateTime, default=datetime.utcnow)
    success = Column(Boolean, default=True)
    error_detail = Column(String(512), nullable=True)

    listing = relationship("Listing", back_populates="notifications")


class AppSettings(Base):
    """Réglages modifiables depuis le dashboard (seuil de notif, poids du
    score, etc.), stockés en DB pour ne pas nécessiter de redéploiement."""
    __tablename__ = "app_settings"

    key = Column(String(128), primary_key=True)
    value = Column(JSON, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


# --------------------------------------------------------------------------
# Catalogue One Piece et collection personnelle
# --------------------------------------------------------------------------

class CatalogSet(Base):
    """Une extension One Piece : booster, deck, edition speciale ou promos."""
    __tablename__ = "op_sets"

    id = Column(String(32), primary_key=True)               # "op09", "op14-eb04", "promo-fr"
    code = Column(String(16), nullable=True)                # "OP09" ; vide pour les promos
    name = Column(String(256), nullable=False)
    family = Column(String(16), nullable=False)             # booster | extra | deck | promo
    number = Column(Integer, nullable=False, default=0)
    language = Column(String(4), nullable=False)            # "en" : n'existe pas en francais
    position = Column(Integer, nullable=False, default=0, index=True)  # ordre d'affichage
    count_total = Column(Integer, nullable=False, default=0)
    count_base = Column(Integer, nullable=False, default=0)            # sans les versions speciales
    # Lus a la demande : chaque carte chargee amene son extension avec elle.
    # Booster, display, deck... et leurs prix, voir collectors/cardmarket_files.py.
    sealed = deferred(Column(JSON, nullable=True), group="neuf")
    # Ce que rapporte leur achat, voir services/profitability.py.
    profit = deferred(Column(JSON, nullable=True), group="neuf")

    cards = relationship("CatalogCard", back_populates="set")


class CatalogCard(Base):
    """
    Une carte dans une version precise : la normale, l'alternative et la manga
    d'un meme code sont trois lignes. Prix Cardmarket, toutes langues
    confondues pour l'edition occidentale, a part pour l'asiatique.
    """
    __tablename__ = "op_cards"

    id = Column(String(48), primary_key=True)               # "OP09-119_p2", "en-OP05-119"
    set_id = Column(String(32), ForeignKey("op_sets.id"), nullable=False, index=True)
    code = Column(String(16), nullable=False, index=True)   # imprime sur la carte : "OP09-119"
    number = Column(Integer, nullable=False)
    rank = Column(Integer, nullable=False, default=0)       # ordre des versions d'un meme code
    name = Column(String(256), nullable=False)
    character = Column(String(256), nullable=True, index=True)  # vide pour evenements et lieux
    search = Column(String(512), nullable=False)            # noms francais et anglais, en slug
    image = Column(String(64), nullable=False)              # "fr/OP09-119_p2"
    rarity = Column(String(8), nullable=False)              # C UC R SR SEC L SP TR P
    version = Column(String(16), nullable=False, index=True)
    category = Column(String(16), nullable=False)
    colors = Column(JSON, nullable=False, default=list)
    types = Column(JSON, nullable=False, default=list)
    cost = Column(Integer, nullable=True)
    power = Column(Integer, nullable=True)

    product_id = Column(Integer, nullable=True)             # fiche Cardmarket
    price_eur = Column(Float, nullable=True)
    trend_eur = Column(Float, nullable=True)
    price_low_eur = Column(Float, nullable=True)
    avg7_eur = Column(Float, nullable=True)
    avg30_eur = Column(Float, nullable=True)
    price_asia_eur = Column(Float, nullable=True)
    # Prix lors de la derniere alerte « ta carte a bouge » : on ne previent a
    # nouveau que si le prix s'en ecarte encore.
    alert_price_eur = Column(Float, nullable=True)

    set = relationship("CatalogSet", back_populates="cards")


class CollectionValue(Base):
    """Valeur de la collection, une ligne par jour : c'est la courbe."""
    __tablename__ = "op_collection_values"

    day = Column(String(10), primary_key=True)              # "2026-12-26"
    value_eur = Column(Float, nullable=False)
    cards_count = Column(Integer, nullable=False)


class CollectionItem(Base):
    """
    Un lot d'exemplaires identiques en ta possession : meme carte, meme
    etat, meme langue, meme prix d'achat.
    """
    __tablename__ = "op_collection_items"

    id = Column(Integer, primary_key=True)
    card_id = Column(String(48), ForeignKey("op_cards.id"), nullable=False, index=True)
    condition = Column(String(4), nullable=False, default="NM")
    language = Column(String(4), nullable=False, default="fr")
    quantity = Column(Integer, nullable=False, default=1)
    purchase_price_eur = Column(Float, nullable=True)       # par exemplaire
    # Valeur imposee a la main (carte gradee, promo sans prix...) : prime sur le
    # prix de marche, comme `manual_reference_price` pour les annonces.
    manual_value_eur = Column(Float, nullable=True)
    notes = Column(Text, nullable=True)
    for_sale = Column(Boolean, nullable=False, default=False)
    asking_price_eur = Column(Float, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, index=True)

    card = relationship("CatalogCard")


class CollectionSale(Base):
    """Une vente conclue. Garde sa propre copie du prix d'achat : la ligne
    de collection d'origine disparait quand tout est vendu."""
    __tablename__ = "op_collection_sales"

    id = Column(Integer, primary_key=True)
    card_id = Column(String(48), ForeignKey("op_cards.id"), nullable=False, index=True)
    condition = Column(String(4), nullable=False, default="NM")
    language = Column(String(4), nullable=False, default="fr")
    quantity = Column(Integer, nullable=False, default=1)
    unit_price_eur = Column(Float, nullable=False)
    fees_eur = Column(Float, nullable=False, default=0.0)   # frais + port a ta charge, au total
    purchase_price_eur = Column(Float, nullable=True)       # par exemplaire
    platform = Column(String(32), nullable=True)
    sold_at = Column(DateTime, default=datetime.utcnow, index=True)

    card = relationship("CatalogCard")


class Binder(Base):
    """
    Un classeur a pochettes.

    - "free" : tu ranges tes cartes ou tu veux (table des pochettes).
    - "set"  : une extension complete dans l'ordre des numeros ; les cartes
      manquantes apparaissent en fantome.
    - "auto" : se remplit tout seul selon une regle (`rule`) : belles cartes,
      un personnage ou une couleur.

    Pour "set" et "auto", rien n'est stocke par pochette : le contenu se
    deduit de la collection, il est donc toujours juste.
    """
    __tablename__ = "op_binders"

    id = Column(Integer, primary_key=True)
    name = Column(String(128), nullable=False)
    color = Column(String(16), nullable=False, default="ember")
    kind = Column(String(8), nullable=False, default="free")
    set_id = Column(String(32), ForeignKey("op_sets.id"), nullable=True)
    include_versions = Column(Boolean, nullable=False, default=True)
    rule = Column(String(16), nullable=True)                # rares | character | color
    rule_value = Column(String(256), nullable=True)         # "Nami", "rouge"
    pockets = Column(Integer, nullable=False, default=9)    # pochettes par page : 4, 9 ou 12
    created_at = Column(DateTime, default=datetime.utcnow)

    slots = relationship("BinderSlot", back_populates="binder", cascade="all, delete-orphan")


class BinderSlot(Base):
    __tablename__ = "op_binder_slots"
    __table_args__ = (UniqueConstraint("binder_id", "position", name="uq_binder_position"),)

    id = Column(Integer, primary_key=True)
    binder_id = Column(Integer, ForeignKey("op_binders.id"), nullable=False, index=True)
    position = Column(Integer, nullable=False)              # 0 = premiere pochette, page 1
    card_id = Column(String(48), ForeignKey("op_cards.id"), nullable=False, index=True)

    binder = relationship("Binder", back_populates="slots")
    card = relationship("CatalogCard")


class AppliedMark(Base):
    """
    Changement deja applique, d'apres l'identifiant donne par l'appareil. Un
    telephone renvoie ce dont il n'a pas eu la confirmation : sans cette trace,
    une carte serait comptee deux fois.
    """
    __tablename__ = "op_applied_marks"

    id = Column(String(64), primary_key=True)
    applied_at = Column(DateTime, default=datetime.utcnow)


class WishlistEntry(Base):
    """Une carte que tu cherches, avec le prix maximum que tu acceptes."""
    __tablename__ = "op_wishlist_entries"

    id = Column(Integer, primary_key=True)
    card_id = Column(String(48), ForeignKey("op_cards.id"), nullable=False, unique=True)
    max_price_eur = Column(Float, nullable=True)            # port compris ; vide = prix du marche
    created_at = Column(DateTime, default=datetime.utcnow)
    last_hunted_at = Column(DateTime, nullable=True, index=True)
    # Cote lors de la derniere alerte « passee sous ton prix » : on ne previent
    # a nouveau que si elle baisse encore, ou apres etre remontee.
    alerted_price_eur = Column(Float, nullable=True)

    card = relationship("CatalogCard")
    alerts = relationship("WishlistAlert", cascade="all, delete-orphan")


class WishlistAlert(Base):
    """Alerte deja envoyee, pour ne jamais prevenir deux fois de la meme annonce."""
    __tablename__ = "op_wishlist_alerts"
    __table_args__ = (UniqueConstraint("entry_id", "listing_id", name="uq_alert_entry_listing"),)

    id = Column(Integer, primary_key=True)
    entry_id = Column(Integer, ForeignKey("op_wishlist_entries.id"), nullable=False, index=True)
    listing_id = Column(Integer, ForeignKey("listings.id"), nullable=False)
    sent_at = Column(DateTime, default=datetime.utcnow)


class PushSubscription(Base):
    """Un appareil qui recoit les alertes, tel que son navigateur le decrit."""
    __tablename__ = "op_push_subscriptions"

    id = Column(Integer, primary_key=True)
    endpoint = Column(String(1024), nullable=False, unique=True)   # adresse chez Google, Mozilla...
    p256dh = Column(String(128), nullable=False)                   # cles de chiffrement de l'appareil
    auth = Column(String(64), nullable=False)
    label = Column(String(64), nullable=False, default="Appareil")
    created_at = Column(DateTime, default=datetime.utcnow)
    last_sent_at = Column(DateTime, nullable=True)
