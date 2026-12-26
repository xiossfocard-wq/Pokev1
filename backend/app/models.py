import enum
from datetime import datetime

from sqlalchemy import (
    Boolean, Column, DateTime, Enum, Float, ForeignKey, Integer, String, Text, JSON,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship

from app.database import Base


class SourcePlatform(str, enum.Enum):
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

    rarity_tier = Column(String(64), nullable=True)      # ex "Illustration Rare"
    is_vintage = Column(Boolean, default=False)
    is_popular_pokemon = Column(Boolean, default=False)
    condition_tier = Column(String(8), nullable=True)     # "NM" | "LP" | "MP" | "HP" | "DMG"

    # Prix de reference detaille (voir services/price_index.py). La
    # fourchette basse/haute est derivee de la volatilite 7 jours de
    # ZebraDex, PAS d'un historique de ventes conclues - a presenter
    # comme telle dans l'UI.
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


class PriceReference(Base):
    """Cache des prix de référence par carte, pour éviter de retaper
    Cardmarket/ZebraDex à chaque annonce (rafraîchi au plus 1x/jour par carte)."""
    __tablename__ = "price_references"

    id = Column(Integer, primary_key=True)
    card_slug = Column(String(256), nullable=False, index=True, unique=True)
    expansion_slug = Column(String(256), nullable=True)
    trend_price_eur = Column(Float, nullable=True)
    avg_30d_price_eur = Column(Float, nullable=True)
    price_source = Column(String(64), nullable=True)  # "cardmarket" | "zebradex" | "cardmarket+zebradex"
    fetched_at = Column(DateTime, default=datetime.utcnow)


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


class ZebraDexSeriesState(Base):
    """
    Suivi de synchronisation des series ZebraDex (158 series FR au
    04/08/2026, decouvertes automatiquement via /series - aucune config
    manuelle). La sync est PROGRESSIVE : quelques series par cycle plutot
    qu'un gros job bloquant, pour ne pas depasser les limites d'un
    hebergement gratuit ni marteler ZebraDex (1 req / 6s).
    """
    __tablename__ = "zebradex_series"

    id = Column(Integer, primary_key=True)
    series_id = Column(String(32), nullable=False, unique=True, index=True)
    name = Column(String(256), nullable=False)
    code = Column(String(32), nullable=True)
    bloc = Column(String(128), nullable=True)
    url = Column(String(512), nullable=False)
    last_synced_at = Column(DateTime, nullable=True, index=True)
    card_count = Column(Integer, default=0)
    last_error = Column(String(512), nullable=True)


class MarketCardPrice(Base):
    """
    Index local des prix de reference, une ligne par carte (toutes series
    confondues). Alimente par ZebraDex ; concu pour accueillir d'autres
    sources plus tard (colonne `source`).

    IMPORTANT sur price_low / price_high : ce ne sont PAS des min/max de
    ventes reellement conclues (ZebraDex ne publie pas cette donnee, il
    publie un prix marche + une variation 7 jours). Ce sont des bornes
    derivees de la volatilite recente - a presenter comme telles.
    """
    __tablename__ = "market_card_prices"

    id = Column(Integer, primary_key=True)
    card_code = Column(String(32), nullable=True, index=True)      # "PAF 232"
    name_slug = Column(String(256), nullable=False, index=True)    # "mew-ex"
    display_name = Column(String(256), nullable=False)             # "Mew Ex"
    series_name = Column(String(256), nullable=True, index=True)
    rarity = Column(String(64), nullable=True, index=True)

    price_eur = Column(Float, nullable=False)
    price_low_eur = Column(Float, nullable=True)
    price_high_eur = Column(Float, nullable=True)
    variation_7d_eur = Column(Float, nullable=True)

    source = Column(String(32), default="zebradex")
    updated_at = Column(DateTime, default=datetime.utcnow, index=True)


# --------------------------------------------------------------------------
# Catalogue des cartes (source : TCGdex) et collection personnelle
# --------------------------------------------------------------------------

class CatalogSet(Base):
    """Une extension Pokemon, avec son logo et sa date de sortie."""
    __tablename__ = "catalog_sets"

    id = Column(String(32), primary_key=True)               # identifiant TCGdex, ex "sv04.5"
    name = Column(String(256), nullable=False)              # "Destinées de Paldea"
    code = Column(String(16), nullable=True, index=True)    # code officiel, ex "PAF"
    code_fr = Column(String(16), nullable=True)             # code localise, ex "DDP"
    series_id = Column(String(32), nullable=True, index=True)
    series_name = Column(String(128), nullable=True)
    logo_url = Column(String(512), nullable=True)
    symbol_url = Column(String(512), nullable=True)
    release_date = Column(String(10), nullable=True, index=True)   # "2024-01-26"
    count_official = Column(Integer, default=0)             # le "/091" imprime sur la carte
    count_total = Column(Integer, default=0)                # secretes comprises
    cards_synced_at = Column(DateTime, nullable=True, index=True)

    cards = relationship("CatalogCard", back_populates="set")


class CatalogCard(Base):
    """
    Une carte du catalogue. Les prix viennent de Cardmarket via TCGdex :
    tendance TOUTES LANGUES confondues, a presenter comme telle dans l'UI.
    """
    __tablename__ = "catalog_cards"

    id = Column(String(48), primary_key=True)               # "sv04.5-232"
    set_id = Column(String(32), ForeignKey("catalog_sets.id"), nullable=False, index=True)
    local_id = Column(String(16), nullable=False)           # "232", "TG12", "SV001"
    number = Column(Integer, nullable=True, index=True)     # partie numerique, pour trier
    name = Column(String(256), nullable=False)
    name_slug = Column(String(256), nullable=False, index=True)
    image_base = Column(String(512), nullable=True)         # sans qualite ni extension
    rarity = Column(String(64), nullable=True)
    variants = Column(JSON, nullable=True)                  # ex ["normal", "reverse"]

    price_eur = Column(Float, nullable=True)
    price_reverse_eur = Column(Float, nullable=True)
    price_low_eur = Column(Float, nullable=True)
    avg7_eur = Column(Float, nullable=True)
    avg30_eur = Column(Float, nullable=True)
    # Date du dernier ESSAI, y compris quand la carte n'a pas de prix : sans
    # elle, une carte sans prix serait redemandee a chaque passage.
    price_checked_at = Column(DateTime, nullable=True, index=True)

    set = relationship("CatalogSet", back_populates="cards")


class CollectionItem(Base):
    """
    Un lot d'exemplaires identiques en ta possession : meme carte, meme
    version, meme etat, meme langue, meme prix d'achat.
    """
    __tablename__ = "collection_items"

    id = Column(Integer, primary_key=True)
    card_id = Column(String(48), ForeignKey("catalog_cards.id"), nullable=False, index=True)
    variant = Column(String(16), nullable=False, default="normal")
    condition = Column(String(4), nullable=False, default="NM")
    language = Column(String(4), nullable=False, default="fr")
    quantity = Column(Integer, nullable=False, default=1)
    purchase_price_eur = Column(Float, nullable=True)       # par exemplaire
    # Valeur imposee a la main (carte gradee, 1re edition...) : prime sur le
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
    __tablename__ = "collection_sales"

    id = Column(Integer, primary_key=True)
    card_id = Column(String(48), ForeignKey("catalog_cards.id"), nullable=False, index=True)
    variant = Column(String(16), nullable=False, default="normal")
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

    - "free" : tu ranges tes cartes ou tu veux (table `binder_slots`).
    - "set"  : une extension complete dans l'ordre des numeros ; les cartes
      manquantes apparaissent en fantome. Rien n'est stocke par pochette :
      le contenu se deduit de la collection, il est donc toujours juste.
    """
    __tablename__ = "binders"

    id = Column(Integer, primary_key=True)
    name = Column(String(128), nullable=False)
    color = Column(String(16), nullable=False, default="ember")
    kind = Column(String(8), nullable=False, default="free")
    set_id = Column(String(32), ForeignKey("catalog_sets.id"), nullable=True)
    include_secret = Column(Boolean, nullable=False, default=True)
    pockets = Column(Integer, nullable=False, default=9)    # pochettes par page : 4, 9 ou 12
    created_at = Column(DateTime, default=datetime.utcnow)

    slots = relationship("BinderSlot", back_populates="binder", cascade="all, delete-orphan")


class BinderSlot(Base):
    __tablename__ = "binder_slots"
    __table_args__ = (UniqueConstraint("binder_id", "position", name="uq_binder_position"),)

    id = Column(Integer, primary_key=True)
    binder_id = Column(Integer, ForeignKey("binders.id"), nullable=False, index=True)
    position = Column(Integer, nullable=False)              # 0 = premiere pochette, page 1
    card_id = Column(String(48), ForeignKey("catalog_cards.id"), nullable=False, index=True)
    variant = Column(String(16), nullable=False, default="normal")

    binder = relationship("Binder", back_populates="slots")
    card = relationship("CatalogCard")


class WishlistEntry(Base):
    """Une carte que tu cherches, avec le prix maximum que tu acceptes."""
    __tablename__ = "wishlist_entries"

    id = Column(Integer, primary_key=True)
    card_id = Column(String(48), ForeignKey("catalog_cards.id"), nullable=False, unique=True)
    max_price_eur = Column(Float, nullable=True)            # port compris ; vide = prix du marche
    created_at = Column(DateTime, default=datetime.utcnow)
    last_hunted_at = Column(DateTime, nullable=True, index=True)

    card = relationship("CatalogCard")
    alerts = relationship("WishlistAlert", cascade="all, delete-orphan")


class WishlistAlert(Base):
    """Alerte deja envoyee, pour ne jamais prevenir deux fois de la meme annonce."""
    __tablename__ = "wishlist_alerts"
    __table_args__ = (UniqueConstraint("entry_id", "listing_id", name="uq_alert_entry_listing"),)

    id = Column(Integer, primary_key=True)
    entry_id = Column(Integer, ForeignKey("wishlist_entries.id"), nullable=False, index=True)
    listing_id = Column(Integer, ForeignKey("listings.id"), nullable=False)
    sent_at = Column(DateTime, default=datetime.utcnow)
