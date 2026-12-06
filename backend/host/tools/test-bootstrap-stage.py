#!/usr/bin/env python3
"""Synthetic ZIP -> exact catalog rows -> disposable MySQL, never native source."""
import importlib.util
import io
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import call, patch
import zipfile

HERE = Path(__file__).resolve().parent

def load(name, filename):
    spec = importlib.util.spec_from_file_location(name, HERE / filename)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module

stage = load("stage", "bootstrap-stage.py")
lookup = load("lookup", "bootstrap-catalog-lookup.py")
fixture = load("fixture", "test-bootstrap-catalog-audit.py")
p = stage.pre


def scale_fixture():
    # Purely authored data. Match the audited core file counts, not real source identifiers or values.
    base = next(iter(fixture.fixture().values()))[0]
    def row(**kwargs):
        return dict(base, **kwargs)
    def qlib(i):
        return f"Q{i:02d}"
    def rlib(i):
        return f"R{i:02d}"
    def chapter(i):
        return f"CH{i:05d}"
    def item(i):
        return f"ITEM{i:05d}"
    def resource(i):
        return f"RES{i:05d}"
    return {
        "工料机库.csv": [row(工料机库标识=rlib(i)) for i in range(3)],
        "定额库.csv": [row(库标识=qlib(i), 工料机库标识=rlib(i % 3)) for i in range(6)],
        "定额章节.csv": [row(库标识=qlib(i % 6), 章节编号=chapter(i),
                            上级章节编号=chapter(i - 6) if i >= 6 else "") for i in range(1085)],
        "定额目录.csv": [row(库标识=qlib((i % 1085) % 6), 定额编号=item(i),
                            章节编号=chapter(i % 1085), 来源ID=f"Q{i:06d}") for i in range(8091)],
        "工料机类型.csv": [row(工料机库标识=rlib(i % 3), 类型编号=f"T{i:02d}",
                              上级类型编号=f"T{i % 3:02d}" if i >= 3 else "") for i in range(29)],
        "工料机.csv": [row(工料机库标识=rlib((i % 29) % 3), 工料机编号=resource(i),
                          类型=f"T{i % 29:02d}", 来源ID=f"R{i:06d}") for i in range(9202)],
        "标准消耗.csv": [row(库标识=qlib(((i % 8091) % 1085) % 6), 定额编号=item(i % 8091),
                            工料机库标识=rlib(((i % 8091) % 1085) % 3),
                            工料机编号=resource(((i % 8091) % 1085) % 3),
                            来源ID=f"C{i:06d}", 消耗量="0.0000000000000000001")
                         for i in range(79450)],
    }

def candidate(directory, changed=False, compression=zipfile.ZIP_DEFLATED, large=False):
    data = scale_fixture() if large else fixture.fixture()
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
    def test_disposable_command_pins_local_endpoint_and_container_id(self):
        endpoint = "unix:///tmp/fixture/docker.sock"
        container_id = "a" * 64
        prefix = ["docker", "--host", endpoint]
        with patch.dict(os.environ, {"MYSQL_PWD": "fixture"}, clear=True), \
             patch.object(stage.bootstrap_engine, "local_engine", return_value=prefix) as discover, \
             patch.object(stage.subprocess, "run", return_value=subprocess.CompletedProcess(
                 [], 0, container_id + " true")) as run:
            command = stage.disposable_mysql_command("fixture-name")
        discover.assert_called_once_with("docker")
        self.assertEqual(run.call_args.args[0][:5], [*prefix, "container", "inspect"])
        self.assertEqual(command[:4], [*prefix, "exec"])
        self.assertIn(container_id, command)
        self.assertNotIn("fixture-name", command)

    def test_pinned_engine_reused_for_both_writes_and_lookup(self):
        supplement = load("group25_fixture", "test-bootstrap-group25-stage.py")
        with tempfile.TemporaryDirectory() as directory:
            inspected, sources = supplement.synthetic_candidate(directory)
        report = inspected[0]
        expected_core = sum(report["catalogAudit"]["records"].values())
        expected_group = report["group25Audit"]["records"]
        prefix = ["podman", "--url", "unix:///tmp/fixture/podman.sock"]
        container_id = "a" * 64
        replies = [f"CATALOG_STAGED_DISABLED:1:{report['files']}:{expected_core}",
                   f"GROUP25_STAGED_DISABLED:1:{len(sources)}:{expected_group}", "1"]
        outputs = [value for receipt in replies for value in (container_id + " true", receipt)]
        with patch.dict(os.environ, {"MYSQL_PWD": "fixture"}, clear=True), \
             patch.object(stage.bootstrap_engine, "local_engine", side_effect=AssertionError("rediscovery")), \
             patch.object(stage.bootstrap_engine, "validated_mysql_command",
                          wraps=stage.bootstrap_engine.validated_mysql_command) as validated, \
             patch.object(subprocess, "run", side_effect=[subprocess.CompletedProcess([], 0, s) for s in outputs]) as run:
            receipts = [
                stage.persist("fixture", 91001, "v1", inspected, engine_prefix=prefix),
                supplement.group_stage.persist("fixture", 91001, "v1", inspected, sources, engine_prefix=prefix),
                lookup.verify("fixture", 91001, "v1", inspected, "定额目录.csv", 1, engine_prefix=prefix),
            ]
        self.assertEqual([r["candidateId"] for r in receipts], ["1"] * 3)
        self.assertEqual(validated.call_args_list, [call("fixture", prefix, stage.DB)] * 3)
        for request in run.call_args_list[::2]:
            self.assertEqual(request.args[0][:5], [*prefix, "container", "inspect"])
        for request in run.call_args_list[1::2]:
            self.assertEqual(request.args[0][:7], [*prefix, "exec", "-i", "-e", "MYSQL_PWD"])
            self.assertEqual(request.args[0][7], container_id)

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

    def test_lookup_exact_source_keys_and_read_only_statements(self):
        with tempfile.TemporaryDirectory() as d:
            inspected = candidate(d)
            for name, keys in [("定额库.csv", [b"Q", b"", b""]),
                               ("定额目录.csv", [b"Q", b"001", b""]),
                               ("标准消耗.csv", [b"Q", b"001", b"001"])]:
                sql = lookup.lookup_query(inspected, 91001, "fixture-v1", name, 1)
                statements = [stmt.strip().split()[0] for stmt in sql.split(";") if stmt.strip()]
                self.assertEqual(statements, ["START", "SELECT", "COMMIT"])
                self.assertIn("START TRANSACTION READ ONLY", sql)
                for i, key in enumerate(keys, 1):
                    self.assertIn(f"r.key{i}={stage.literal(key)}", sql)
                self.assertNotIn("0.0000000000000000001", sql)

    def test_lookup_rejects_unknown_source_location_and_ambiguous_receipt(self):
        with tempfile.TemporaryDirectory() as d:
            inspected = candidate(d)
            for name, number in [("unmapped.csv", 1), ("定额目录.csv", 0), ("定额目录.csv", 2)]:
                with self.assertRaises(ValueError):
                    lookup.lookup_query(inspected, 91001, "test", name, number)
            for output in ["", "1\n2\n", "01", "untrusted row text"]:
                with patch.object(lookup.stage, "disposable_mysql_command", return_value=["mysql"]), \
                     patch.object(lookup.subprocess, "run", return_value=subprocess.CompletedProcess([], 0, output)), \
                     self.assertRaisesRegex(ValueError, "^STAGED_RECORD_NOT_CONFIRMED$"):
                    lookup.verify("test", 91001, "test", inspected, "定额目录.csv", 1)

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
        def verify_row(tenant, version, package):
            return lookup.verify(container, tenant, version, package, "标准消耗.csv", 1)

        def expect_lookup_rejection(tenant, version, package):
            try:
                verify_row(tenant, version, package)
            except ValueError as e:
                assert_eq(str(e), "STAGED_RECORD_NOT_CONFIRMED")
            else:
                raise RuntimeError("EXPECTED_CATALOG_LOOKUP_REJECTION")

        assert_eq(verify_row(91001, "fixture-zip-v1", inspected)["candidateId"], a["candidateId"])
        assert_eq(verify_row(91002, "fixture-zip-v1", inspected)["candidateId"], other["candidateId"])
        expect_lookup_rejection(91003, "fixture-zip-v1", inspected)
        expect_lookup_rejection(91001, "unknown-version", inspected)
        expect_lookup_rejection(91001, "FIXTURE-ZIP-V1", inspected)
        expect_lookup_rejection(91001, "fixture-zip-v1", candidate(d, changed=True))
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
        # Full-size authored catalog: 38 file metadata rows and exactly 97,866 catalog rows.
        large = candidate(d, large=True)
        assert_eq(sum(large[0]["catalogAudit"]["records"].values()), 97866)
        full = stage.persist(container, 91001, "fixture-full-scale-v1", large)
        full_id = int(full["candidateId"])
        assert_eq(mysql(f"SELECT COUNT(*) FROM wcp_bootstrap_catalog_record WHERE tenant_id=91001 AND candidate_id={full_id};"), "97866")
        assert_eq(mysql(f"SELECT COUNT(*) FROM wcp_bootstrap_candidate_file WHERE tenant_id=91001 AND candidate_id={full_id};"), "38")
        assert_eq(stage.persist(container, 91001, "fixture-full-scale-v1", large), full)
        print("WCP-BOOTSTRAP CATALOG_STAGE_97866_ROWS_FULL_READBACK_AND_REPLAY PASS (synthetic scale, no native data)")
        sample_count = 0
        for catalog_name, row_count in large[0]["catalogAudit"]["records"].items():
            for record_no in sorted({1, row_count}):
                receipt = lookup.verify(container, 91001, "fixture-full-scale-v1", large, catalog_name, record_no)
                assert_eq(receipt["candidateId"], full["candidateId"])
                assert_eq((receipt["catalog"], receipt["recordNo"]), (catalog_name, record_no))
                sample_count += 1
        assert_eq(sample_count, 14)
        print("WCP-BOOTSTRAP FULL_SCALE_14_FIRST_LAST_SOURCE_KEYS_READ_ONLY PASS (seven synthetic catalogs)")
        # Corruption must not be silently repaired by a same-version retry.
        mysql(f"UPDATE wcp_bootstrap_catalog_record SET payload=X'7b7d' WHERE {scope} AND source_path={path};")
        blocked(91001, "fixture-zip-v1", inspected)
        expect_lookup_rejection(91001, "fixture-zip-v1", inspected)
        mysql(f"UPDATE wcp_bootstrap_catalog_record SET payload_sha256=SHA2(payload,256) "
              f"WHERE {scope} AND source_path={path};")
        expect_lookup_rejection(91001, "fixture-zip-v1", inspected)
        assert_eq(mysql(f"SELECT HEX(payload) FROM wcp_bootstrap_catalog_record WHERE {scope} AND source_path={path};"), "7B7D")
    print("WCP-BOOTSTRAP READ_ONLY_EXACT_ROW_SCOPE_AND_CORRUPTION_CHECK PASS (synthetic)")
    print("WCP-BOOTSTRAP CATALOG_STAGE_38_FILES_7_ROWS_REPLAY_CONFLICT_ROLLBACK_SCOPE_READBACK PASS (synthetic)")

if __name__ == "__main__":
    if sys.argv[1:] == ["--mysql"]:
        mysql_smoke()
    else:
        unittest.main()
