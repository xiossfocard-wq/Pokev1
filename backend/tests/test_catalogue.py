"""
Catalogue par set, scanner (codes lus par OCR ou par photo) et mise à jour
des prix d'un set.
"""
import os
import sys
import unittest
from unittest import mock

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base
from app.models import MarketCardPrice
from app.routers import catalogue
from app.scheduler import valeur_opecards_du_set
from app.services import scanner, sets


class Base_(unittest.TestCase):
    def setUp(self):
        moteur = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
        Base.metadata.create_all(moteur)
        self.db = sessionmaker(bind=moteur)()

    def tearDown(self):
        self.db.close()

    def carte(self, code, slug, prix, langue="fr", serie="Les Sept de la Mer d'Azur (OP-14)"):
        c = MarketCardPrice(card_code=code, name_slug=slug, display_name=slug.split("-")[0].title(),
                            price_eur=prix, language=langue, series_name=serie, source="opecards",
                            image_url=f"https://img.test/{code}-{slug}.png")
        self.db.add(c)
        self.db.commit()
        return c


class TestCodes(unittest.TestCase):
    def test_l_ocr_confond_o_et_0(self):
        self.assertEqual(scanner.codes_dans("Shanks 0P14-O27 R"), ["OP14-027"])
        self.assertEqual(scanner.codes_dans("op14 027"), ["OP14-027"])
        self.assertEqual(scanner.codes_dans("EB03-012 et ST10-001"), ["EB03-012", "ST10-001"])
        self.assertEqual(scanner.codes_dans("PRB02-005"), ["PRB02-005"])
        self.assertEqual(scanner.codes_dans("promo P-045"), ["P-045"])

    def test_pas_de_code_invente(self):
        self.assertEqual(scanner.codes_dans("PUISSANCE 9000 COUT 7"), [])
        self.assertEqual(scanner.codes_dans(""), [])


class TestScanner(Base_):
    def test_toutes_les_versions_d_un_code_francaises_d_abord(self):
        self.carte("OP14-027", "shanks-parallele-1", 16.0)
        self.carte("OP14-027", "shanks", 0.5, langue="en")
        self.carte("OP14-027", "shanks", 0.4)
        r = scanner.depuis_texte(self.db, "texte bruité 0P14-O27")
        self.assertEqual(r["code"], "OP14-027")
        self.assertEqual([(c["version"], c["language"]) for c in r["candidats"]],
                         [("ordinaire", "fr"), ("parallèle", "fr"), ("ordinaire", "en")])

    def test_le_premier_code_qui_existe(self):
        self.carte("OP14-027", "shanks", 0.4)
        r = scanner.depuis_texte(self.db, "OP99-999 puis OP14-027")
        self.assertEqual((r["code"], r["codes_lus"]), ("OP14-027", ["OP99-999", "OP14-027"]))

    def test_photo_lue_par_ia_la_version_probable(self):
        self.carte("OP14-027", "shanks", 0.4)
        self.carte("OP14-027", "shanks-parallele-1", 16.0)
        lu = {"code": "OP14-027", "nom": "Shanks", "langue": "français", "version": "parallèle", "confiance": "high"}
        with mock.patch.object(scanner, "lire_par_ia", return_value=lu):
            r = scanner.depuis_image(self.db, "data:image/jpeg;base64,AAAA")
        self.assertEqual([c["probable"] for c in r["candidats"]], [False, True])

    def test_photo_sans_cle(self):
        with mock.patch.object(scanner, "lecture_ia_disponible", return_value=False):
            with self.assertRaises(HTTPException) as e:
                catalogue.scanner_une_photo(catalogue.Photo(image="AAAA"), self.db)
        self.assertEqual(e.exception.status_code, 503)

    def test_image_trop_lourde(self):
        import base64
        enorme = base64.b64encode(b"x" * (scanner.TAILLE_MAX_IMAGE + 1)).decode()
        with self.assertRaises(ValueError):
            scanner._decoder_image(enorme)


class TestSets(Base_):
    def test_les_sets_et_leurs_cartes(self):
        self.carte("OP14-027", "shanks-parallele-1", 16.0)
        self.carte("OP14-001", "luffy", 2.0)
        self.carte("OP14-027", "shanks", 0.4)
        self.carte("OP09-001", "shanks", 6.0, serie="Les Nouveaux Empereurs (OP-09)")
        self.carte("OP01-120", "shanks", 24.0, langue="en", serie="Romance Dawn (OP-01)")
        liste = sets.liste_des_sets(self.db)
        self.assertEqual([s["code"] for s in liste], ["OP14", "OP09", "OP01"])
        op14 = liste[0]
        self.assertEqual((op14["nom"], op14["cartes"], op14["chiffrees"], op14["prix_min"], op14["prix_max"]),
                         ("Les Sept de la Mer d'Azur", 3, 3, 0.4, 16.0))
        self.assertTrue(op14["mise_a_jour_possible"])
        self.assertFalse(liste[2]["mise_a_jour_possible"])   # le jeu français commence à OP09
        detail = sets.cartes_du_set(self.db, "op14")
        self.assertEqual([(c["card_code"], c["version"]) for c in detail["liste"]],
                         [("OP14-001", "ordinaire"), ("OP14-027", "ordinaire"), ("OP14-027", "parallèle")])

    def test_set_inconnu(self):
        with self.assertRaises(HTTPException) as e:
            catalogue.un_set("OP99", self.db)
        self.assertEqual(e.exception.status_code, 404)


class TestMiseAJour(unittest.TestCase):
    def test_le_set_trouve_sa_valeur_dans_la_source(self):
        series = {"756": "OP14 - Les Sept de la Mer d'Azur", "745": "PRB02 - The Best Vol.2"}
        self.assertEqual(valeur_opecards_du_set("op14", series), "756")
        self.assertEqual(valeur_opecards_du_set("PRB02", series), "745")
        self.assertIsNone(valeur_opecards_du_set("OP01", series))

    def test_un_set_que_la_source_ne_publie_pas(self):
        with mock.patch("app.scheduler.lancer_prix_d_un_set", return_value="inconnu"):
            with self.assertRaises(HTTPException) as e:
                catalogue.mettre_a_jour_les_prix(set="OP01")
        self.assertEqual(e.exception.status_code, 404)


if __name__ == "__main__":
    unittest.main()
