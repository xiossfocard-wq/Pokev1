"""Collection, ventes, sauvegarde, import et valeur dans le temps."""
from datetime import datetime
from unittest import mock

from app.models import AppSettings, CollectionItem, CollectionValue
from app.services import movers
from app.services.catalog import PRICES_KEY
from tests.base import LUFFY, LUFFY_05, MANGA, NAMI, NAMI_ALT, SHANKS, TEACH, BaseCase


class CollectionTests(BaseCase):
    def summary(self):
        return self.call("GET", "/collection")["summary"]

    def test_identical_copies_are_grouped_others_are_not(self):
        self.add(TEACH, purchase_price_eur=3)
        self.add(TEACH, purchase_price_eur=3, quantity=2)
        self.add(TEACH, purchase_price_eur=5)
        self.add(TEACH, purchase_price_eur=3, condition="GD")
        items = self.call("GET", "/collection")["items"]
        self.assertEqual(sorted(i["quantity"] for i in items), [1, 1, 3])

    def test_value_uses_condition_edition_and_manual_value(self):
        self.assertEqual(self.add(LUFFY, condition="GD")["unit_value_eur"], 14.0)
        self.assertEqual(self.add(LUFFY, language="jp")["unit_value_eur"], 5.0)
        self.assertEqual(self.add(TEACH, language="jp")["unit_value_eur"], 4.0)
        self.assertEqual(self.add(SHANKS, manual_value_eur=80)["unit_value_eur"], 80.0)
        self.assertEqual(self.summary()["total_value_eur"], 103.0)

    def test_gain_ignores_cards_without_purchase_price(self):
        self.add(LUFFY, purchase_price_eur=15)
        self.add(MANGA)
        summary = self.summary()
        self.assertEqual((summary["invested_eur"], summary["gain_eur"]), (15.0, 5.0))

    def test_card_without_price_is_counted_not_hidden(self):
        self.add("en-OP05-100", quantity=2)
        self.assertEqual(self.summary()["unpriced_count"], 2)

    def test_quick_add_then_undo(self):
        for delta, expected in ((1, 1), (1, 2), (-1, 1), (-1, 0), (-1, 0)):
            body = self.call("POST", "/collection/quick", json={"card_id": LUFFY, "delta": delta})
            self.assertEqual(body["owned"], expected)

    def test_patch_changes_only_what_is_sent_and_null_clears_a_price(self):
        item = self.add(LUFFY, purchase_price_eur=15, notes="brocante")
        body = self.call("PATCH", f"/collection/{item['id']}", json={"purchase_price_eur": None, "for_sale": True})
        self.assertIsNone(body["purchase_price_eur"])
        self.assertTrue(body["for_sale"])
        self.assertEqual((body["notes"], body["condition"]), ("brocante", "NM"))

    def test_bad_input_is_refused(self):
        self.call("POST", "/collection", 404, json={"card_id": "inconnue"})
        for bad in ({"quantity": 0}, {"condition": "XX"}, {"purchase_price_eur": -1}):
            self.call("POST", "/collection", 422, json={"card_id": LUFFY, **bad})

    def test_selling_reduces_stock_and_counts_profit(self):
        item = self.add(LUFFY, quantity=2, purchase_price_eur=10)
        path = f"/collection/{item['id']}/sell"
        self.call("POST", path, 400, json={"quantity": 3, "unit_price_eur": 20})
        sale = self.call("POST", path, 201, json={"unit_price_eur": 20, "fees_eur": 5})
        self.assertEqual(sale["profit_eur"], 5.0)
        self.assertEqual(self.summary()["cards_count"], 1)
        self.call("POST", path, 201, json={"unit_price_eur": 9})
        sales = self.call("GET", "/collection/sales")
        self.assertEqual((sales["revenue_eur"], sales["profit_eur"]), (24.0, 4.0))

        self.call("DELETE", f"/collection/sales/{sale['id']}", 204)
        items = self.call("GET", "/collection")["items"]
        self.assertEqual([(i["quantity"], i["purchase_price_eur"]) for i in items], [(1, 10.0)])

    def test_sale_kit_is_ready_to_paste(self):
        item = self.add(MANGA, condition="EX")
        kit = self.call("GET", f"/collection/{item['id']}/sale-kit")
        self.assertEqual(kit["title"], "Carte One Piece Marshall D. Teach OP09-093 Manga EX FR")
        self.assertIn("État : Excellent (EX)", kit["description"])
        self.assertEqual([p["speed"] for p in kit["prices"]], ["rapide", "marche", "patient"])
        self.assertEqual(kit["reference_eur"], 1530.0)

    def test_value_is_recorded_once_a_day_and_follows_changes(self):
        self.assertEqual(self.call("GET", "/collection")["history"], [])
        self.db.add(CollectionValue(day="2026-01-01", value_eur=7, cards_count=1))
        self.add(LUFFY)
        self.call("GET", "/collection")
        self.add(TEACH)
        history = self.call("GET", "/collection")["history"]
        today = datetime.utcnow().date().isoformat()
        self.assertEqual(
            [(h["day"], h["value_eur"]) for h in history], [("2026-01-01", 7.0), (today, 24.0)]
        )


class ImportTests(BaseCase):
    def preview(self, text):
        return self.call("POST", "/collection/import/preview", json={"csv": text})["rows"]

    def brief(self, text):
        return [(r["status"], r["card_id"], r["quantity"]) for r in self.preview(text)]

    def test_own_backup_comes_back_identical(self):
        self.add(LUFFY, purchase_price_eur=15.5, notes='note ; avec "pièges"\nsur 2 lignes')
        self.add(MANGA, manual_value_eur=2000)
        item = self.add(LUFFY_05, quantity=2, condition="LP", language="en")
        self.call("PATCH", f"/collection/{item['id']}", json={"for_sale": True, "asking_price_eur": 99})
        exported = self.api.get("/api/collection/export.csv").content.decode("utf-8")
        before = self.call("GET", "/collection")["items"]
        self.db.query(CollectionItem).delete()
        self.db.commit()
        rows = self.preview(exported)
        self.assertEqual({r["status"] for r in rows}, {"ok"})
        self.assertEqual(self.call("POST", "/collection/import", json={"rows": rows}), {"added": 4})
        clean = lambda items: sorted(  # noqa: E731
            ({k: v for k, v in i.items() if k not in ("id", "created_at")} for i in items),
            key=lambda i: i["card"]["id"],
        )
        self.assertEqual(clean(before), clean(self.call("GET", "/collection")["items"]))

    def test_english_export_with_other_column_names(self):
        rows = self.preview(
            "Card Number,Card Name,Rarity,Variant,Qty,Condition,Language,Price Paid\n"
            'OP09-119,Monkey.D.Luffy,SEC,Normal,2,Near Mint,French,"12.50"\n'
            "OP09-093,Marshall.D.Teach,SR,Manga Art,1,Lightly Played,Japanese,\n"
        )
        self.assertEqual(
            [(r["status"], r["card_id"], r["quantity"], r["condition"], r["language"], r["purchase_price_eur"])
             for r in rows],
            [("ok", LUFFY, 2, "NM", "fr", 12.5), ("ok", MANGA, 1, "LP", "jp", None)],
        )

    def test_set_and_number_in_two_columns(self):
        self.assertEqual(
            self.brief("Extension;Numéro;Nom;Quantité\nOP09;119;Luffy;3\n"), [("ok", LUFFY, 3)]
        )

    def test_plain_text_one_card_per_line(self):
        self.assertEqual(self.brief("OP09-119 x2\n3x op09 069\nop9-050 alt\n"), [
            ("ok", LUFFY, 2), ("ok", "OP09-069", 3), ("ok", NAMI_ALT, 1),
        ])

    def test_doubtful_lines_come_with_choices(self):
        rows = self.preview("code,nom\nOP09-093,Teach\nOP99-001,Bidon\n,Nami\n")
        self.assertEqual([r["status"] for r in rows], ["check", "unknown", "unknown"])
        self.assertEqual((rows[0]["card_id"], set(rows[0]["options"])), (TEACH, {TEACH, "OP09-093_p1", MANGA}))
        self.assertIn(NAMI, rows[2]["options"])

    def test_a_version_called_normal_needs_no_check(self):
        rows = self.preview("code,nom,variant\nOP09-093,Teach,Normal\n")
        self.assertEqual((rows[0]["status"], rows[0]["card_id"]), ("ok", "OP09-093"))

    def test_file_price_reveals_the_version(self):
        rows = self.preview("code,market price\nOP09-093,1750\nOP09-093,3.80\n")
        self.assertEqual([(r["status"], r["card_id"]) for r in rows], [("check", MANGA), ("ok", TEACH)])

    def test_english_only_set_is_never_french(self):
        self.assertEqual(self.preview("code,langue\nOP05-091,FR\n")[0]["language"], "en")

    def test_import_adds_to_existing_copies_and_closes_searches(self):
        self.add(LUFFY)
        self.call("POST", "/wishlist", 201, json={"card_id": TEACH})
        rows = [{"card_id": LUFFY, "quantity": 2}, {"card_id": LUFFY, "quantity": 1}, {"card_id": TEACH}]
        self.assertEqual(self.call("POST", "/collection/import", json={"rows": rows}), {"added": 4})
        items = self.call("GET", "/collection")["items"]
        self.assertEqual(sorted(i["quantity"] for i in items), [1, 4])
        self.assertEqual(self.call("GET", "/wishlist")["entries"], [])

    def test_unreadable_files_are_refused_clearly(self):
        for text in (" ", "\n\n"):
            self.call("POST", "/collection/import/preview", 400, json={"csv": text})
        self.assertEqual(self.brief("a;b\n1;2"), [("unknown", None, 1), ("unknown", None, 1)])


class ValueAlertTests(BaseCase):
    def reprice(self, card_id, price):
        self.card(card_id).price_eur = price
        self.db.commit()

    def alerts(self, sent=True):
        with mock.patch.object(movers, "notify", return_value=["push"] if sent else []) as notify:
            return movers.send_value_alerts(self.db), notify

    def test_strong_moves_are_told_once_and_retried_when_not_sent(self):
        self.add(LUFFY)
        self.add(TEACH)
        self.assertEqual(self.alerts()[0], 0)       # premier passage : depart
        self.reprice(LUFFY, 30.0)
        self.reprice(TEACH, 7.0)                    # +75 %, mais 3 euros
        self.assertEqual(self.alerts(sent=False)[0], 0)
        count, notify = self.alerts()
        self.assertEqual(count, 1)
        alert = notify.call_args.args[1]
        self.assertEqual(alert.title, "📈 Monkey D. Luffy monte à 30,00 €")
        self.assertIn("20,00 € puis 30,00 € (+50 %)", alert.lines[0])
        self.assertEqual(self.alerts()[0], 0)
        self.reprice(LUFFY, 22.0)
        self.assertEqual(self.alerts()[0], 1)

    def test_a_card_matched_to_another_product_did_not_move(self):
        self.add(NAMI)
        self.alerts()
        # Le rapprochement est corrige : la carte change de fiche Cardmarket.
        self.card(NAMI).product_id = 1
        self.db.get(AppSettings, PRICES_KEY).value = "2020-01-01T00:00:00"
        self.db.commit()
        self.site.set_price(101, 60.0)
        self.site.set_price(102, 90.0)
        self.sync()
        self.db.expire_all()
        self.assertEqual(self.card(NAMI).price_eur, 60.0)
        self.assertEqual(self.alerts()[0], 0)

    def test_threshold_is_a_setting(self):
        self.add(LUFFY)
        self.alerts()
        self.call("PUT", "/settings", json={"value_alert_percent": 60})
        self.reprice(LUFFY, 30.0)
        self.assertEqual(self.alerts()[0], 0)

    def test_collection_page_shows_recent_moves(self):
        self.add(LUFFY)
        self.add(NAMI)
        self.reprice(LUFFY, 32.0)
        self.assertEqual(self.call("GET", "/collection")["movers"], [
            {"card_id": LUFFY, "from_eur": 20.0, "to_eur": 32.0, "change_eur": 12.0},
        ])
