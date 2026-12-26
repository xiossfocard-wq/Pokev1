"""
Tests des deux garde-fous demandes apres consultation du dashboard reel :

1. Masquer les annonces a tres bas prix. Une carte a 1 EUR annoncee avec
   "+63 EUR de marge" n'est pas une bonne affaire : c'est un lot, une carte
   abimee, ou un titre qui a trompe le rapprochement.

2. Ne pas laisser une marge calculee sur un prix DOUTEUX piloter le score.
   Sinon ce sont les rapprochements les plus fragiles qui trustent le haut
   du classement — exactement l'inverse de ce qu'on veut d'un radar.
"""
import unittest

from app.models import AppSettings, Listing
from app.pipeline import _score_listing
from app.routers.listings import _min_price_filter
from tests.base import BaseCase


class TestPrixMinimum(BaseCase):
    def setUp(self):
        super().setUp()
        self.listing("Luffy", 0.50)
        self.listing("Luffy", 1.00)
        self.listing("Luffy", 1.50)
        self.listing("Luffy", 25.00)

    def visibles(self):
        return sorted(
            l.price for l in self.db.query(Listing).filter(_min_price_filter(self.db)).all()
        )

    def test_seuil_par_defaut_masque_les_cartes_a_1_euro(self):
        self.assertEqual(self.visibles(), [1.50, 25.00])

    def test_seuil_reglable_depuis_le_dashboard(self):
        self.db.add(AppSettings(key="min_listing_price", value=5.0))
        self.db.commit()
        self.assertEqual(self.visibles(), [25.00])

    def test_seuil_a_zero_montre_tout(self):
        self.db.add(AppSettings(key="min_listing_price", value=0.0))
        self.db.commit()
        self.assertEqual(self.visibles(), [0.50, 1.00, 1.50, 25.00])


class TestMargeDouteuseExclueDuScore(BaseCase):
    def noter(self, titre, prix, vendeur=50.0):
        listing = self.listing(titre, prix, seller_reliability_score=vendeur)
        _score_listing(self.db, listing, skip_vision=True)
        return listing

    def test_prix_incertain_affiche_mais_sans_effet_sur_le_score(self):
        """Une manga a 60 euros au lieu de 1 800 : contrefacon probable, pas
        l'affaire du siecle. Le score reste sous le seuil d'alerte, meme avec
        un excellent vendeur."""
        listing = self.noter("Teach manga OP09-093 neuve mint", 60.0, vendeur=100.0)
        self.assertEqual(listing.price_match_confidence, "low")
        self.assertTrue(listing.price_detail["uncertain"])
        self.assertIsNotNone(listing.margin_net, "la marge reste visible")
        self.assertLessEqual(listing.deal_score, 60.0)

    def test_l_ordre_entre_annonces_douteuses_est_conserve(self):
        bonne = self.noter("Teach manga OP09-093 neuve mint", 60.0, vendeur=100.0)
        mauvaise = self.noter("Teach manga OP09-093 abimée pliée", 60.0, vendeur=10.0)
        self.assertGreater(bonne.deal_score, mauvaise.deal_score)

    def test_prix_fiable_compte_dans_le_score(self):
        listing = self.noter("Luffy OP09-119 SEC", 5.0)
        self.assertEqual(listing.price_match_confidence, "high")
        self.assertFalse(listing.price_detail["uncertain"])
        self.assertGreater(listing.deal_score, 80)


if __name__ == "__main__":
    unittest.main()
