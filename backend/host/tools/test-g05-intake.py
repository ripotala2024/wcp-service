"""Author-created mechanics fixtures only, never G-05 evidence."""
import copy
import importlib.util
import json
import os
import pathlib
import sqlite3
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("g05_intake", pathlib.Path(__file__).with_name("g05-intake.py"))
g = importlib.util.module_from_spec(spec)
spec.loader.exec_module(g)
CANDIDATE = "1" * 40

class G05Test(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = pathlib.Path(self.temp.name)
        self.scope = {"professional": "COASTAL", "stage": "BUDGET", "priceRule": g.RULE, "sectionId": "TEST-section",
                      "itemId": "TEST-item", "quotaId": "TEST-quota", "feeType": "TEST-fee",
                      "regionCondition": "TEST-region", "distanceCondition": "TEST-band", "reportTemplateId": "TEST-report"}
        self.versions = {k: "TEST-version" for k in g.VERSION_FIELDS}
        self.versions["sourceRevision"] = g.SOURCE_REV
        self.manifest = {"schemaVersion": g.SCHEMA, "sampleId": "G-05-MECHANICS-ONLY", "sampleKind": "e2e_golden",
                         "scope": self.scope, "versions": self.versions,
                         "source": {"authorizationRef": "TEST-only", "approvalRef": "TEST-only",
                                    "independentExpectationRef": "TEST-only", "capturedAt": "2026-12-05T00:00:00Z",
                                    "referenceKind": "INDEPENDENT_NORMATIVE_REVIEW"}, "files": {}}
        self.inputs = {"scope": self.scope, "versions": self.versions, "quantity": "250", "unit": "m²", "basis": "100",
                       "resources": [{"id": "TEST-resource", "sourceRef": "TEST-source", "role": "LABOR",
                                      "consumption": "1", "basePrice": "2", "marketPrice": "4"}],
                       "excludedRows": [{"id": "TEST-subtotal", "sourceRef": "TEST-source", "reason": "BASE_PRICE_PSEUDO_ROW"}],
                       "rates": [{"feeCode": c, "state": "APPLIED", "percentage": "0",
                                  "sourceRef": "TEST-source", "conditionEvidenceRef": "TEST-condition"} for c in sorted(g.RATE_CODES)],
                       "amountScale": 2, "rateCoefficient": "1", "otherRegulatoryAmount": "0",
                       "specialTaxAmount": "0", "equipmentAmount": "0", "adjustmentSelections": []}
        required = g.input_requirements(self.inputs, self.manifest)
        self.metrics = [{"kind": k, "objectId": i, "field": f, "value": "0.00", "unit": "TEST-unit",
                         "comparison": "DISPLAY_TEXT" if k == "report" else "EXACT_DECIMAL", "precision": 2,
                         "rounding": "TEST-rounding", "sourceLocation": "TEST-only"} for k, i, f in sorted(required)]
        self.write_bundle()
    def tearDown(self):
        self.temp.cleanup()
    def write_json(self, path, value):
        path.write_text(json.dumps(value, ensure_ascii=False), encoding="utf-8")
    def write_bundle(self):
        for role in g.ROLES - {"input_snapshot", "expected_metrics"}:
            path = self.root / (role + ".test")
            path.write_text("author fixture; not real evidence", encoding="utf-8")
            self.manifest["files"][role] = {"name": path.name, "sha256": g.hash_file(path)}
        path = self.root / "inputs.json"
        self.write_json(path, self.inputs)
        input_sha = g.hash_file(path)
        self.manifest["files"]["input_snapshot"] = {"name": path.name, "sha256": input_sha}
        path = self.root / "expected.json"
        self.write_json(path, {"scope": self.scope, "versions": self.versions, "inputSha256": input_sha, "metrics": self.metrics})
        self.manifest["files"]["expected_metrics"] = {"name": path.name, "sha256": g.hash_file(path)}
        self.write_json(self.root / "manifest.json", self.manifest)
        self.report_path = self.root / "generated.test"
        self.report_path.write_bytes(b"author fixture output; not a real report")
        self.reopened_path = self.root / "reopened.json"
        self.observed = {"scope": self.scope, "versions": self.versions, "inputSha256": input_sha, "candidateSha": CANDIDATE,
                         "runId": "TEST-run", "reopenedRunId": "TEST-run", "reportSha256": g.hash_file(self.report_path),
                         "metrics": [{k:v for k,v in row.items() if k != "sourceLocation"} for row in self.metrics]}
        self.reopened = {k: self.observed[k] for k in ("scope", "versions", "inputSha256", "candidateSha", "runId")}
        self.reopened["metrics"] = [copy.deepcopy(row) for row in self.observed["metrics"] if row["kind"] != "report"]
        self.write_json(self.reopened_path, self.reopened)
        self.observed["reopenedSha256"] = g.hash_file(self.reopened_path)
        self.observed_path = self.root / "observed.json"
        self.write_json(self.observed_path, self.observed)
    def compare(self, candidate=CANDIDATE):
        return g.compare(self.root, self.observed_path, candidate, self.report_path, self.reopened_path)
    def rejects(self, fn, code):
        with self.assertRaisesRegex(g.Blocked, "^" + code + "$"):
            fn()
    def test_complete_is_only_mechanical(self):
        _, rows, required = g.intake(self.root)
        self.assertEqual(set(rows), required)
        result = self.compare()
        self.assertEqual(result["status"], "MECHANICAL_MATCH_ONLY")
        self.assertEqual(result["exactMatches"] + result["displayMatches"], len(rows))
    def test_missing_approval_and_wrong_stage(self):
        self.manifest["source"]["approvalRef"] = ""
        self.write_json(self.root / "manifest.json", self.manifest)
        self.rejects(lambda:g.intake(self.root), "SOURCE_AUTHORIZATION_OR_INDEPENDENT_EVIDENCE_MISSING")
        self.manifest["source"]["approvalRef"] = "TEST"
        self.manifest["scope"]["stage"] = "ESTIMATE"
        self.write_json(self.root / "manifest.json", self.manifest)
        self.rejects(lambda:g.intake(self.root), "NOT_COASTAL_BUDGET")
    def test_digest_and_path(self):
        (self.root / "legacy_report.test").write_text("changed")
        self.rejects(lambda:g.intake(self.root), "ARTIFACT_DIGEST_MISMATCH")
        self.write_bundle()
        self.manifest["files"]["legacy_report"]["name"] = "../other"
        self.write_json(self.root / "manifest.json", self.manifest)
        self.rejects(lambda:g.intake(self.root), "ARTIFACT_REF_INVALID")
    def test_missing_rate_and_raw_metric(self):
        self.inputs["rates"].pop()
        self.write_bundle()
        self.rejects(lambda:g.intake(self.root), "RATE_SCOPE_INCOMPLETE")
        self.inputs["rates"].append({"feeCode": sorted(g.RATE_CODES)[-1], "state": "APPLIED", "percentage": "0",
                                     "sourceRef": "TEST", "conditionEvidenceRef": "TEST"})
        self.metrics = [m for m in self.metrics if m["field"] != "marketAmount"]
        self.write_bundle()
        self.rejects(lambda:g.intake(self.root), "REQUIRED_METRIC_MISSING")
    def test_binding_and_no_tolerance(self):
        self.rejects(lambda:self.compare("3"*40), "OBSERVATION_BINDING_MISMATCH")
        self.observed["metrics"][0]["value"] = "0.01"
        self.write_json(self.observed_path, self.observed)
        result = self.compare()
        self.assertEqual(result["status"], "DIFFERENCE")
        self.assertEqual(result["valueDifferences"], 1)
    def test_metadata_not_silent(self):
        self.observed["metrics"][0]["rounding"] = "OTHER"
        self.write_json(self.observed_path, self.observed)
        self.assertEqual(self.compare()["metadataDifferences"], 1)
    def test_actual_artifact_binding(self):
        self.report_path.write_bytes(b"changed report")
        self.rejects(self.compare, "OBSERVED_REPORT_DIGEST_MISMATCH")
        self.write_bundle()
        self.reopened_path.write_text("{}")
        self.rejects(self.compare, "REOPENED_DIGEST_MISMATCH")
    def test_source_hardlink_alias_rejected(self):
        legacy = self.root / self.manifest["files"]["legacy_report"]["name"]
        approval = self.root / self.manifest["files"]["approval_record"]["name"]
        approval.unlink()
        os.link(legacy, approval)
        self.manifest["files"]["approval_record"]["sha256"] = g.hash_file(approval)
        self.write_json(self.root / "manifest.json", self.manifest)
        self.rejects(lambda:g.intake(self.root), "SOURCE_ARTIFACTS_NOT_DISTINCT")

    def test_observed_report_cannot_reuse_frozen_source(self):
        legacy = self.root / self.manifest["files"]["legacy_report"]["name"]
        self.observed["reportSha256"] = g.hash_file(legacy)
        self.write_json(self.observed_path, self.observed)
        self.rejects(lambda:g.compare(self.root, self.observed_path, CANDIDATE, legacy, self.reopened_path),
                     "OBSERVATION_REUSES_SOURCE_ARTIFACT")
        self.report_path.unlink()
        os.link(legacy, self.report_path)
        self.rejects(self.compare, "OBSERVATION_REUSES_SOURCE_ARTIFACT")
        # Separate physical files may legitimately have identical output bytes.
        self.report_path.unlink()
        self.report_path.write_bytes(legacy.read_bytes())
        self.assertEqual(self.compare()["status"], "MECHANICAL_MATCH_ONLY")

    def test_observed_artifacts_hardlink_alias_rejected(self):
        self.report_path.unlink()
        os.link(self.reopened_path, self.report_path)
        self.observed["reportSha256"] = g.hash_file(self.report_path)
        self.write_json(self.observed_path, self.observed)
        self.rejects(self.compare, "OBSERVED_ARTIFACTS_NOT_DISTINCT")

    def test_parse_exact_bytes_bound_to_input_digest(self):
        path = self.root / self.manifest["files"]["input_snapshot"]["name"]
        original_hash = g.hash_file
        def change_after_hash(p):
            result = original_hash(p)
            if p == path:
                modified = copy.deepcopy(self.inputs)
                modified["quantity"] = "251"
                self.write_json(path, modified)
            return result
        with patch.object(g, "hash_file", side_effect=change_after_hash):
            self.rejects(lambda:g.intake(self.root), "ARTIFACT_DIGEST_MISMATCH")

    def test_reopened_comparison(self):
        self.reopened["metrics"][0]["value"] = "0.01"
        self.write_json(self.reopened_path, self.reopened)
        self.observed["reopenedSha256"] = g.hash_file(self.reopened_path)
        self.write_json(self.observed_path, self.observed)
        result = self.compare()
        self.assertEqual(result["status"], "DIFFERENCE")
        self.assertEqual(result["reopenedDifferences"], 1)
        self.reopened["runId"] = "other-run"
        self.write_json(self.reopened_path, self.reopened)
        self.observed["reopenedSha256"] = g.hash_file(self.reopened_path)
        self.write_json(self.observed_path, self.observed)
        self.rejects(self.compare, "REOPENED_BINDING_MISMATCH")
    def test_duplicate_json_rejected(self):
        (self.root / "manifest.json").write_text('{"schemaVersion":"a","schemaVersion":"b"}')
        self.rejects(lambda:g.intake(self.root), "DUPLICATE_JSON_KEY")
    def inventory_fixture(self):
        db = self.root / "test.db"
        with sqlite3.connect(db) as con:
            con.executescript("""
              CREATE TABLE PJ_ProjectSection(Identifier TEXT,PriceRule TEXT,CostType TEXT,ProjectModel TEXT,IsTwoAndThree INT,
                PriceFileCode TEXT,RateFileCode TEXT,RegionType TEXT,ConstDistance TEXT);
              CREATE TABLE PJ_TermRationFee(ProjectSection TEXT,ItemID TEXT,ItemCode TEXT,RationFileCode TEXT,IsDeleted INT);
              CREATE TABLE PJ_GLJFee(ProjectSection TEXT,ItemID TEXT);
              CREATE TABLE PJ_CN19WaterCoastalJJBFeeDetail(ProjectSection TEXT,ItemID TEXT);
              CREATE TABLE PJ_RateFile(Identifier TEXT,FeeRateCode TEXT);
              CREATE TABLE PJ_SetRate(RateFileCode TEXT,ProjectType TEXT,FeeCode TEXT);
              CREATE TABLE PJ_SetDefWhere(RateFileCode TEXT,RateItemCode TEXT,FeeWhereEN TEXT,FeeWhereVal TEXT);
              INSERT INTO PJ_ProjectSection VALUES('s','CN.19Water.Coastal.JJB','1','2',0,'p','r','north','band');
              INSERT INTO PJ_ProjectSection VALUES('other','CN.19Water.Coastal.JJB','3','2',0,'p','r','north','band');
              INSERT INTO PJ_TermRationFee VALUES('s','i','q','lib',0);
              INSERT INTO PJ_TermRationFee VALUES('other','i','q','lib',0);
              INSERT INTO PJ_GLJFee VALUES('s','i');
              INSERT INTO PJ_CN19WaterCoastalJJBFeeDetail VALUES('s','i');
              INSERT INTO PJ_RateFile VALUES('r','standard');
            """)
        return db

    def test_inventory_frozen_and_not_golden(self):
        db = self.inventory_fixture()
        before = g.hash_file(db)
        result = g.inventory(db)
        self.assertEqual(result["status"], "INVENTORY_ONLY")
        self.assertEqual(result["coastalBudgetSections"], 1)
        self.assertEqual(result["storedItemRows"], 1)
        self.assertEqual(result["rowsWithResourceAndUniqueFeeDetail"], 1)
        self.assertEqual(result["rowsWithContextAndRateFile"], 1)
        self.assertEqual(result["rowsMeetingAllInventoryChecks"], 1)
        self.assertEqual(g.hash_file(db), before)
        pathlib.Path(str(db)+"-wal").write_text("not frozen")
        self.rejects(lambda:g.inventory(db), "DATABASE_NOT_FROZEN")

    def test_inventory_requires_evidence_and_context_on_same_saved_item(self):
        db = self.inventory_fixture()
        with sqlite3.connect(db) as con:
            con.executescript("""
                UPDATE PJ_ProjectSection SET ConstDistance='' WHERE Identifier='s';
                UPDATE PJ_ProjectSection SET PriceRule='CN.19Water.InlandRiver.JJB',CostType='1' WHERE Identifier='other';
                INSERT INTO PJ_ProjectSection VALUES('s2','CN.19Water.Coastal.JJB','1','2',0,'p','r','north','band');
                INSERT INTO PJ_TermRationFee VALUES('s2','i','q','lib',0);
                INSERT INTO PJ_GLJFee VALUES('s2','i');
                INSERT INTO PJ_CN19WaterCoastalJJBFeeDetail VALUES('other','i');
            """)
        result = g.inventory(db)
        self.assertEqual(result["storedItemRows"], 2)
        self.assertEqual(result["rowsWithResourceAndUniqueFeeDetail"], 1)
        self.assertEqual(result["rowsWithContextAndRateFile"], 1)
        self.assertEqual(result["rowsMeetingAllInventoryChecks"], 0)
        with sqlite3.connect(db) as con:
            con.executescript("""
                INSERT INTO PJ_GLJFee VALUES('s2','i');
                INSERT INTO PJ_CN19WaterCoastalJJBFeeDetail VALUES('s2','i');
            """)
        self.assertEqual(g.inventory(db)["rowsMeetingAllInventoryChecks"], 1)
        with sqlite3.connect(db) as con:
            con.execute("INSERT INTO PJ_CN19WaterCoastalJJBFeeDetail VALUES('s2','i')")
        self.assertEqual(g.inventory(db)["rowsMeetingAllInventoryChecks"], 0)

    def test_inventory_incomplete_item_id_or_schema(self):
        db = self.inventory_fixture()
        with sqlite3.connect(db) as con:
            con.execute("UPDATE PJ_TermRationFee SET IsDeleted=1 WHERE ProjectSection='s'")
            for item in (None, "", " ", "\t\r"):
                con.execute("INSERT INTO PJ_TermRationFee VALUES('s',?,'q','lib',0)", (item,))
                con.execute("INSERT INTO PJ_GLJFee VALUES('s',?)", (item,))
                con.execute("INSERT INTO PJ_CN19WaterCoastalJJBFeeDetail VALUES('s',?)", (item,))
        result = g.inventory(db)
        self.assertEqual(result["storedItemRows"], 4)
        self.assertEqual(result["rowsWithContextAndRateFile"], 4)
        self.assertEqual(result["rowsMeetingAllInventoryChecks"], 0)
        with sqlite3.connect(db) as con:
            con.execute("DROP TABLE PJ_SetRate")
        result = g.inventory(db)
        self.assertEqual(result["missingRequiredTablesOrColumns"], 1)
        self.assertIsNone(result["rowsMeetingAllInventoryChecks"])

if __name__ == "__main__":
    unittest.main()
