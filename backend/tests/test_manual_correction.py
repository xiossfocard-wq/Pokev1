"""
Tests des corrections saisies a la main depuis le dashboard.

L'identification automatique se trompe parfois : titres ecrits librement,
version non precisee. Le point CRUCIAL teste ici : une correction doit
survivre aux repassages automatiques. Si le cycle suivant reecrivait
par-dessus, l'utilisateur aurait travaille pour rien, et ne ferait plus
confiance a la fonction.
"""
import unittest

from fastapi import HTTPException

from app.models import Listing, ListingStatus, SourcePlatform
from app.pipeline import _score_listing, refilter_listings, rescore_unpriced_listings
from app.routers.listings import correct_listing, _not_hidden_by_user
from app.schemas import ListingCorrection
from tests.base import BaseCase


class TestCorrectionManuelle(BaseCase):
    def setUp(self):
        super().setUp()
        # « SP » : version que le catalogue ne connait pas pour ce code. Le
        # prix de la carte normale est affiche, mais signale comme douteux.
        self.annonce = self.listing("Teach OP09-093 SP", 2.0, seller_reliability_score=50.0)
        _score_listing(self.db, self.annonce, skip_vision=True)

    def corriger(self, action, price=None):
        return correct_listing(
            self.annonce.id, ListingCorrection(action=action, price=price), self.db
        )

    # -- l'automatique hesite, point de depart ----------------------------

    def test_point_de_depart_le_prix_automatique_est_douteux(self):
        self.assertEqual(self.annonce.reference_price, 4.0)
        self.assertTrue(self.annonce.price_detail["uncertain"])

    # -- "ce n'est pas la bonne carte" -----------------------------------

    def test_mauvaise_carte_efface_le_prix(self):
        resultat = self.corriger("wrong_card")
        self.assertIsNone(resultat.reference_price)
        self.assertIsNone(resultat.margin_net)
        self.assertEqual(resultat.manual_status, "wrong_card")
        self.assertIsNotNone(resultat.manual_reviewed_at)

    def test_mauvaise_carte_survit_au_repassage_automatique(self):
        """Le test le plus important du fichier : sans ca, la correction
        serait effacee au cycle suivant."""
        self.corriger("wrong_card")

        rescore_unpriced_listings(self.db, limit=50, include_uncertain=True)

        self.db.refresh(self.annonce)
        self.assertIsNone(self.annonce.reference_price,
                          "le prix rejete ne doit jamais revenir tout seul")
        self.assertEqual(self.annonce.manual_status, "wrong_card")

    # -- "voici le vrai prix" --------------------------------------------

    def test_prix_saisi_a_la_main_fait_autorite(self):
        resultat = self.corriger("set_price", price=250.0)
        self.assertEqual(resultat.reference_price, 250.0)
        self.assertEqual(resultat.price_match_confidence, "manual")
        self.assertFalse(resultat.price_detail["uncertain"])

    def test_prix_saisi_compte_pleinement_dans_le_score(self):
        """Un prix verifie par un humain est le plus fiable qui soit : il ne
        doit pas subir le plafond des prix douteux."""
        resultat = self.corriger("set_price", price=250.0)
        self.assertIsNotNone(resultat.margin_net)
        self.assertGreater(resultat.deal_score, 60.0)

    def test_prix_saisi_survit_au_repassage(self):
        self.corriger("set_price", price=250.0)
        rescore_unpriced_listings(self.db, limit=50, include_uncertain=True)
        self.db.refresh(self.annonce)
        self.assertEqual(self.annonce.reference_price, 250.0)

    def test_prix_invalide_refuse(self):
        for prix in (None, 0, -5):
            with self.subTest(prix=prix):
                with self.assertRaises(HTTPException) as ctx:
                    self.corriger("set_price", price=prix)
                self.assertEqual(ctx.exception.status_code, 400)

    # -- masquer ----------------------------------------------------------

    def test_masquer_retire_l_annonce_des_listes(self):
        self.corriger("hide")
        visibles = self.db.query(Listing).filter(_not_hidden_by_user()).all()
        self.assertEqual(visibles, [])

    # -- revenir en arriere ----------------------------------------------

    def test_reset_rend_la_main_a_l_automatique(self):
        self.corriger("wrong_card")
        resultat = self.corriger("reset")
        self.assertIsNone(resultat.manual_status)
        self.assertIsNone(resultat.manual_reviewed_at)
        self.assertEqual(resultat.reference_price, 4.0)

    # -- garde-fous --------------------------------------------------------

    def test_action_inconnue_refusee(self):
        with self.assertRaises(HTTPException) as ctx:
            self.corriger("supprime_tout")
        self.assertEqual(ctx.exception.status_code, 400)

    def test_annonce_inexistante(self):
        with self.assertRaises(HTTPException) as ctx:
            correct_listing(999999, ListingCorrection(action="hide"), self.db)
        self.assertEqual(ctx.exception.status_code, 404)

    def test_le_filtre_de_langue_respecte_l_utilisateur(self):
        """Si l'utilisateur a examine une annonce et l'a gardee, le filtre
        automatique n'a pas a la faire disparaitre derriere son dos."""
        etrangere = Listing(
            source=SourcePlatform.VINTED, external_id="de-1",
            title="One Piece Karte Luffy Einzelkarte", description="",
            url="https://www.vinted.fr/items/de-1-carte", price=9.0,
            shipping_price=0.0, currency="EUR", photo_urls=[],
        )
        self.db.add(etrangere)
        self.db.commit()

        correct_listing(etrangere.id, ListingCorrection(action="set_price", price=40.0), self.db)
        refilter_listings(self.db)

        self.db.refresh(etrangere)
        self.assertNotEqual(etrangere.status, ListingStatus.IGNORED)


if __name__ == "__main__":
    unittest.main()
