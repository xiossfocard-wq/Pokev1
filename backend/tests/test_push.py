"""Alertes sur le telephone, et alertes de prix sur les cartes cherchees."""
import base64
import json
import os
from unittest import mock

import http_ece
import requests
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec
from py_vapid import Vapid02

from app import notifications, scheduler
from app.config import settings
from app.models import PushSubscription, WishlistEntry
from app.notifications import Alert, push
from app.services import wishlist
from tests.base import LUFFY, NAMI, SHANKS, TEACH, BaseCase


class Phone:
    """Un navigateur abonne : il a sa cle, et sait lire ce qu'il recoit."""
    ENDPOINT = "https://fcm.googleapis.com/fcm/send/abc"

    def __init__(self):
        self.key, self.auth = ec.generate_private_key(ec.SECP256R1()), os.urandom(16)

    @staticmethod
    def b64(raw):
        return base64.urlsafe_b64encode(raw).decode().rstrip("=")

    def registration(self, **fields):
        public = self.key.public_key().public_bytes(
            serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint
        )
        return {"endpoint": self.ENDPOINT, "p256dh": self.b64(public), "auth": self.b64(self.auth), "label": "Xiaomi", **fields}

    def read(self, call):
        return json.loads(http_ece.decrypt(
            call.kwargs["data"], private_key=self.key, auth_secret=self.auth, version="aes128gcm"
        ))


class PushTests(BaseCase):
    def setUp(self):
        super().setUp()
        self.phone = Phone()

    def register(self, expected=201, **fields):
        return self.call("POST", "/alerts/devices", expected, json=self.phone.registration(**fields))

    def relay(self, *statuses):
        answers = [
            mock.Mock(status_code=s, reason="", text="") if isinstance(s, int) else s for s in statuses
        ]
        return mock.patch.object(requests, "post", side_effect=answers)

    def test_an_alert_reaches_the_phone_encrypted_and_signed(self):
        self.assertFalse(self.call("GET", "/wishlist")["alerts_enabled"])
        self.register()
        self.assertTrue(self.call("GET", "/wishlist")["alerts_enabled"])
        with self.relay(201) as post:
            self.assertEqual(self.call("POST", "/alerts/test"), {"sent": ["push"]})
        self.assertEqual(post.call_args.args[0], Phone.ENDPOINT)
        message = self.phone.read(post.call_args)
        self.assertEqual((message["title"], message["url"]), ("🏴‍☠️ Les alertes marchent", "/settings"))

        headers = {k.lower(): v for k, v in post.call_args.kwargs["headers"].items()}
        self.assertTrue(Vapid02.verify(headers["authorization"]))
        self.assertIn(self.call("GET", "/alerts")["public_key"], headers["authorization"])
        claims = headers["authorization"].split("t=")[1].split(",")[0].split(".")[1]
        claims = json.loads(base64.urlsafe_b64decode(claims + "=="))
        self.assertEqual((claims["aud"], claims["sub"]), ("https://fcm.googleapis.com", settings.push_contact))
        self.assertNotIn(b"alertes", post.call_args.kwargs["data"])

    def test_devices_are_listed_once_and_can_be_removed(self):
        self.register()
        again = self.register(label="Mon téléphone")
        listed = self.call("GET", "/alerts")["devices"]
        self.assertEqual([(d["id"], d["label"]) for d in listed], [(again["id"], "Mon téléphone")])
        self.assertNotIn("endpoint", listed[0])
        self.call("DELETE", f"/alerts/devices/{again['id']}", 204)
        self.assertEqual(self.call("GET", "/alerts")["devices"], [])

    def test_only_known_relays_are_accepted(self):
        for endpoint in (
            "https://exemple.fr/x", "http://fcm.googleapis.com/x", "https://fcm.googleapis.com.exemple.fr/x",
            "https://127.0.0.1/x", "https://x@evil.fr/fcm.googleapis.com",
        ):
            with self.subTest(endpoint):
                self.register(400, endpoint=endpoint)
        for endpoint in (
            "https://updates.push.services.mozilla.com/wpush/v2/x", "https://web.push.apple.com/x",
            "https://wns2-par02p.notify.windows.com/w/?token=x",
        ):
            with self.subTest(endpoint):
                self.register(endpoint=endpoint)

    def test_a_dead_subscription_is_forgotten_a_passing_failure_is_not(self):
        self.register()
        for answer, left in ((500, 1), (requests.ConnectionError(), 1), (410, 0)):
            with self.relay(answer):
                self.assertEqual(push.send(self.db, "t", "b"), 0)
            self.assertEqual(self.db.query(PushSubscription).count(), left)

    def test_server_keys_never_change_nor_leak(self):
        first = self.call("GET", "/alerts")["public_key"]
        self.assertEqual(self.call("GET", "/alerts")["public_key"], first)
        private = push.keys(self.db)["private"]
        self.assertNotIn(private, json.dumps(self.call("GET", "/alerts")) + json.dumps(self.call("GET", "/settings")))

    def test_old_devices_give_way(self):
        with mock.patch.object(push, "MAX_DEVICES", 2):
            for number in range(3):
                self.register(endpoint=f"{Phone.ENDPOINT}{number}")
        self.assertEqual(
            sorted(d.endpoint[-1] for d in self.db.query(PushSubscription)), ["1", "2"]
        )

    def test_every_channel_gets_the_same_alert_safely(self):
        with mock.patch.multiple(
            settings, telegram_bot_token="t", telegram_chat_id="c", smtp_host="s", notification_email_to="moi",
        ), mock.patch.object(notifications, "send_telegram_message", return_value=True) as telegram, \
                mock.patch.object(notifications, "send_email_notification", return_value=False) as email:
            sent = notifications.notify(self.db, Alert("Luffy <3", ["5 €", "a & b"], "https://v.fr/1"))
        self.assertEqual(sent, ["telegram"])
        self.assertIn("<b>Luffy &lt;3</b>\n\n5 €\na &amp; b\n\nhttps://v.fr/1", telegram.call_args.args[2])
        self.assertEqual(email.call_args.kwargs["subject"], "Luffy <3")


class PriceAlertTests(BaseCase):
    def wish(self, card_id, **fields):
        return self.call("POST", "/wishlist", 201, json={"card_id": card_id, **fields})

    def price(self, card_id, value, avg30=None):
        card = self.card(card_id)
        card.price_eur = value
        if avg30:
            card.avg30_eur = avg30
        self.db.commit()

    def alerts(self, sent=True):
        with mock.patch.object(wishlist, "notify", return_value=["push"] if sent else []) as notify:
            count = wishlist.send_price_alerts(self.db)
        return count, notify.call_args.args[1] if notify.called else None

    def test_told_once_when_the_price_gets_under_your_maximum(self):
        self.wish(LUFFY, max_price_eur=15)
        self.assertEqual(self.alerts()[0], 0)
        self.price(LUFFY, 14)
        self.assertEqual(self.alerts(sent=False)[0], 0)   # non partie : on reessaie
        count, alert = self.alerts()
        self.assertEqual((count, alert.url), (1, "/recherche"))
        self.assertIn("14,00 € (ton maximum 15,00 €)", alert.lines[0])
        for price, expected in ((13.5, 0), (12.5, 1), (16, 0), (14.5, 1)):
            self.price(LUFFY, price)
            with self.subTest(price):
                self.assertEqual(self.alerts()[0], expected)

    def test_without_a_maximum_only_a_real_drop_counts(self):
        self.wish(LUFFY)
        for price, avg30, expected in ((18, 20, 0), (15, 20, 1), (0.2, 0.4, 0)):
            self.price(LUFFY, price, avg30)
            with self.subTest(price):
                self.assertEqual(self.alerts()[0], expected)

    def test_a_maximum_above_todays_price_is_not_news(self):
        entry = self.wish(LUFFY, max_price_eur=25)
        self.assertEqual(self.alerts()[0], 0)
        self.call("PATCH", f"/wishlist/{entry['id']}", json={"max_price_eur": 30})
        self.assertEqual(self.alerts()[0], 0)
        self.price(LUFFY, 17)
        self.assertEqual(self.alerts()[0], 1)

    def test_several_cards_make_one_message(self):
        for card_id in (LUFFY, TEACH):
            self.wish(card_id, max_price_eur=1)
            self.price(card_id, 0.5)
        count, alert = self.alerts()
        self.assertEqual((count, alert.title), (2, "🎯 2 cartes cherchées sont au bon prix"))

    def test_daily_sync_sends_them(self):
        db = mock.MagicMock()
        with mock.patch.object(scheduler, "SessionLocal", return_value=db), \
                mock.patch.object(scheduler, "run_catalog_sync", return_value={"prices": 3}), \
                mock.patch.object(scheduler, "record_value"), \
                mock.patch.object(scheduler, "send_value_alerts") as value, \
                mock.patch.object(scheduler, "send_price_alerts") as price:
            scheduler.catalog_job()
        value.assert_called_once_with(db)
        price.assert_called_once_with(db)

    def test_many_wishes_at_once(self):
        self.wish(LUFFY, max_price_eur=3)
        body = {"card_ids": [LUFFY, NAMI, SHANKS, "inconnue"]}
        self.assertEqual(self.call("POST", "/wishlist/many", json=body), {"added": 2})
        self.assertEqual(self.db.query(WishlistEntry).filter_by(card_id=LUFFY).one().max_price_eur, 3)
        self.call("POST", "/wishlist/many", 422, json={"card_ids": []})
