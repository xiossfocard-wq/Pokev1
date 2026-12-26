"""
Detection de langue des annonces.

Ce qui doit etre GARDE compte autant que ce qui doit etre ecarte : un filtre
trop zele fait disparaitre de vraies bonnes affaires francaises sans que l'on
sache pourquoi.
"""
import unittest

from app.core.language_filter import detect_language, looks_non_french


class TestAnnoncesEtrangeresEcartees(unittest.TestCase):
    def test_langue_reconnue(self):
        for titre, langue in (
            ("Luffy carte anglaise rare", "en"),
            ("Zoro english card", "en"),
            ("Luffy OP05-119 EN", "en"),
            ("Luffy (EN) OP05-119", "en"),
            ("Raikou holo eng swirl", "en"),
            ("Luffy original trading card - Near Mint", "en"),
            ("Nami version japonaise", "ja"),
            ("Luffy OP05-119 japanese", "ja"),
            ("Luffy OP05-119 JAP", "ja"),
            ("Shanks OP09-004 JPN Mint", "ja"),
            ("Shanks JP OP09-004", "ja"),
            ("Nami KOR promo", "ko"),
            ("One Piece Karte Luffy Einzelkarte Sammelkarte", "de"),
            ("Carta One Piece condizioni ottime", "it"),
            ("Luffy SR del set OP05", "it"),
            ("Zoro ITA OP01-025", "it"),
            ("Ace kaart graad 9.5", "nl"),
        ):
            with self.subTest(titre):
                verdict = detect_language(titre)
                self.assertTrue(looks_non_french(titre))
                self.assertEqual(verdict.language, langue)
                self.assertTrue(verdict.reasons)

    def test_alphabet_non_latin(self):
        for titre in ("モンキー・D・ルフィ 美品", "원피스 카드", "海贼王 卡片"):
            self.assertTrue(looks_non_french(titre), titre)

    def test_description_aussi_analysee(self):
        self.assertTrue(looks_non_french("Luffy", "État japonais, très bon état"))


class TestAnnoncesFrancaisesGardees(unittest.TestCase):
    def test_titres_ordinaires(self):
        for titre in (
            "Luffy OP09-119 très bon état",
            "Carte en très bon état de collection",
            "Carte EN très bon état de collection",
            "Lot DE 10 cartes One Piece neuves Fr",
            "One Piece Card Game OP09 Nami",
            "Barbe Noire Full Art OP09-093 – Near Mint – FR",
            "Luffy carte française VF original trading card",
            "carte enjpolie fictive",
            "One Piece",
            "",
        ):
            with self.subTest(titre):
                self.assertFalse(looks_non_french(titre))

    def test_entrees_vides(self):
        self.assertFalse(looks_non_french(None, "", None))


if __name__ == "__main__":
    unittest.main()
