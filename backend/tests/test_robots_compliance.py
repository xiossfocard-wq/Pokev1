import sys
import os
import unittest
from unittest.mock import patch

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from app.core import robots_compliance as rc


FAKE_ROBOTS_TXT = """
User-agent: *
Disallow: /cgu.php
Disallow: /admin/
Allow: /search
"""


class TestRobotsCompliance(unittest.TestCase):
    def setUp(self):
        rc.reset_cache_for_tests()

    def test_allowed_path(self):
        with patch.object(rc, "_fetch_robots_txt", return_value=(FAKE_ROBOTS_TXT, None)):
            self.assertTrue(rc.is_allowed("https://example.test/search?q=luffy"))

    def test_disallowed_path(self):
        with patch.object(rc, "_fetch_robots_txt", return_value=(FAKE_ROBOTS_TXT, None)):
            self.assertFalse(rc.is_allowed("https://example.test/cgu.php"))

    def test_disallowed_prefix(self):
        with patch.object(rc, "_fetch_robots_txt", return_value=(FAKE_ROBOTS_TXT, None)):
            self.assertFalse(rc.is_allowed("https://example.test/admin/anything"))

    def test_missing_robots_txt_means_no_restriction(self):
        with patch.object(rc, "_fetch_robots_txt", return_value=("", None)):
            self.assertTrue(rc.is_allowed("https://example.test/anything"))

    def test_network_failure_refuses_by_caution(self):
        with patch.object(rc, "_fetch_robots_txt", return_value=(None, "HTTP 503")):
            self.assertFalse(rc.is_allowed("https://example.test/search"))

    def test_forbidden_and_unreadable_are_told_apart(self):
        with patch.object(rc, "_fetch_robots_txt", return_value=(FAKE_ROBOTS_TXT, None)):
            self.assertIsNone(rc.refusal("https://example.test/search"))
            self.assertEqual(rc.refusal("https://example.test/admin/x"), "forbidden")
        with patch.object(rc, "_fetch_robots_txt", return_value=(None, "HTTP 503")):
            self.assertEqual(rc.refusal("https://autre.test/search"), "unreadable (HTTP 503)")

    def test_a_failure_is_retried_much_sooner(self):
        """Une panne d'une seconde coupait le radar pour six heures."""
        now = rc.time.time()
        with patch.object(rc, "_fetch_robots_txt", side_effect=[(None, "HTTP 503"), ("", None)]) as fetch, \
                patch.object(rc.time, "time") as clock:
            for minutes, allowed, calls in ((0, False, 1), (5, False, 1), (11, True, 2), (300, True, 2)):
                clock.return_value = now + minutes * 60
                with self.subTest(minutes):
                    self.assertEqual(rc.is_allowed("https://example.test/search"), allowed)
                    self.assertEqual(fetch.call_count, calls)

    def test_result_is_cached_per_host(self):
        with patch.object(rc, "_fetch_robots_txt", return_value=(FAKE_ROBOTS_TXT, None)) as mocked:
            rc.is_allowed("https://example.test/search")
            rc.is_allowed("https://example.test/search?other=1")
            self.assertEqual(mocked.call_count, 1)


if __name__ == "__main__":
    unittest.main()
