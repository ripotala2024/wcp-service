"""Synthetic group 25 tests. No private CSV or source key is embedded here."""
import csv
import importlib.util
import io
import json
from pathlib import Path
import tempfile
import unittest
import zipfile

from bootstrap_ship_components import FIELDS, SHIP_PATH, audit_components


def load(name, filename):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).with_name(filename))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


p = load("preflight", "bootstrap-preflight.py")
catalog = load("catalog_fixture", "test-bootstrap-catalog-audit.py")


def component(library="R", ship="001", source="PRIVATE-FIXTURE", price="0"):
    return dict.fromkeys(FIELDS, "") | {"工料机库标识": library, "船机编号": ship,
                                       "来源ID": source, "基价": price, "发布状态": "fixture"}


def encode_components(records, fields=FIELDS):
    stream = io.StringIO(newline="")
    writer = csv.DictWriter(stream, fields, extrasaction="ignore")
    writer.writeheader()
    writer.writerows(records)
    return stream.getvalue().encode()


class ShipComponentTest(unittest.TestCase):
    def setUp(self):
        self.core = catalog.fixture()
        self.resource = self.core["工料机.csv"][0]
        self.resource["基价"] = "1.00000000000000000001"

    def audit(self, records):
        return audit_components(encode_components(records), catalog.encode(self.core)["工料机.csv"])

    def test_exact_library_scope_and_source_text(self):
        self.core["工料机.csv"].append(dict(self.resource, 工料机库标识="S", 基价="0"))
        r = self.audit([component(price="1.00000000000000000002"), component("S", price="0.00")])
        self.assertEqual(r["status"], "SHIP_COMPONENTS_RELATION_PASS")
        self.assertEqual((r["matchedResourceRows"], r["shipCodesInMultipleLibraries"]), (2, 1))
        self.assertEqual(r["sourceBasePriceComparison"], {"differentDecimal": 1, "sameDecimalDifferentText": 1})
        self.assertEqual(r["blankCellsByColumn"]["煤"], 2)
        self.assertNotIn("PRIVATE-FIXTURE", json.dumps(r))
        self.assertFalse(r["adoptionAllowed"] or r["calculationAllowed"])

    def test_no_price_defaults_or_numeric_key_coercion(self):
        r = self.audit([component(source="A", price=""), component(ship="1", source="B"),
                        component("S", source="C")])
        self.assertEqual(r["blankCellsByColumn"]["基价"], 1)
        self.assertEqual(r["sourceBasePriceComparison"], {"notComparable": 1})
        self.assertEqual(r["issues"], {"RESOURCE_REFERENCE_MISSING": 2})

    def test_duplicate_and_empty_identity(self):
        r = self.audit([component(), component(), component(ship="", source=" ")])
        self.assertEqual(r["status"], "SHIP_COMPONENTS_RELATION_BLOCKED")
        self.assertEqual(r["issues"], {"DUPLICATE_SHIP_KEY": 1, "DUPLICATE_SOURCE_KEY": 1,
                                       "EMPTY_SHIP_KEY": 1, "EMPTY_SOURCE_KEY": 1, "RESOURCE_REFERENCE_MISSING": 1})

    def test_complete_column_mapping(self):
        with self.assertRaisesRegex(ValueError, "SHIP_COMPONENTS_HEADER_MISMATCH"):
            audit_components(encode_components([component()], FIELDS[:-1]), catalog.encode(self.core)["工料机.csv"])

    def test_same_archive_and_verified_payload_only(self):
        source = {"发布数据/标准规则-v0/" + n: v for n, v in catalog.encode(self.core).items()}
        source[SHIP_PATH] = encode_components([component(price=self.resource["基价"])])
        entries = [{"path": n, "role": "CANDIDATE_DISABLED", "bytes": len(v), "gitBlob": p.git_blob(v)}
                   for n, v in source.items()]
        revision = "a" * 40
        raw = json.dumps({"format": "WCP-SOURCE-INVENTORY-1", "sourceRevision": revision,
                          "status": "METADATA_ONLY", "files": entries}).encode()
        manifest = {"format": "WCP-BOOTSTRAP-CANDIDATE-1", "status": "CANDIDATE_DISABLED",
                    "sourceRevision": revision, "inventorySha256": p.sha(raw), "adoptionAllowed": False,
                    "calculationAllowed": False, "files": [
                        {**e, "archivePath": "data/" + e["path"], "sha256": p.sha(source[e["path"]]),
                         **p.stats(source[e["path"]])} for e in entries]}
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "fixture.zip"
            for tampered in (False, True):
                with zipfile.ZipFile(path, "w") as archive:
                    for n, v in source.items():
                        if tampered and n == SHIP_PATH:
                            v = v.replace(b"PRIVATE", b"ALTERED")
                        archive.writestr("data/" + n, v)
                    archive.writestr("manifest.json", json.dumps(manifest))
                if tampered:
                    with self.assertRaisesRegex(ValueError, "SOURCE_BLOB_MISMATCH"):
                        p.preflight(path, raw, ship_components=True)
                else:
                    self.assertNotIn("shipComponentsAudit", p.preflight(path, raw))
                    r = p.preflight(path, raw, ship_components=True)
                    self.assertEqual(r["shipComponentsAudit"]["sourceBasePriceComparison"], {"sameText": 1})


if __name__ == "__main__":
    unittest.main()
