#!/usr/bin/env python3
"""Synthetic ZIP -> exact catalog rows -> disposable MySQL, never native source."""
import importlib.util
import io
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
import zipfile

HERE = Path(__file__).resolve().parent

def load(name, filename):
    spec = importlib.util.spec_from_file_location(name, HERE / filename)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module

stage = load("stage", "bootstrap-stage.py")
fixture = load("fixture", "test-bootstrap-catalog-audit.py")
p = stage.pre

def candidate(directory, changed=False, compression=zipfile.ZIP_DEFLATED):
    data = fixture.fixture()
    # Include an exact decimal, explicit empty price and a leading-zero identity.
    data["标准消耗.csv"][0]["消耗量"] = "0.0000000000000000001" if not changed else "0.0000000000000000002"
    core = fixture.encode(data)
    source = {stage.PREFIX + name: b for name, b in core.items()}
    source.update({f"synthetic/optional/{i}.csv": b"key,value\n001,0\n" for i in range(31)})
    entries = [{"path": name, "gitBlob": p.git_blob(b), "bytes": len(b), "role": "CANDIDATE_DISABLED"}
               for name, b in sorted(source.items())]
    raw = json.dumps({"format": "WCP-SOURCE-INVENTORY-1", "status": "METADATA_ONLY",
                      "sourceRevision": "a" * 40, "files": entries}, ensure_ascii=False).encode()
    manifest = {"format": "WCP-BOOTSTRAP-CANDIDATE-1", "status": "CANDIDATE_DISABLED",
                "sourceRevision": "a" * 40, "inventorySha256": p.sha(raw),
                "adoptionAllowed": False, "calculationAllowed": False,
                "files": [{**e, "archivePath": "data/" + e["path"], "sha256": p.sha(source[e["path"]]),
                           **p.stats(source[e["path"]])} for e in entries]}
    path = Path(directory) / "synthetic.zip"
    with zipfile.ZipFile(path, "w", compression=compression) as z:
        for name, b in source.items():
            z.writestr("data/" + name, b)
        z.writestr("manifest.json", json.dumps(manifest, ensure_ascii=False))
    return p.inspect_candidate(path, raw)

class StagingTest(unittest.TestCase):
    def test_full_sql(self):
        with tempfile.TemporaryDirectory() as d:
            inspected = candidate(d)
            out = io.StringIO()
            self.assertEqual(stage.generate(out, inspected, 91001, "fixture-v1"), 7)
            sql = out.getvalue()
            self.assertEqual(inspected[0]["files"], 38)
            self.assertEqual(inspected[0]["records"], 38)
            self.assertIn("START TRANSACTION;", sql)
            self.assertIn("COMMIT;", sql)
            self.assertIn("0.0000000000000000001".encode().hex(), sql)
            self.assertIn("SHA2(r.payload,256)=r.payload_sha256", sql)
            self.assertNotIn("0.0000000000000000001", sql)

    def test_same_content_different_zip(self):
        with tempfile.TemporaryDirectory() as d:
            a = candidate(d)
            b = candidate(d, compression=zipfile.ZIP_STORED)
            self.assertNotEqual(a[0]["archiveSha256"], b[0]["archiveSha256"])
            self.assertEqual(a[0]["manifestSha256"], b[0]["manifestSha256"])

    def test_reject_blocked_relationship(self):
        with tempfile.TemporaryDirectory() as d:
            inspected = candidate(d)
            inspected[0]["catalogAudit"]["status"] = "CATALOG_RELATION_BLOCKED"
            out = io.StringIO()
            with self.assertRaisesRegex(ValueError, "CATALOG_RELATION_BLOCKED"):
                stage.generate(out, inspected, 91001, "fixture-v1")
            self.assertEqual(out.getvalue(), "")

    def test_reject_invalid_scope(self):
        with tempfile.TemporaryDirectory() as d:
            inspected = candidate(d)
            for tenant, version in [(0, "fixture-v1"), (1, "a';DROP TABLE x")]:
                with self.assertRaises(ValueError):
                    stage.generate(io.StringIO(), inspected, tenant, version)

def mysql_smoke():
    container = "wcp-mvp-mysql"
    def mysql(sql):
        r = subprocess.run(["docker", "exec", "-i", "-e", "MYSQL_PWD", container, "mysql",
                            "-uroot", "--batch", "--skip-column-names", "--default-character-set=utf8mb4",
                            stage.DB], input=sql, text=True, capture_output=True, timeout=30)
        if r.returncode:
            raise RuntimeError("SYNTHETIC_MYSQL_QUERY_FAILED")
        return r.stdout.strip()
    def assert_eq(a, b):
        if a != b:
            raise RuntimeError("SYNTHETIC_MYSQL_RECONCILIATION_FAILED")
    def blocked(tenant, version, inspected):
        try:
            stage.persist(container, tenant, version, inspected)
        except ValueError as e:
            assert_eq(str(e), "STAGING_NOT_CONFIRMED")
        else:
            raise RuntimeError("EXPECTED_STAGING_REJECTION")
    with tempfile.TemporaryDirectory() as d:
        inspected = candidate(d)
        a = stage.persist(container, 91001, "fixture-zip-v1", inspected)
        b = stage.persist(container, 91001, "fixture-zip-v1", candidate(d, compression=zipfile.ZIP_STORED))
        assert_eq(a, b)
        cid = int(a["candidateId"])
        scope = f"tenant_id=91001 AND candidate_id={cid}"
        assert_eq(mysql(f"SELECT COUNT(*) FROM wcp_bootstrap_candidate_file WHERE {scope};"), "38")
        assert_eq(mysql(f"SELECT COUNT(*) FROM wcp_bootstrap_catalog_record WHERE {scope};"), "7")
        # Verify raw source text, not a binary float and not a rewritten business value.
        path = stage.utf8(stage.PREFIX + "标准消耗.csv")
        assert_eq(mysql(f"SELECT JSON_UNQUOTE(JSON_EXTRACT(CONVERT(payload USING utf8mb4),'$.\"消耗量\"')) "
                        f"FROM wcp_bootstrap_catalog_record WHERE {scope} AND source_path={path};"),
                  "0.0000000000000000001")
        blocked(91001, "fixture-zip-v1", candidate(d, changed=True))
        assert_eq(mysql(f"SELECT COUNT(*) FROM wcp_bootstrap_catalog_record WHERE {scope};"), "7")
        other = stage.persist(container, 91002, "fixture-zip-v1", inspected)
        if other["candidateId"] == a["candidateId"]:
            raise RuntimeError("TENANT_SCOPE_COLLISION")
        # Inject a database-side failure after metadata insertion; verify complete rollback.
        mysql("DELIMITER $$\nCREATE TRIGGER fixture_reject_record BEFORE INSERT ON wcp_bootstrap_catalog_record "
              "FOR EACH ROW BEGIN IF NEW.tenant_id=91003 THEN SIGNAL SQLSTATE '45000' "
              "SET MESSAGE_TEXT='fixture rejection'; END IF; END$$\nDELIMITER ;\n")
        try:
            blocked(91003, "fixture-zip-v1", inspected)
            for table in ("wcp_bootstrap_candidate", "wcp_bootstrap_candidate_file", "wcp_bootstrap_catalog_record"):
                assert_eq(mysql(f"SELECT COUNT(*) FROM {table} WHERE tenant_id=91003;"), "0")
        finally:
            mysql("DROP TRIGGER fixture_reject_record;")
        # Corruption must not be silently repaired by a same-version retry.
        mysql(f"UPDATE wcp_bootstrap_catalog_record SET payload=X'7b7d' WHERE {scope} AND source_path={path};")
        blocked(91001, "fixture-zip-v1", inspected)
        assert_eq(mysql(f"SELECT HEX(payload) FROM wcp_bootstrap_catalog_record WHERE {scope} AND source_path={path};"), "7B7D")
    print("WCP-BOOTSTRAP CATALOG_STAGE_38_FILES_7_ROWS_REPLAY_CONFLICT_ROLLBACK_SCOPE_READBACK PASS (synthetic)")

if __name__ == "__main__":
    if sys.argv[1:] == ["--mysql"]:
        mysql_smoke()
    else:
        unittest.main()
