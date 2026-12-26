"""
Orchestration d'un cycle complet de verification : collecte des annonces
Vinted, resolution du prix de reference, scoring, persistance en DB, et
notification si le score depasse le seuil configure.

Appele periodiquement par le scheduler (app/scheduler.py), mais reste
appelable manuellement (endpoint /admin/run-check-now) pour debogage.
"""
import logging
from datetime import datetime
from typing import Optional

from sqlalchemy import nullslast, select
from sqlalchemy.orm import Session

from app.config import settings
from app.collectors.vinted_scraper import VintedScraper, VintedBlockedError
from app.core.language_filter import detect_language
from app.matching.onepiece import find_codes, is_one_piece, looks_fake
from app.models import Listing, SourcePlatform, ListingStatus, NotificationSent
from app.scoring.margin import calculate_margin, normalize_margin_ratio
from app.scoring.quality_text import analyze_text_quality
from app.scoring.card_appeal import detect_card_appeal
from app.services import wishlist
from app.services.catalog import versions_of
from app.services.pricing import find_price
from app.settings_service import load_app_settings
from app.scoring.deal_score import DealScoreWeights, QualityBlend, calculate_deal_score
from app.scoring.seller_reliability import score_vinted_seller
from app.vision.quality_vision import analyze_card_photos
from app.notifications.telegram import send_telegram_message, format_deal_alert
from app.notifications.email_notif import send_email_notification, format_deal_alert_html

logger = logging.getLogger(__name__)

# Plafond de score des annonces dont le prix de reference n'est PAS fiable.
# Le score brut est ramene dans la bande 0-60 plutot que simplement coupe :
# l'ordre entre ces annonces est conserve (qualite du texte, fiabilite du
# vendeur et rarete continuent de les departager), mais aucune ne peut plus
# passer devant une annonce dont le prix est verifie, ni franchir le seuil
# de notification (70 par defaut). Un radar ne doit pas crier "pepite" sur
# une annonce dont il est incapable d'etablir la valeur.
UNCERTAIN_SCORE_CAP = 60.0

_vinted_scraper = VintedScraper(request_delay_seconds=settings.vinted_request_delay_seconds)


def _is_unwanted(db: Session, title: str, description: str = "") -> Optional[str]:
    """Raison d'ecarter une annonce, ou None. Le jeu et la contrefacon
    d'abord : ce sont les signaux les plus surs."""
    text = f"{title or ''} {description or ''}"
    if not is_one_piece(text):
        return "autre jeu"
    if looks_fake(text):
        return "contrefacon"
    if not settings.french_only:
        return None
    verdict = detect_language(title, description)
    if verdict.is_french or verdict.confidence == "low":
        return None
    if verdict.language == "en" and _english_only(db, title):
        # Avant l'OP-09 le jeu n'existait pas en francais : refuser l'anglais
        # reviendrait a cacher toutes les cartes de ces extensions.
        return None
    return f"langue ({verdict.language})"


def _english_only(db: Session, title: str) -> bool:
    codes = find_codes(title)
    cards = [c for found in versions_of(db, codes).values() for c in found]
    return bool(cards) and all(c.set.language == "en" for c in cards)


def _resolve_reference_price(db: Session, listing: Listing) -> tuple:
    """
    Prix de reference d'une annonce, en donnant TOUJOURS le dernier mot a
    l'utilisateur.

    - il a saisi un prix a la main : c'est celui-la, en confiance maximale ;
    - il a signale "ce n'est pas la bonne carte" : aucune identification
      automatique n'est retentee, on prefere ne rien afficher qu'afficher
      ce qu'il a deja rejete ;
    - sinon : identification automatique habituelle.
    """
    if listing.manual_reference_price is not None:
        detail = {
            "price_eur": listing.manual_reference_price,
            "price_low_eur": None,
            "price_high_eur": None,
            "variation_7d_eur": None,
            "rarity": None,
            "series_name": None,
            "matched_card": "Prix saisi par toi",
            "matched_code": None,
            "confidence": "manual",
            "reason": "prix de marche que tu as corrige toi-meme",
            "source": "manuel",
            "candidates_count": 1,
            "price_spread_eur": 0.0,
            "candidates_min_eur": None,
            "candidates_max_eur": None,
            "uncertain": False,
            "warning": None,
        }
        return listing.manual_reference_price, "corrige par toi", detail

    if listing.manual_status == "wrong_card":
        return None, None, None

    return _find_reference_price(db, listing.title, listing.description or "", listing.price)


def _find_reference_price(db: Session, title: str, description: str = "",
                          asked: Optional[float] = None) -> tuple:
    detail = find_price(db, title, description, asked)
    if detail is None:
        return None, None, None
    return detail["price_eur"], f"cardmarket ({detail['confidence']})", detail


def _score_listing(db: Session, listing: Listing, skip_vision: bool = False):
    """`skip_vision=True` sert au repassage des annonces sans prix : on
    reutilise le score vision deja calcule au lieu de rappeler (et de
    repayer) l'API pour une photo qu'on a deja analysee."""
    # Au plus tot, avant de depenser un appel vision. Une annonce que
    # l'utilisateur a lui-meme examinee n'est plus ecartee automatiquement :
    # s'il l'a corrigee, c'est qu'il la veut.
    if not listing.manual_reviewed_at and _is_unwanted(db, listing.title, listing.description):
        listing.status = ListingStatus.IGNORED
        listing.scored_at = datetime.utcnow()
        db.commit()
        return

    reference_price, source_label, price_detail = _resolve_reference_price(db, listing)

    text_quality = analyze_text_quality(listing.title, listing.description)
    listing.quality_text_score = text_quality.score
    listing.condition_tier = text_quality.condition_tier

    appeal = detect_card_appeal(listing.title, listing.description)
    listing.rarity_tier = appeal["rarity_tier"]

    # NB coût : contrairement à la version précédente, l'analyse vision
    # tourne maintenant pour toute annonce avec photos dès que la clé est
    # configurée — même si le titre seul n'a pas suffi à trouver un prix —
    # car elle sert aussi de filet de rattrapage OCR juste en dessous. Sur
    # gros volume d'annonces au titre vague, ça peut augmenter le nombre
    # d'appels à l'API Anthropic (donc le coût). Si ça devient un souci,
    # la façon la plus simple de limiter la casse est de réduire
    # CHECK_INTERVAL_MINUTES/le volume de mots-clés de recherche plutôt que
    # de complexifier cette logique.
    vision_score = listing.quality_vision_score
    vision_result = None
    if not skip_vision and settings.anthropic_api_key and listing.photo_urls:
        vision_result = analyze_card_photos(
            api_key=settings.anthropic_api_key,
            photo_urls=listing.photo_urls,
            title=listing.title,
            description=listing.description,
            model=settings.vision_model,
        )
        if vision_result:
            vision_score = vision_result.score
            listing.quality_vision_score = vision_result.score
            listing.quality_vision_detail = vision_result.to_dict()

    # Second filtre langue, cette fois basé sur ce que la vision a
    # réellement lu sur la carte (plus fiable que le titre pour les
    # annonces qui ne précisent rien) — s'applique même si le titre seul
    # n'avait rien détecté. On ne rejette que sur un signal net (pas de
    # français), pas sur une lecture vide/incertaine.
    if (
        settings.french_only
        and vision_result
        and vision_result.printed_language
        and vision_result.printed_language not in ("français", "francais", "french")
        and not listing.manual_reviewed_at
        and not _english_only(db, f"{listing.title} {vision_result.printed_set_number}")
    ):
        listing.status = ListingStatus.IGNORED
        listing.scored_at = datetime.utcnow()
        db.commit()
        return

    # Filet de rattrapage : si le titre de l'annonce n'a pas suffi à trouver
    # un prix de référence (ex: "Carte One Piece Luffy rare", sans code) mais
    # que l'analyse vision a pu lire le code imprimé en bas de la carte, on
    # retente avec ce code. La version annoncée dans le titre est conservée.
    if reference_price is None and vision_result and vision_result.ocr_confidence in ("medium", "high"):
        if find_codes(vision_result.printed_set_number):
            reference_price, source_label, price_detail = _find_reference_price(
                db, f"{listing.title} {vision_result.printed_set_number}", "", listing.price
            )
            if reference_price is not None:
                source_label = f"{source_label} (via OCR photo)"

    if reference_price is None:
        # NB (04/08/2026) : avant, ce cas utilisait IGNORED, ce qui faisait
        # disparaître l'annonce du dashboard (routers/listings.py exclut
        # IGNORED) — corrigé suite à un retour : l'utilisateur veut voir ces
        # annonces quand même pour comparer manuellement au prix du marché,
        # même sans marge calculée automatiquement.
        #
        # NB (25/08/2026) : il faut aussi EFFACER ce qui avait ete calcule
        # auparavant. Sans ca, une annonce qui perd son prix (parce que
        # l'utilisateur signale "ce n'est pas la bonne carte", ou parce que
        # l'index a change) gardait son ancien prix, son ancienne marge et
        # son ancien score — et continuait de trôner en haut du classement
        # sur la foi d'un chiffre qu'on venait justement de retirer.
        listing.reference_price = None
        listing.reference_price_source = None
        listing.margin_net = None
        listing.margin_ratio = None
        listing.price_low_eur = None
        listing.price_high_eur = None
        listing.price_match_confidence = None
        listing.price_detail = None
        listing.deal_score = None
        listing.status = ListingStatus.NO_PRICE_MATCH
        listing.scored_at = datetime.utcnow()
        db.commit()
        return

    listing.reference_price = reference_price
    listing.reference_price_source = source_label
    if price_detail:
        listing.price_detail = price_detail
        listing.price_low_eur = price_detail.get("price_low_eur")
        listing.price_high_eur = price_detail.get("price_high_eur")
        listing.price_match_confidence = price_detail.get("confidence")
        # La rarete officielle prime sur la detection par mots-cles.
        if price_detail.get("rarity"):
            listing.rarity_tier = price_detail["rarity"]

    margin_result = calculate_margin(
        listing_price=listing.price,
        listing_shipping=listing.shipping_price or 0.0,
        reference_price=reference_price,
        resale_channel="cardmarket",
    )
    listing.margin_net = margin_result.net_margin
    listing.margin_ratio = margin_result.margin_ratio

    # Une marge calculee sur un prix de reference douteux n'est pas une
    # information : c'est un chiffre inventé. Quand le rapprochement est
    # incertain (version annoncee absente du catalogue, prix trop bas pour
    # etre vrai), la marge reste AFFICHEE
    # a titre indicatif mais ne pese plus dans le score - sinon ce sont
    # justement les rapprochements les plus fragiles qui trustent le haut
    # du classement, avec des "+63 EUR" qui n'existent pas.
    prix_doute = bool(price_detail and price_detail.get("uncertain"))
    margin_score = 50.0 if prix_doute else normalize_margin_ratio(margin_result.margin_ratio)

    quality_blend = QualityBlend(text_score=text_quality.score, vision_score=vision_score)

    if listing.seller_reliability_score is None:   # sinon : deja note a la collecte
        seller_result = score_vinted_seller(review_count=None, average_rating=None)
        listing.seller_reliability_score = seller_result.score
        listing.seller_reliability_detail = seller_result.detail

    app_settings = load_app_settings(db)
    score_brut = min(100.0, calculate_deal_score(
        margin_score_0_100=margin_score,
        quality_blend=quality_blend,
        seller_score_0_100=listing.seller_reliability_score or 50.0,
        weights=DealScoreWeights(
            margin=app_settings["margin_weight"], quality=app_settings["quality_weight"],
            seller=app_settings["seller_weight"],
        ),
    ) + appeal["appeal_bonus"])
    listing.deal_score = (
        round(score_brut * UNCERTAIN_SCORE_CAP / 100.0, 1) if prix_doute else score_brut
    )
    listing.status = ListingStatus.SCORED
    listing.scored_at = datetime.utcnow()
    db.commit()


def _maybe_notify(db: Session, listing: Listing):
    threshold = load_app_settings(db)["deal_score_threshold"]
    if listing.deal_score is None or listing.deal_score < threshold:
        return
    if listing.status == ListingStatus.NOTIFIED:
        return

    sent_any = False

    if settings.telegram_bot_token and settings.telegram_chat_id:
        text = format_deal_alert(listing)
        ok = send_telegram_message(settings.telegram_bot_token, settings.telegram_chat_id, text)
        db.add(NotificationSent(listing_id=listing.id, channel="telegram", success=ok))
        sent_any = sent_any or ok

    if settings.smtp_host and settings.notification_email_to:
        ok = send_email_notification(
            smtp_host=settings.smtp_host,
            smtp_port=settings.smtp_port,
            smtp_user=settings.smtp_user,
            smtp_password=settings.smtp_password,
            to_address=settings.notification_email_to,
            subject=f"🔥 Bonne affaire One Piece (score {listing.deal_score:.0f})",
            body=format_deal_alert_html(listing),
        )
        db.add(NotificationSent(listing_id=listing.id, channel="email", success=ok))
        sent_any = sent_any or ok

    if sent_any:
        listing.status = ListingStatus.NOTIFIED
    db.commit()


def run_vinted_check(db: Session):
    if not settings.vinted_enabled:
        logger.info("Vinted: désactivé par config")
        return

    # Deux passes avec des tris différents plutôt qu'une seule : "newest_first"
    # seul ratait les bonnes affaires plus anciennes toujours en vente (retour
    # utilisateur du 04/08/2026). "price_low_to_high" n'a pas pu être vérifié
    # en conditions réelles (paramètre standard chez Vinted mais pas testé
    # spécifiquement sur ce catalogue) — si cette 2e passe ne remonte rien de
    # nouveau, vérifier avec /api/admin/debug-vinted en changeant le tri.
    results = []
    try:
        results += _vinted_scraper.search_listings(
            search_text=settings.vinted_search_text, sort_order="newest_first"
        )
        results += _vinted_scraper.search_listings(
            search_text=settings.vinted_search_text, sort_order="price_low_to_high"
        )
    except VintedBlockedError as exc:
        logger.warning("Vinted: %s", exc)
        return
    except Exception as exc:
        logger.error("Vinted: cycle de collecte échoué (%s)", exc)
        return

    for item in results:
        existing = db.query(Listing).filter_by(
            source=SourcePlatform.VINTED, external_id=item.item_id
        ).first()
        if existing:
            existing.last_seen_at = datetime.utcnow()
            db.commit()
            continue

        seller_result = score_vinted_seller(
            review_count=item.seller_review_count,
            average_rating=item.seller_average_rating,
        )

        listing = Listing(
            source=SourcePlatform.VINTED,
            external_id=item.item_id,
            title=item.title,
            description=item.description or "",
            url=item.url,
            price=item.price,
            shipping_price=0.0,  # à affiner : Vinted affiche le port au niveau du panier, pas de l'item
            currency=item.currency,
            photo_urls=item.photo_urls,
            seller_username=item.seller_username,
            seller_reliability_score=seller_result.score,
            seller_reliability_detail=seller_result.detail,
        )
        db.add(listing)
        db.commit()
        _score_listing(db, listing)
        _maybe_notify(db, listing)


def _existing_by_external_id(db: Session, source, external_ids: list) -> dict:
    """Recupere en UNE requete les annonces deja connues, au lieu d'une
    requete par annonce. Sur Neon (base distante), chaque aller-retour coute
    ~100 ms : sur 50 annonces ca faisait plusieurs secondes pour rien."""
    if not external_ids:
        return {}
    rows = (
        db.query(Listing)
        .filter(Listing.source == source, Listing.external_id.in_(external_ids))
        .all()
    )
    return {row.external_id: row for row in rows}


def run_targeted_search(
    db: Session, query: str, limit: int = 60, on_progress=None, skip_vision: bool = False,
) -> list:
    """
    Recherche A LA DEMANDE sur un terme precis (ex: "Nami", "OP09-119"),
    contrairement a run_vinted_check qui tourne en tache de fond sur le terme
    generique de config.

    Duree typique : 1 a 5 minutes. C'est pour cette raison qu'elle n'est PAS
    appelee directement depuis la requete HTTP mais via un job de fond (voir
    app/services/search_jobs.py). `on_progress` recoit des messages d'etape
    a afficher a l'utilisateur pendant l'attente.
    """
    query = (query or "").strip()
    if not query:
        return []

    def progress(message: str):
        if on_progress:
            on_progress(message)

    # Sans le nom du jeu, « Nami » ou « Shanks » ramene des figurines et des
    # vetements.
    vinted_query = query if "one piece" in query.lower() else f"one piece {query}"
    matched_keys = set()

    if settings.vinted_enabled:
        progress("Recherche sur Vinted…")
        try:
            vinted_results = _vinted_scraper.search_listings(
                search_text=vinted_query, sort_order="newest_first"
            )
        except VintedBlockedError as exc:
            logger.warning("Recherche ciblee Vinted: %s", exc)
            vinted_results = []
        except Exception as exc:
            logger.error("Recherche ciblee Vinted echouee (%s)", exc)
            vinted_results = []

        known = _existing_by_external_id(
            db, SourcePlatform.VINTED, [item.item_id for item in vinted_results]
        )
        seen_at = datetime.utcnow()
        new_items = []
        for item in vinted_results:
            matched_keys.add((SourcePlatform.VINTED, item.item_id))
            existing = known.get(item.item_id)
            if existing:
                existing.last_seen_at = seen_at
            else:
                new_items.append(item)
        db.commit()  # un seul commit pour tous les "deja vus"

        for position, item in enumerate(new_items, start=1):
            progress(f"Vinted : analyse de l'annonce {position}/{len(new_items)}…")
            seller_result = score_vinted_seller(
                review_count=item.seller_review_count,
                average_rating=item.seller_average_rating,
            )
            listing = Listing(
                source=SourcePlatform.VINTED,
                external_id=item.item_id,
                title=item.title,
                description=item.description or "",
                url=item.url,
                price=item.price,
                shipping_price=0.0,
                currency=item.currency,
                photo_urls=item.photo_urls,
                seller_username=item.seller_username,
                seller_reliability_score=seller_result.score,
                seller_reliability_detail=seller_result.detail,
            )
            db.add(listing)
            db.commit()
            _score_listing(db, listing, skip_vision=skip_vision)
            _maybe_notify(db, listing)

    if not matched_keys:
        return []

    progress("Mise en forme des resultats…")
    conditions = [
        (Listing.source == src) & (Listing.external_id == ext_id)
        for src, ext_id in matched_keys
    ]
    combined = conditions[0]
    for cond in conditions[1:]:
        combined = combined | cond

    return (
        db.query(Listing)
        .filter(combined)
        .filter(Listing.status != ListingStatus.IGNORED)
        .order_by(nullslast(Listing.deal_score.desc()))
        .limit(limit)
        .all()
    )


def rescore_unpriced_listings(
    db: Session, limit: int = 120, include_uncertain: bool = True
) -> dict:
    """
    Repasse sur les annonces mal loties et retente le rapprochement :
    - celles restees SANS prix de reference ;
    - avec `include_uncertain`, celles dont le prix a ete trouve en
      confiance "faible" (version inconnue, prix suspect).

    Indispensable pour deux raisons : une nouvelle extension arrive au
    catalogue apres ses premieres annonces, et la lecture des titres
    s'ameliore avec le temps. Sans ce repassage, une annonce mal identifiee
    une fois l'etait pour toujours.

    Les annonces les plus anciennement scorees passent en premier : ca fait
    tourner la file au lieu de reexaminer sans cesse les memes.

    L'analyse vision est sautee (deja faite, et facturee) : ce repassage ne
    coute rien d'autre que des requetes en base.
    """
    condition = Listing.reference_price.is_(None)
    if include_uncertain:
        condition = condition | (Listing.price_match_confidence == "low")

    listings = (
        db.query(Listing)
        .filter(condition, Listing.status != ListingStatus.IGNORED)
        .order_by(Listing.scored_at.asc().nullsfirst())
        .limit(limit)
        .all()
    )

    before = [(l.reference_price, l.price_match_confidence) for l in listings]

    recovered, corrected = 0, 0
    for listing, (old_price, _old_confidence) in zip(listings, before):
        try:
            _score_listing(db, listing, skip_vision=True)
        except Exception as exc:
            db.rollback()
            logger.error("Repassage de l'annonce %s echoue (%s)", listing.id, exc)
            continue
        if old_price is None and listing.reference_price is not None:
            recovered += 1
        elif old_price is not None and listing.reference_price != old_price:
            corrected += 1

    logger.info(
        "Repassage : %d annonce(s) reexaminee(s), %d ont trouve un prix, "
        "%d ont vu leur prix corrige",
        len(listings), recovered, corrected,
    )
    return {"examined": len(listings), "recovered": recovered, "corrected": corrected}


def refilter_listings(db: Session, limit: int = 2000) -> dict:
    """
    Repasse les filtres (jeu, contrefacon, langue) sur les annonces DEJA en
    base.

    Necessaire parce qu'ils s'ameliorent avec le temps, alors qu'une annonce
    n'est evaluee qu'une fois, a la collecte. Tres bon marche : aucune requete
    vers Vinted, aucun scoring.
    """
    listings = (
        db.query(Listing).filter(Listing.status != ListingStatus.IGNORED).limit(limit).all()
    )
    exclues = 0
    for listing in listings:
        if listing.manual_reviewed_at:
            continue  # l'utilisateur a tranche lui-meme sur cette annonce
        if _is_unwanted(db, listing.title, listing.description):
            listing.status = ListingStatus.IGNORED
            exclues += 1
    db.commit()
    logger.info("Filtres : %d annonce(s) reexaminee(s), %d ecartee(s)", len(listings), exclues)
    return {"examined": len(listings), "excluded": exclues}


def check_vinted_availability(db: Session, limit: int = 10, pool: int = 200) -> dict:
    """
    Verifie que les MEILLEURES annonces Vinted sont toujours en ligne, et
    masque celles qui ont disparu.

    Pourquoi seulement les meilleures : verifier chaque annonce coute une
    requete HTTP, avec 8 s de politesse entre chacune. Sur 1 200 annonces
    ce serait presque 3 heures par cycle - intenable, et discourtois. Or ce
    sont les annonces les mieux classees qu'on clique : ce sont donc elles
    qui doivent etre vivantes. On prend donc les `pool` meilleures, et dans
    ce vivier les `limit` moins recemment verifiees — de sorte que la file
    tourne pour de bon et que le vivier entier soit couvert en une
    vingtaine de cycles.

    """
    # Deux etages, et non un simple tri par score : trier uniquement par
    # score ferait reverifier les 10 MEMES annonces a chaque cycle, sans
    # jamais descendre plus bas. On constitue donc un vivier des
    # `pool` meilleures annonces, puis on y prend les moins recemment
    # verifiees — la file tourne vraiment, et le vivier entier est couvert
    # en une vingtaine de cycles.
    vivier = (
        select(Listing.id)
        .where(
            Listing.source == SourcePlatform.VINTED,
            Listing.status.notin_([ListingStatus.IGNORED, ListingStatus.UNAVAILABLE]),
        )
        .order_by(nullslast(Listing.deal_score.desc()))
        .limit(pool)
    )
    listings = (
        db.query(Listing)
        .filter(Listing.id.in_(vivier))
        .order_by(Listing.last_seen_at.asc())
        .limit(limit)
        .all()
    )

    # On retient (id, url) plutot que les objets : entre deux verifications
    # il s'ecoule 8 s, et on commite au fil de l'eau — les objets seraient
    # expires a chaque tour.
    cibles = [(listing.id, listing.url) for listing in listings]

    disparues, verifiees = 0, 0
    for listing_id, url in cibles:
        online = _vinted_scraper.is_listing_online(url)
        if online is None:
            continue  # doute : on ne masque rien

        listing = db.query(Listing).filter(Listing.id == listing_id).first()
        if listing is None:
            continue

        verifiees += 1
        if online:
            listing.last_seen_at = datetime.utcnow()
        else:
            listing.status = ListingStatus.UNAVAILABLE
            disparues += 1

        # Un commit par annonce, et NON un seul a la fin. Chaque
        # verification prend 8 s (politesse envers Vinted) : une passe de
        # 40 annonces laisserait la connexion Neon inactive plus de cinq
        # minutes, Neon la fermerait, et le commit final partirait en
        # erreur 500 — exactement ce qui s'est produit le 25/08/2026, meme
        # famille de panne que le commit 88fa2dc. Commiter au fil de l'eau
        # garde la connexion vivante et conserve le travail deja fait si la
        # passe est interrompue.
        try:
            db.commit()
        except Exception as exc:
            db.rollback()
            logger.error("Disponibilite : ecriture echouee sur %s (%s)", listing_id, exc)

    logger.info(
        "Disponibilite Vinted : %d annonce(s) verifiee(s), %d disparue(s)",
        verifiees, disparues,
    )
    return {"checked": verifiees, "gone": disparues, "examined": len(listings)}


def run_full_check(db: Session):
    logger.info("=== Debut du cycle de verification ===")
    run_vinted_check(db)

    # Les prix changent chaque jour et le catalogue s'enrichit : on retente
    # les annonces restees sans prix ou au prix douteux.
    try:
        rescore_unpriced_listings(db)
    except Exception as exc:
        db.rollback()
        logger.error("Repassage des annonces sans prix echoue (%s)", exc)

    try:
        refilter_listings(db)
    except Exception as exc:
        db.rollback()
        logger.error("Repassage des filtres echoue (%s)", exc)

    # Une carte recherchee par cycle, puis les alertes. Analyse photo sautee :
    # elle est payante, et la carte est deja identifiee par son numero.
    try:
        hunted = wishlist.hunt_next(
            db, lambda session, query: run_targeted_search(session, query, skip_vision=True)
        )
        if hunted:
            logger.info("Recherches : passage sur « %s »", hunted)
        wishlist.send_alerts(db)
    except Exception as exc:
        db.rollback()
        logger.error("Recherches : passage echoue (%s)", exc)

    # Les annonces les mieux classees sont celles qu'on clique : on verifie
    # qu'elles sont toujours en ligne, pour ne pas envoyer l'utilisateur sur
    # une page d'erreur Vinted.
    if settings.vinted_enabled:
        try:
            check_vinted_availability(db)
        except Exception as exc:
            db.rollback()
            logger.error("Verification de disponibilite echouee (%s)", exc)

    logger.info("=== Fin du cycle de verification ===")
