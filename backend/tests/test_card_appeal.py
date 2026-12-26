import unittest

from app.scoring.card_appeal import MAX_BONUS, detect_card_appeal


class TestCardAppeal(unittest.TestCase):
    def test_version_then_rarity_then_character(self):
        for title, tier, bonus in (
            ("Teach OP09-093 manga", "Manga", 30),
            ("Rebecca SP", "SP", 22),
            ("Rebecca alternative", "Alternative", 16),
            ("Rebecca SEC", "Secrète", 12),
            ("Luffy SEC", "Secrète", 18),
            ("Luffy OP01-001", None, 6),
            ("Rebecca commune", None, 0),
            ("", None, 0),
        ):
            with self.subTest(title):
                self.assertEqual(detect_card_appeal(title), {"rarity_tier": tier, "appeal_bonus": bonus})

    def test_bonus_is_capped(self):
        self.assertEqual(detect_card_appeal("Luffy manga SEC")["appeal_bonus"], MAX_BONUS)


if __name__ == "__main__":
    unittest.main()
