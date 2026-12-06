"""Exercise the 19 remaining sources with an authored archive; --mysql uses the probe database."""
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
import csv
import hashlib
import io
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

import bootstrap_all_sources_fixture as fixture
import bootstrap_conversion as conversion
import bootstrap_group25_stage as group25
import bootstrap_reference_audit as reference
import bootstrap_remaining_stage as remaining


core = group25.stage
CONTAINER = "wcp-mvp-mysql"
BATCH = "wcp_bootstrap_remaining_batch"
RECORD = "wcp_bootstrap_remaining_record"
ACTION = conversion.PREFIX + conversion.ACTIONS
SEGMENT = conversion.PREFIX + conversion.SEGMENTS


class RemainingFixture(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        tmp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(tmp.cleanup)
        path = Path(tmp.name) / "all-sources.zip"
        source = fixture.generated_sources(cross_library=True)
        raw = fixture.write_archive(path, source)
        cls.parent = core.pre.inspect_group25_candidate(path, raw)
        manifest = cls.parent[0][0]["manifestSha256"]
        # Only this authored manifest is accepted by the conversion policy during these tests.
        policy = patch.object(conversion, "QUARANTINE_MANIFEST_SHA256", manifest)
        policy.start()
        cls.addClassCleanup(policy.stop)
        cls.inspected, cls.files = core.pre.inspect_all_candidate(path, raw)
        prior = {core.PREFIX + name for name in core.SPEC} | group25.PATHS
        cls.expected = {}
        cls.roles = Counter()
        for source_path, data in source.items():
            if source_path in prior:
                continue
            role = reference.ROLES.get(source_path, "CANDIDATE_DISABLED")
            reader = csv.DictReader(io.StringIO(data.decode("utf-8-sig"), newline=""), strict=True)
            for number, row in enumerate(reader, 1):
                payload = json.dumps(row, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()
                flagged = (source_path == ACTION and 2 <= number <= 7) or (source_path == SEGMENT and number == 2)
                cls.expected[source_path, number] = (payload, role, int(flagged))
                cls.roles[role] += 1

    def assert_receipt(self, receipt):
        self.assertEqual(receipt["status"], "REMAINING_STAGED_DISABLED")
        self.assertEqual(receipt["manifestSha256"], self.inspected[0]["manifestSha256"])
        self.assertEqual((receipt["fileCount"], receipt["recordCount"]), (19, len(self.expected)))
        self.assertEqual(receipt["roleCounts"], dict(self.roles))
        self.assertEqual((receipt["quarantinedActions"], receipt["quarantinedSegments"]), (6, 1))
        self.assertIs(receipt["adoptionAllowed"], False)
        self.assertIs(receipt["calculationAllowed"], False)


class RemainingGenerationTest(RemainingFixture):
    def generate(self, inspected=None, files=None):
        return remaining.generate(io.StringIO(), self.inspected if inspected is None else inspected,
                                  self.files if files is None else files, 93200, "remaining-synthetic")

    def test_quarantine_recomputed_for_this_manifest(self):
        self.assert_receipt(self.generate())
        with patch.object(conversion, "QUARANTINE_MANIFEST_SHA256", "0" * 64), self.assertRaises(ValueError):
            self.generate()
        report = deepcopy(self.inspected[0])
        report["group30Audit"]["quarantine"]["dependentSegments"] = 0
        with self.assertRaises(ValueError):
            self.generate((report, *self.inspected[1:]))

    def test_partial_audit_or_replaced_source_rejected(self):
        with self.assertRaises(ValueError):
            self.generate(self.parent[0])
        for key in ("group35Audit", "group40Audit", "group41Audit", "group90Audit", "diagnosticAudit"):
            with self.subTest(group=key):
                report = deepcopy(self.inspected[0])
                report[key]["status"] = "BLOCKED"
                with self.assertRaises(ValueError):
                    self.generate((report, *self.inspected[1:]))
        del_path = reference.DIAGNOSTIC_PATH
        with self.assertRaises(ValueError):
            self.generate(files={k: v for k, v in self.files.items() if k != del_path})
        with self.assertRaises(ValueError):
            self.generate(files={**self.files, del_path: self.files[del_path] + b"\n"})


class RemainingMySQLTest(RemainingFixture):
    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.command = core.disposable_mysql_command(CONTAINER)

    def query(self, sql):
        proc = subprocess.run(self.command, input=sql, text=True, capture_output=True, check=True, timeout=30)
        return proc.stdout.strip()

    def persist(self, tenant, version):
        return remaining.persist(CONTAINER, tenant, version, self.inspected, self.files)

    def verify_rows(self, where):
        stored = self.query(f"SELECT HEX(source_path),record_no,HEX(payload),payload_sha256,role,quarantined "
                            f"FROM {RECORD} {where}")
        actual = {}
        for line in stored.splitlines():
            path, number, content, digest, role, flagged = line.split("\t")
            key = bytes.fromhex(path).decode(), int(number)
            payload = bytes.fromhex(content)
            self.assertNotIn(key, actual)
            self.assertEqual(hashlib.sha256(payload).hexdigest(), digest)
            actual[key] = (payload, role, int(flagged))
        self.assertEqual(actual, self.expected)

    def test_parent_required_concurrent_append_replay_and_each_stored_row(self):
        tenant, version = 93201, "remaining-links"
        with self.assertRaises(ValueError):
            self.persist(tenant, version)
        cid = int(core.persist(CONTAINER, tenant, version, self.parent[0])["candidateId"])
        where = f"WHERE tenant_id={tenant} AND candidate_id={cid}"
        with self.assertRaises(ValueError):
            self.persist(tenant, version)
        self.assertEqual(self.query(f"SELECT COUNT(*) FROM {BATCH} {where}"), "0")
        group25.persist(CONTAINER, tenant, version, *self.parent)
        with ThreadPoolExecutor(max_workers=2) as workers:
            pending = [workers.submit(self.persist, tenant, version) for _ in range(2)]
            first, second = (job.result(timeout=60) for job in pending)
        self.assert_receipt(first)
        self.assertEqual(first["candidateId"], str(cid))
        self.assertEqual(second, first)
        self.assertEqual(self.query(f"SELECT COUNT(*) FROM {BATCH} {where}"), "1")
        self.verify_rows(where)

        # Relabel a single reference record if the DDL permits it. Either the constraint
        # or the next replay must reject the changed association even when the bytes agree.
        ref_path = min(reference.REFERENCE_PATHS)
        ref_row = f"{where} AND source_path={core.utf8(ref_path)} AND record_no=1"
        try:
            self.query(f"UPDATE {RECORD} SET role='CANDIDATE_DISABLED' {ref_row}")
        except subprocess.CalledProcessError as exc:
            self.assertRegex(exc.stderr, r"ERROR (3819|1452) ")
        else:
            with self.assertRaises(ValueError):
                self.persist(tenant, version)
            self.query(f"UPDATE {RECORD} SET role='REFERENCE_ONLY' {ref_row}")
        selected = f"{where} AND source_path={core.utf8(ACTION)} AND record_no=2"
        self.query(f"UPDATE {RECORD} SET quarantined=0 {selected}")
        with self.assertRaises(ValueError):
            self.persist(tenant, version)
        self.query(f"UPDATE {RECORD} SET quarantined=1 {selected}")
        self.assertEqual(self.persist(tenant, version), first)
        self.query(f"UPDATE {RECORD} SET payload=X'7b7d',payload_sha256=SHA2(X'7b7d',256) {selected}")
        with self.assertRaises(ValueError):
            self.persist(tenant, version)
        self.assertEqual(self.query(f"SELECT HEX(payload) FROM {RECORD} {selected}"), "7B7D")

    def test_mid_insert_rollback_retry_and_group25_parent_drift(self):
        tenant, version = 93202, "remaining-rollback"
        cid = int(core.persist(CONTAINER, tenant, version, self.parent[0])["candidateId"])
        group25.persist(CONTAINER, tenant, version, *self.parent)
        where = f"WHERE tenant_id={tenant} AND candidate_id={cid}"
        self.query(f"DELIMITER $$\nCREATE TRIGGER reject_remaining_row BEFORE INSERT ON {RECORD} FOR EACH ROW "
                   f"BEGIN IF NEW.tenant_id={tenant} AND NEW.quarantined=1 THEN SIGNAL SQLSTATE '45000' "
                   "SET MESSAGE_TEXT='synthetic rejection'; END IF; END$$\nDELIMITER ;\n")
        try:
            with self.assertRaises(ValueError):
                self.persist(tenant, version)
            for table in (BATCH, RECORD):
                self.assertEqual(self.query(f"SELECT COUNT(*) FROM {table} {where}"), "0")
        finally:
            self.query("DROP TRIGGER reject_remaining_row")
        self.assert_receipt(self.persist(tenant, version))
        self.verify_rows(where)
        source_path = min(group25.PATHS)
        self.query("UPDATE wcp_bootstrap_group25_record SET payload=X'7b7d',payload_sha256=SHA2(X'7b7d',256) "
                   f"{where} AND source_path={core.utf8(source_path)} AND record_no=1")
        with self.assertRaises(ValueError):
            self.persist(tenant, version)
        self.verify_rows(where)


if __name__ == "__main__":
    if sys.argv[1:] == ["--mysql"]:
        unittest.main(argv=[sys.argv[0]], defaultTest="RemainingMySQLTest")
    else:
        unittest.main(defaultTest="RemainingGenerationTest")
