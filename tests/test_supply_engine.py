"""
Unit test suite for Project MedSupply v2.0 clinical supply-chain engines.
Uses Python standard library unittest only.
"""

import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

import supply_engine as se


class TestMedSupplyEngine(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.raw_batches = se.load_inventory_csv(se.INPUT_CSV)
        cls.intel = se.analyze_inventory(cls.raw_batches)
        cls.summary_map = {
            (it["facility_id"], it["medicine_id"]): it
            for it in cls.intel["inventory_summary"]
        }

    def test_benchmark_facility_abc_and_heizer_render_math(self) -> None:
        med_x_a = self.summary_map[("FAC-A", "MED-01")]
        self.assertEqual(med_x_a["total_stock"], 5.0)
        self.assertEqual(med_x_a["days_until_stockout"], 4.0)
        self.assertEqual(med_x_a["abc_ved_category"], "Category I")
        self.assertAlmostEqual(med_x_a["z_score"], 2.326, places=3)
        self.assertAlmostEqual(med_x_a["safety_stock"], 3.58, places=2)
        self.assertAlmostEqual(med_x_a["reorder_point"], 8.58, places=2)
        self.assertAlmostEqual(med_x_a["eoq"], 43.6, places=1)

        med_x_b = self.summary_map[("FAC-B", "MED-01")]
        self.assertEqual(med_x_b["total_stock"], 100.0)
        self.assertEqual(med_x_b["potential_wastage_units"], 13.0)

        med_y_b = self.summary_map[("FAC-B", "MED-02")]
        self.assertEqual(med_y_b["total_stock"], 10.0)
        self.assertEqual(med_y_b["days_until_stockout"], 3.3)

        med_z_c = self.summary_map[("FAC-C", "MED-03")]
        self.assertEqual(med_z_c["total_stock"], 120.0)
        self.assertEqual(med_z_c["expiring_soon_units"], 40.0)

    def test_croston_and_croston_sba_intermittent_snake_antivenom(self) -> None:
        snake_e = self.summary_map[("FAC-E", "MED-13")]
        self.assertEqual(snake_e["demand_pattern"], "Intermittent")
        self.assertEqual(snake_e["adi"], 5.0)
        self.assertAlmostEqual(snake_e["croston"], 0.3762, places=4)
        self.assertAlmostEqual(snake_e["croston_sba"], 0.3480, places=4)

    def test_constrained_fefo_batch_rescue_zero_wastage(self) -> None:
        rec = next(
            r
            for r in self.intel["redistribution_recommendations"]
            if r["medicine_id"] == "MED-01" and r["to_facility_id"] == "FAC-A"
        )
        self.assertEqual(rec["donor_batch_id"], "B-INS-B1")
        self.assertEqual(rec["transfer_qty"], 15)
        self.assertEqual(rec["receiver_days_after"], 16.0)
        self.assertEqual(rec["expiry_units_rescued"], 13.0)
        self.assertEqual(rec["counterfactual"]["with_ai_transfer"]["donor_batch_wastage_after_units"], 0.0)

    def test_abc_ved_categories_all_present(self) -> None:
        categories = {it["abc_ved_category"] for it in self.intel["inventory_summary"]}
        self.assertIn("Category I", categories)
        self.assertIn("Category II", categories)

    def test_cold_chain_quarantine_and_recall_shield_blocking(self) -> None:
        breached = se.analyze_inventory(self.raw_batches, breached_facilities=["FAC-B"])
        b_ins_recs = [
            r
            for r in breached["redistribution_recommendations"]
            if r["from_facility_id"] == "FAC-B" and r["cold_chain_required"]
        ]
        self.assertEqual(len(b_ins_recs), 0)

        recalled = se.analyze_inventory(self.raw_batches, recalled_batches=["B-INS-B1"])
        b1_recs = [
            r
            for r in recalled["redistribution_recommendations"]
            if r["donor_batch_id"] == "B-INS-B1"
        ]
        self.assertEqual(len(b1_recs), 0)

    def test_who_atc_emergency_substitution_triggered(self) -> None:
        alerts = self.intel["atc_substitution_alerts"]
        self.assertTrue(
            any(
                a["facility_id"] == "FAC-E"
                and a["primary_medicine_id"] == "MED-02"
                and a["substitute_medicine_id"] == "MED-14"
                for a in alerts
            )
        )

    def test_gs1_mod10_and_expiry_calendar_validation(self) -> None:
        self.assertTrue(se.verify_gtin14_mod10("08901234567890"))
        self.assertFalse(se.verify_gtin14_mod10("08901234567899"))

        eom = se.parse_gs1_expiry_yymmdd("270200")
        self.assertTrue(eom["valid"])
        self.assertEqual(eom["iso_date"], "2027-02-28")

        bad_date = se.parse_gs1_expiry_yymmdd("260230")
        self.assertFalse(bad_date["valid"])

    def test_sha256_audit_chain_integrity_and_tamper_detection(self) -> None:
        genesis = "0" * 64
        p1 = {"action": "FEFO_TRANSFER", "qty": 15}
        h1 = se.compute_audit_chain_hash(genesis, p1, "cred-1")
        p2 = {"action": "BATCH_RECALL", "batch": "D-HEP-01"}
        h2 = se.compute_audit_chain_hash(h1, p2, "cred-2")

        chain = [
            {"prevHash": genesis, "payload": p1, "credentialId": "cred-1", "currentHash": h1},
            {"prevHash": h1, "payload": p2, "credentialId": "cred-2", "currentHash": h2},
        ]
        self.assertTrue(se.verify_audit_chain(chain)["valid"])

        chain[0]["payload"]["qty"] = 999
        tampered = se.verify_audit_chain(chain)
        self.assertFalse(tampered["valid"])
        self.assertEqual(tampered["broken_index"], 0)


if __name__ == "__main__":
    unittest.main()
