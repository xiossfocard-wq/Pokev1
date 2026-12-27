"""Lecture des titres d'annonces, prix de reference, filtres et recherches."""
import unittest
from unittest import mock

import requests

from app import database, notifications, scheduler
from app.collectors import vinted_scraper
from app.collectors.vinted_scraper import VintedListing, VintedScraper, VintedUnavailable
from app.config import settings
from app.matching.onepiece import find_codes, find_version, is_one_piece, looks_fake
from app.models import AppSettings, Listing, ListingStatus, WishlistAlert, WishlistEntry
from app import pipeline
from app.core import robots_compliance
from app.services import radar_status, search_jobs, wishlist
from app.services.pricing import find_price
from tests.base import LUFFY, LUFFY_05, MANGA, NAMI, TEACH, BaseCase


class TitleTests(unittest.TestCase):
    def test_codes(self):
        for title, expected in (
            ("Luffy OP05-119 SEC", ["OP05-119"]),
            ("luffy op5 119", ["OP05-119"]),
            ("OP05119", ["OP05-119"]),
            ("Yamato ST09-001 / st 9-1", ["ST09-001"]),
            ("Nami P-084 promo", ["P-084"]),
            ("PRB01-001", ["PRB01-001"]),
            ("lot OP01-016 + OP01-017", ["OP01-016", "OP01-017"]),
            ("carte 119/160 PSA 10", []),
            ("TOP05 119 cartes", []),
        ):
            with self.subTest(title):
                self.assertEqual(find_codes(title), expected)

    def test_versions(self):
        for title, expected in (
            ("Luffy OP05-119 manga", "manga"),
            ("Luffy red manga", "manga_rouge"),
            ("Luffy super parallel", "manga_rouge"),
            ("Nami Alternative Art", "alternative"),
            ("Zoro parallèle", "alternative"),
            ("Shanks SP", "speciale"),
            ("Ace wanted poster", "wanted"),
            ("Law Treasure Rare", "tresor"),
            ("Luffy OP05-119 SEC NM", None),
            ("Sabo spéciale dédicace", None),
        ):
            with self.subTest(title):
                self.assertEqual(find_version(title), expected)

    def test_fakes_and_other_games(self):
        for title in ("Luffy OP05-119 proxy", "carte one piece fan-made", "Réplique métal Luffy", "Luffy custom"):
            self.assertTrue(looks_fake(title), title)
        self.assertFalse(looks_fake("Luffy OP05-119 officielle"))
        self.assertFalse(is_one_piece("Carte Pokémon Dracaufeu"))
        self.assertTrue(is_one_piece("Lot cartes one piece et pokemon"))
        self.assertTrue(is_one_piece("Luffy leader rouge"))


class PriceTests(BaseCase):
    def price(self, title, **fields):
        detail = find_price(self.db, title, **fields)
        return detail and (detail["card_id"], detail["confidence"], detail["uncertain"])

    def test_code_and_announced_version_decide(self):
        for title, expected in (
            ("Luffy OP09-119 SEC", (LUFFY, "high", False)),
            ("Teach OP09-093", (TEACH, "medium", False)),
            ("Teach OP09-093 manga", (MANGA, "high", False)),
            ("Teach OP09-093 alternative", ("OP09-093_p1", "high", False)),
            ("Teach OP09-093 SP", (TEACH, "low", True)),       # version inconnue du catalogue
            ("Lot de 5 cartes Luffy OP09-119", (LUFFY, "low", True)),
            ("Lot OP09-119 et OP09-093", None),
            ("Luffy manga rare", None),
            ("Luffy OP99-119", None),
            ("Baggy OP05-100", None),                          # connue, sans prix
        ):
            with self.subTest(title):
                self.assertEqual(self.price(title), expected)

    def test_code_can_be_in_the_description(self):
        self.assertEqual(self.price("Carte Luffy", description="code op09-119")[0], LUFFY)

    def test_price_too_good_to_be_true(self):
        self.assertEqual(self.price("Teach OP09-093 manga", asked=60), (MANGA, "low", True))
        self.assertEqual(self.price("Teach OP09-093 manga", asked=900), (MANGA, "high", False))


class PipelineTests(BaseCase):
    def item(self, item_id, title, price):
        return VintedListing(
            item_id=item_id, title=title, price=price, currency="EUR", url=f"https://v.fr/{item_id}",
            photo_urls=[], seller_username="x", seller_review_count=50, seller_average_rating=4.9,
        )

    def collect(self, *items):
        scraper = mock.Mock(search_listings=mock.Mock(side_effect=[list(items), []]))
        with mock.patch.object(pipeline, "_vinted_scraper", scraper), \
                mock.patch.object(settings, "telegram_bot_token", "t"), \
                mock.patch.object(settings, "telegram_chat_id", "c"), \
                mock.patch.object(notifications, "send_telegram_message", return_value=True) as send:
            pipeline.run_vinted_check(self.db)
        rows = {r.external_id: r for r in self.db.query(Listing)}
        return rows, send

    def test_a_real_deal_is_scored_and_told_noise_is_dropped(self):
        rows, send = self.collect(
            self.item("1", "Carte One Piece Luffy OP09-119 SEC near mint", 5),
            self.item("2", "Luffy OP09-119 proxy", 3),
            self.item("3", "Luffy OP09-119 japonaise", 3),
            self.item("4", "Carte Pokémon Pikachu", 3),
            self.item("5", "Rebecca OP05-091 EN", 1.5),
            self.item("6", "Teach OP09-093 EN", 1.5),
        )
        self.assertEqual({k: r.status.value for k, r in rows.items()}, {
            "1": "notified", "2": "ignored", "3": "ignored", "4": "ignored", "5": "scored", "6": "ignored",
        })
        self.assertEqual(send.call_count, 1)
        self.assertIn("Monkey D. Luffy à 5,00 €", send.call_args.args[2])
        self.assertEqual(rows["1"].reference_price, 20.0)

    def test_dashboard_settings_rule_the_alerts(self):
        self.call("PUT", "/settings", json={"deal_score_threshold": 100})
        _, send = self.collect(self.item("1", "Carte One Piece Luffy OP09-119", 5))
        send.assert_not_called()

    def test_targeted_search_names_the_game(self):
        scraper = mock.Mock(search_listings=mock.Mock(return_value=[self.item("1", "Nami OP09-050", 2)]))
        with mock.patch.object(pipeline, "_vinted_scraper", scraper):
            found = pipeline.run_targeted_search(self.db, "Nami")
        self.assertEqual([r.external_id for r in found], ["1"])
        self.assertEqual(scraper.search_listings.call_args.kwargs["search_text"], "one piece Nami")


class WishlistTests(BaseCase):
    def test_favorite_from_the_catalog(self):
        def wished():
            return self.call("GET", "/catalog/search?q=OP09-119")[0]["wished"]

        card_id = self.call("GET", "/catalog/search?q=OP09-119")[0]["id"]
        self.call("POST", "/wishlist/many", json={"card_ids": [card_id]})
        self.assertTrue(wished())
        self.call("DELETE", f"/wishlist/cards/{card_id}", 204)
        self.call("DELETE", f"/wishlist/cards/{card_id}", 204)   # deux appuis : sans effet
        self.assertFalse(wished())
        self.assertEqual(self.call("GET", "/wishlist")["entries"], [])

    def wish(self, card_id, **fields):
        return self.call("POST", "/wishlist", 201, json={"card_id": card_id, **fields})

    def test_only_solid_evidence_matches(self):
        for card_id, title, expected in (
            (MANGA, "Teach manga OP09-093", True),
            (MANGA, "Teach OP09-093", False),
            (MANGA, "Teach alternative OP09-093", False),
            (MANGA, "Teach manga", False),
            (TEACH, "Teach OP09-093 SR", True),
            (TEACH, "Teach OP09-093 manga", False),
            (TEACH, "Teach OP09-093 proxy", False),
        ):
            with self.subTest(title):
                self.assertEqual(wishlist.title_matches(title, self.card(card_id)), expected)

    def test_offers_are_sorted_and_compared_to_the_ceiling(self):
        self.wish(LUFFY, max_price_eur=18)
        self.listing("Luffy OP09-119", 17, shipping_price=3)
        self.listing("Luffy op09 119 sec", 15)
        self.listing("Luffy OP09-119 vendue", 1, manual_status="hidden")
        entry = self.call("GET", "/wishlist")["entries"][0]
        self.assertEqual([o["total_eur"] for o in entry["offers"]], [15.0, 20.0])
        self.assertEqual(entry["good_offers_count"], 1)

    def test_getting_the_card_closes_the_search(self):
        self.wish(LUFFY)
        self.add(LUFFY)
        self.assertEqual(self.call("GET", "/wishlist")["entries"], [])

    def test_alert_is_sent_once_and_retried_when_it_fails(self):
        self.wish(LUFFY, max_price_eur=18)
        self.listing("Luffy OP09-119", 15)
        with mock.patch.object(wishlist, "notify", side_effect=[[], ["push"]]) as send:
            self.assertEqual([wishlist.send_alerts(self.db) for _ in range(3)], [0, 1, 0])
        alert = send.call_args.args[1]
        self.assertEqual((alert.title, alert.url), ("🎯 Monkey D. Luffy trouvée à 15,00 €", "https://v.fr/1"))
        self.assertEqual(alert.lines[1], "Ton maximum : 18,00 € (annonce hors port)")

    def test_deleting_a_search_with_alerts(self):
        entry = self.wish(LUFFY)
        self.db.add(WishlistAlert(entry_id=entry["id"], listing_id=self.listing("x", 1).id))
        self.db.commit()
        self.call("DELETE", f"/wishlist/{entry['id']}", 204)
        self.assertEqual(self.db.query(WishlistAlert).count(), 0)

    def test_hunt_rotates_even_when_the_search_fails(self):
        self.wish(LUFFY)
        self.wish(NAMI)
        broken = mock.Mock(side_effect=RuntimeError)
        for _ in range(2):
            with self.assertRaises(RuntimeError):
                wishlist.hunt_next(self.db, broken)
        self.assertEqual([c.args[1] for c in broken.call_args_list], ["one piece OP09-119", "one piece OP09-050"])
        self.assertEqual(self.db.query(WishlistEntry).filter(WishlistEntry.last_hunted_at.is_(None)).count(), 0)


class SwitchTests(BaseCase):
    def test_old_listings_are_hidden_once(self):
        old = self.listing("Carte Pokémon", 5)
        with mock.patch.object(database, "SessionLocal", return_value=mock.MagicMock(
                __enter__=lambda s: self.db, __exit__=lambda *a: None)):
            database._passer_a_one_piece()
            self.db.refresh(old)
            self.assertEqual(old.status, ListingStatus.IGNORED)
            new = self.listing("Luffy OP09-119", 5)
            database._passer_a_one_piece()
        self.db.refresh(new)
        self.assertEqual(new.status, ListingStatus.SCORED)
        self.assertEqual(self.db.get(AppSettings, "game").value, "one_piece")

    def test_radar_is_really_scheduled(self):
        """La tache etait creee en pause : le radar ne tournait jamais seul."""
        with mock.patch.object(scheduler, "SessionLocal", return_value=mock.MagicMock(
                __enter__=lambda s: self.db, __exit__=lambda *a: None)):
            scheduler.start_scheduler()
        self.addCleanup(scheduler.scheduler.shutdown, wait=False)
        self.assertIsNotNone(scheduler.scheduler.get_job("deal_check").next_run_time)
        self.call("PUT", "/settings", json={"check_interval_minutes": 45})
        self.assertEqual(scheduler.scheduler.get_job("deal_check").trigger.interval.seconds, 2700)

    def test_two_checks_never_overlap(self):
        with scheduler._check_lock, mock.patch.object(scheduler, "run_full_check") as run:
            self.assertFalse(scheduler.run_check())
        run.assert_not_called()


class RefusalTests(BaseCase):
    """Vinted refuse souvent les serveurs : l'app doit le dire, pas afficher
    « aucune annonce »."""

    PAGE = "https://www.vinted.fr/catalog/4875"

    def setUp(self):
        super().setUp()
        self.scraper = VintedScraper(request_delay_seconds=0)
        self.scraper._wait_for_slot = lambda: None
        self.robots = mock.patch.object(robots_compliance, "refusal", return_value=None).start()
        self.addCleanup(mock.patch.stopall)
        patcher = mock.patch.object(pipeline, "_vinted_scraper", self.scraper)
        patcher.start()

    def answer(self, status=200, text=""):
        self.scraper.session.get = mock.Mock(return_value=mock.Mock(status_code=status, text=text))

    def refused(self):
        with self.assertRaises(VintedUnavailable) as caught:
            self.scraper.search_listings("luffy")
        return caught.exception

    def test_each_reason_has_its_own_words(self):
        self.robots.return_value = "forbidden"
        self.assertEqual(self.refused().code, "forbidden")
        self.robots.return_value = "unreadable (HTTP 403)"
        self.assertIn("(HTTP 403)", str(self.refused()))
        self.assertEqual(self.refused().code, "refused")
        self.robots.return_value = None
        self.scraper.session.get = mock.Mock(side_effect=requests.ConnectionError)
        self.assertEqual(self.refused().code, "network")
        self.answer(500)
        self.assertEqual(self.refused().code, "http")
        self.answer(200, '<a href="/items/12-luffy">nouvelle mise en page</a>')
        self.assertEqual(self.refused().code, "changed")
        self.answer(200, "<p>Aucun article</p>")
        self.assertEqual(self.scraper.search_listings("luffy"), [])

    def test_a_blocked_radar_gives_up_at_once_instead_of_sleeping(self):
        self.answer(403)
        for _ in range(vinted_scraper.CONSECUTIVE_BLOCK_THRESHOLD):
            self.assertEqual(self.refused().code, "refused")
        calls = self.scraper.session.get.call_count
        with mock.patch.object(vinted_scraper.time, "sleep") as sleep:
            waiting = self.refused()
        sleep.assert_not_called()
        self.assertEqual((waiting.code, self.scraper.session.get.call_count), ("cooldown", calls))
        self.assertIn("30 min", str(waiting))

    def test_the_status_survives_and_the_hunt_waits(self):
        self.call("POST", "/wishlist", 201, json={"card_id": LUFFY})
        self.answer(403)
        pipeline.run_full_check(self.db)
        self.assertEqual(self.scraper.session.get.call_count, 1)
        status = self.call("GET", "/listings/status")
        self.assertEqual((status["ok"], status["code"], status["ok_at"]), (False, "refused", None))
        self.assertIn("HTTP 403", status["message"])
        wishes = self.call("GET", "/wishlist")
        self.assertEqual(wishes["radar"]["code"], "refused")
        self.assertIsNone(wishes["entries"][0]["last_hunted_at"])

    def test_a_good_pass_is_recorded(self):
        self.assertIsNone(self.call("GET", "/listings/status")["ok"])
        page = '<a href="/items/9-luffy" data-testid="product-item-id-9--overlay-link" title="Luffy OP09-119, 15.00 €, 16.45 €"></a>'
        self.answer(200, page)
        self.assertTrue(pipeline.run_vinted_check(self.db))
        status = radar_status.read(self.db)
        self.assertEqual((status["ok"], status["added"]), (True, 1))
        self.assertEqual(status["ok_at"], status["at"])
        self.answer(429)
        self.assertFalse(pipeline.run_vinted_check(self.db))
        after = radar_status.read(self.db)
        self.assertEqual((after["ok"], after["ok_at"]), (False, status["at"]))

    def test_a_targeted_search_tells_why_it_failed(self):
        self.answer(403)
        store = search_jobs.SearchJobStore()
        job = search_jobs.SearchJob("1", "luffy")
        with self.assertLogs(search_jobs.logger, "ERROR"):
            store._run(job, lambda j: pipeline.run_targeted_search(self.db, j.query))
        self.assertEqual(job.status, "error")
        self.assertIn("Vinted refuse les demandes du serveur", job.error)
