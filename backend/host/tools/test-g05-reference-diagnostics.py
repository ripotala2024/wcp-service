"""Authored partial diagnostic mechanics only; no real G05 expectation."""
import copy
import importlib.util
import json
import pathlib
import tempfile
import unittest

spec = importlib.util.spec_from_file_location("diagnostic", pathlib.Path(__file__).with_name("g05-reference-diagnostics.py"))
d = importlib.util.module_from_spec(spec)
spec.loader.exec_module(d)
g = d.g
CANDIDATE = "a" * 40
EVIDENCE = "b" * 64
INPUT = "c" * 64

class DiagnosticTest(unittest.TestCase):
    def setUp(self):
        self.scope = {"quotaId": "10248", "itemId": "fixture-item"}
        self.versions = {"sourceRevision": g.SOURCE_REV}
        self.manifest = {"files": {"input_snapshot": {"sha256": INPUT}}, "source": {"authorizationRef": "fixture:auth"}}
        flags = {"adoptionAllowed": False, "calculationAllowed": False, "issueAllowed": False}
        consumption = {"file": "fixture", "sourceId": "R1"}
        resource = {"file": "fixture", "sourceId": "H1"}
        pseudo = {"file": "fixture", "sourceId": "P1"}
        pseudo_resource = {"file": "fixture", "sourceId": "PH1"}
        q = {"id": "10248", "sourceRevision": g.SOURCE_REV, "payloadSha256": "d"*64, "unit": "m²", "basis": "100",
             "resources": [{"consumptionSource": consumption, "resourceSource": resource, "unit": "工日",
                            "consumptionPerBasis": "2", "basePrice": "3"}],
             "excludedRows": [{"consumptionSource": pseudo, "resourceSource": pseudo_resource, "reason": "BASE_PRICE_PSEUDO_ROW"}]}
        direct = {**flags, "unit": "m²", "basis": "100", "quantity": "250", "lines": [
            {"sourceId": "R1", "kind": "LABOR", "consumptionPerBasis": "2", "basePrice": "3", "marketPrice": "4",
             "amountQuantity": "5", "baseAmount": "15", "marketAmount": "20"}]}
        steps = []
        for code in sorted(g.FEE_CODES):
            rate = code in g.RATE_CODES
            on = code == "Aqwm"
            steps.append({"feeCode": code, "amount": "0.00", "amountScale": 2, "rounding": "HALF_UP_REFERENCE",
                          "base": "15" if rate else None, "rateState": ("APPLIED" if on else "NOT_COUNTED") if rate else None,
                          "percentage": "0.00" if on else None})
        fee = {**flags, **{key: "0.00" for key in d.TOTAL_MAP.values()}, "steps": steps}
        fee.update(effectiveBase="15", effectiveMarket="20", total="20.00", preTax="20.00")
        self.archived = {**flags, "rateOrigin": "FIXED_SOURCE_SELECTION_ONLY", "replayed": False, "trace": flags,
                         "preview": {**flags, "source": {**flags, "quota": q}, "direct": direct, "fee": fee},
                         "sourceEvidence": {"sourcePayloadSha256": "e"*64, "rates": [
                             {"slotId": "rate_Aqwm", "selected": {"sourceId": "CELL1", "percentage": "0.00"},
                              "requested": {"feeCode": "Aqwm"}, "reviewRef": "fixture:rate"}]}}
        common = {"quantity": "250", "rateCoefficient": "1", "otherRegulatoryAmount": "0",
                  "specialTaxAmount": "0", "equipmentAmount": "0", "amountScale": 2}
        self.frozen = {"request": {"scenario": common}}
        self.inputs = {**common, "scope": self.scope, "versions": self.versions, "unit": "m²", "basis": "100",
                       "adjustmentSelections": [],
                       "resources": [{"id": "legacy-r", "sourceRef": "legacy-resource", "role": "LABOR",
                                      "consumption": "2", "basePrice": "3", "marketPrice": "4"}],
                       "excludedRows": [{"id": "legacy-p", "sourceRef": "legacy-pseudo", "reason": "BASE_PRICE_PSEUDO_ROW"}],
                       "rates": [{"feeCode": code, "state": "APPLIED" if code == "Aqwm" else "NOT_COUNTED",
                                  "percentage": "0" if code == "Aqwm" else None, "sourceRef": "legacy:"+code,
                                  "conditionEvidenceRef": "fixture:condition"} for code in sorted(g.RATE_CODES)]}
        self.authorized = {"sourceRevision": g.SOURCE_REV, "authorizationRef": "fixture:auth", "scopeReviewRef": "fixture:scope",
                           "expectedQuotaPayloadSha256": "d"*64, "expectedRatePayloadSha256": "e"*64,
                           "scenario": {"rates": [{"feeCode": code, "state": "APPLIED" if code == "Aqwm" else "NOT_COUNTED",
                                                   "sourceId": "CELL1" if code == "Aqwm" else None,
                                                   "reviewRef": "fixture:rate"} for code in sorted(g.RATE_CODES)]}}
        self.crosswalk = {"schemaVersion": d.SCHEMA, "inputSha256": INPUT, "evidenceSha256": EVIDENCE,
                          "candidateSha": CANDIDATE, "scopeReviewRef": "fixture:scope", "mappingReviewRef": "fixture:mapping",
                          "moneyUnit": "元",
                          "resources": [{"id": "legacy-r", "sourceRef": "legacy-resource", "hostSourceId": "R1",
                                         "hostConsumptionSource": consumption, "hostResourceSource": resource}],
                          "excludedRows": [{"id": "legacy-p", "sourceRef": "legacy-pseudo", "hostSourceId": "P1",
                                            "hostConsumptionSource": pseudo, "hostResourceSource": pseudo_resource}],
                          "rates": [{"feeCode": code, "sourceRef": "legacy:"+code, "conditionEvidenceRef": "fixture:condition",
                                     "hostSourceId": "CELL1" if code == "Aqwm" else None, "reviewRef": "fixture:rate"}
                                    for code in sorted(g.RATE_CODES)]}
        # Explicit expected values, not copied from actual_metrics.
        self.expected = {}
        for key, value, unit, comparison in [
            (("resource", "legacy-r", "amountQuantity"), "5.0", "工日", "EXACT_DECIMAL"),
            (("resource", "legacy-r", "baseAmount"), "15", "元", "EXACT_DECIMAL"),
            (("fee", "Aqwm", "percentage"), "0", "%", "EXACT_DECIMAL"),
            (("fee", "Aqwm", "basis"), "15", "元", "EXACT_DECIMAL"),
            (("total", "fixture-item", "buildFee"), "20.00", "元", "EXACT_DECIMAL"),
            (("total", "fixture-item", "unitPrice"), "0.08", "元/m²", "EXACT_DECIMAL"),
            (("report", "fixture-report", "buildFee"), "20.00", "元", "DISPLAY_TEXT")]:
            self.expected[key] = {"kind": key[0], "objectId": key[1], "field": key[2], "value": value,
                                  "unit": unit, "comparison": comparison, "precision": 2,
                                  "rounding": "fixture:independent", "sourceLocation": "fixture:independent"}
    def run_case(self):
        return d.diagnose(self.manifest, self.inputs, self.expected, self.crosswalk, EVIDENCE, CANDIDATE,
                          self.authorized, self.archived, self.frozen)
    def test_partial_matches_and_explicit_missing_outputs(self):
        result, rows = self.run_case()
        self.assertEqual(result["numericMatches"], 5)
        self.assertEqual(result["unsupportedMetrics"], 2)
        self.assertEqual(result["g05Acceptance"], "BLOCKED")
        self.assertFalse(result["industryMetadataVerified"])
        self.assertFalse(result["officialReportProduced"])
        self.assertIsNone(next(r for r in rows if r["field"] == "unitPrice")["observed"])
    def test_exact_value_difference_and_unit_mismatch_are_distinct(self):
        self.expected["total", "fixture-item", "buildFee"]["value"] = "20.01"
        self.expected["resource", "legacy-r", "baseAmount"]["unit"] = "万元"
        result, _ = self.run_case()
        self.assertEqual(result["numericDifferences"], 1)
        self.assertEqual(result["unitOrComparisonMismatches"], 1)
        self.assertEqual(result["numericMatches"], 3)
    def test_stale_crosswalk_and_input_price_rejected(self):
        self.crosswalk["evidenceSha256"] = "f"*64
        with self.assertRaisesRegex(g.Blocked, "REFERENCE_CROSSWALK_IDENTITY"):
            self.run_case()
        self.crosswalk["evidenceSha256"] = EVIDENCE
        self.inputs["resources"][0]["marketPrice"] = "4.01"
        with self.assertRaisesRegex(g.Blocked, "REFERENCE_RESOURCE_MARKET_PRICE_MISMATCH"):
            self.run_case()
    def test_resource_and_rate_wrong_identity_rejected(self):
        self.crosswalk["resources"][0]["hostSourceId"] = "P1"
        with self.assertRaisesRegex(g.Blocked, "REFERENCE_RESOURCE_MAPPING_SCOPE"):
            self.run_case()
        self.crosswalk["resources"][0]["hostSourceId"] = "R1"
        self.crosswalk["rates"][0]["hostSourceId"] = "WRONG"
        with self.assertRaisesRegex(g.Blocked, "REFERENCE_RATE_IDENTITY_MISMATCH|REFERENCE_NOT_COUNTED_HAS_RATE"):
            self.run_case()
    def test_zero_and_not_counted_never_conflated(self):
        next(x for x in self.inputs["rates"] if x["feeCode"] == "Aqwm").update(state="NOT_COUNTED", percentage=None)
        with self.assertRaisesRegex(g.Blocked, "REFERENCE_RATE_MAPPING_SCOPE"):
            self.run_case()
    def test_private_detail_content_address_and_no_overwrite(self):
        with tempfile.TemporaryDirectory() as directory:
            path = pathlib.Path(directory).resolve()
            payload = {"fixture": "only"}
            digest = d.private_output(path, payload)
            target = path / (digest + ".json")
            original = target.read_bytes()
            self.assertEqual(d.sha(original), digest)
            self.assertEqual(target.stat().st_mode & 0o777, 0o400)
            inode = target.stat().st_ino
            self.assertEqual(d.private_output(path, payload), digest)
            self.assertEqual(inode, target.stat().st_ino)
            target.chmod(0o600)
            target.write_bytes(b"changed")
            target.chmod(0o400)
            with self.assertRaisesRegex(g.Blocked, "REFERENCE_EVIDENCE_DIGEST"):
                d.private_output(path, payload)
            self.assertEqual(target.read_bytes(), b"changed")
if __name__ == "__main__":
    unittest.main()
