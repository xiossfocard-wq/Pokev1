"""Code d'acces a la collection."""
import json
from unittest import mock

from app import scheduler
from app.config import settings
from app.core import access
from app.models import AppSettings
from tests.base import BaseCase


def code(value):
    return {"X-Access-Code": value}


class AccessTests(BaseCase):
    CODE = "grand line 77"

    def choose(self, value, expected=200, current=None):
        return self.call("PUT", "/access", expected, json={"code": value}, headers=code(current or ""))

    def test_server_code_protects_what_is_yours_but_not_the_radar(self):
        with mock.patch.object(settings, "access_code", "équipage 25"):
            self.assertEqual(self.call("GET", "/access")["managed_by"], "server")
            self.call("GET", "/collection", 401)
            self.call("GET", "/collection", 401, headers=code("faux"))
            body = self.call("GET", "/collection", headers=code("%C3%A9quipage%2025"))
            self.assertTrue(body["protected"])
            self.call("GET", "/health")
            self.call("GET", "/listings")
            self.choose("autre code", 409, "%C3%A9quipage%2025")

    def test_code_chosen_in_the_app(self):
        self.assertEqual(self.call("GET", "/access")["managed_by"], None)
        self.assertFalse(self.call("GET", "/collection")["protected"])
        self.choose("court", 422)
        self.assertEqual(self.choose(self.CODE)["managed_by"], "app")
        stored = json.dumps(self.db.get(AppSettings, "access_code").value)
        self.assertNotIn(self.CODE, stored)

        self.call("GET", "/collection", 401)
        self.call("GET", "/collection", headers=code("grand%20line%2077"))
        # Changer le code demande de connaitre l'actuel.
        self.choose("voleur 1234", 401)
        self.choose("nouveau 1234", 200, "grand%20line%2077")
        self.call("GET", "/collection", 401, headers=code("grand%20line%2077"))
        self.choose(None, 200, "nouveau%201234")
        self.call("GET", "/collection")

    def test_everything_that_changes_something_is_covered(self):
        listing = self.listing("Luffy OP09-119", 5)
        self.choose(self.CODE)
        for method, path, body in (
            ("PUT", "/settings", {"min_listing_price": 3}),
            ("POST", f"/listings/{listing.id}/correction", {"action": "hide"}),
            ("POST", "/listings/search?q=luffy", None),
            ("POST", "/check", {"text": "OP09-119"}),
            ("GET", "/alerts", None),
            ("POST", "/alerts/test", None),
            ("POST", "/old-app", {}),
            ("GET", "/catalog/explore", None),
            ("POST", "/admin/refilter", None),
            ("GET", "/admin/debug-vinted", None),
        ):
            with self.subTest(path):
                self.call(method, path, 401, json=body)
        # L'automate qui reveille le serveur n'a pas le code.
        with mock.patch.object(scheduler, "run_full_check"), mock.patch.object(scheduler, "SessionLocal"):
            self.call("POST", "/admin/run-check-now")

    def test_guessing_is_stopped_without_locking_the_owner_out(self):
        self.choose(self.CODE)
        self.call("GET", "/collection", headers=code("grand%20line%2077"))
        with mock.patch.object(access, "_derive", return_value="faux") as derive:
            for _ in range(access.MAX_FAILURES):
                self.call("GET", "/collection", 401, headers=code("essai"))
            tried = derive.call_count
            self.call("GET", "/collection", 429, headers=code("encore un"))
            self.assertEqual(derive.call_count, tried)
        self.call("GET", "/collection", headers=code("grand%20line%2077"))
        self.call("GET", "/collection", 401)   # sans code : a demander, pas a bloquer
        with mock.patch.object(access.time, "time", return_value=access.time.time() + access.FAILURE_WINDOW + 1):
            self.call("GET", "/collection", 401, headers=code("essai"))
