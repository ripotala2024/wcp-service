"""Synthetic group 25 staging tests. --mysql exercises the disposable probe schema."""
import csv
from concurrent.futures import ThreadPoolExecutor
import hashlib
import importlib.util
import io
import json
from pathlib import Path
import select
import subprocess
import sys
import tempfile
import time
import unittest

import bootstrap_group25_stage as group_stage
from bootstrap_concrete import MIX


def load(name, filename):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).with_name(filename))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


fixture = load("group_fixture", "test-bootstrap-group25.py")
core_stage = load("core_stage", "bootstrap-stage.py")
CONTAINER = "wcp-mvp-mysql"
BATCH = "wcp_bootstrap_group25_batch"
RECORD = "wcp_bootstrap_group25_record"


def synthetic_candidate(directory, *, changed=False):
    """Standalone synthetic archive for the stdlib tests and the disposable rehearsal."""
    path = Path(directory) / "synthetic-group25.zip"
    sources = fixture.sources()
    if changed:
        sources[MIX] = sources[MIX].replace(b"0.0000000000000000001", b"0.0000000000000000002")
    raw = fixture.write_archive(path, sources)
    return fixture.pre.inspect_group25_candidate(path, raw)


class Group25StageTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.inspected, self.files = synthetic_candidate(directory.name)

    def generate(self, inspected=None, files=None, tenant=93000, version="synthetic-v1"):
        out = io.StringIO()
        count = group_stage.generate(out, self.inspected if inspected is None else inspected,
                                     self.files if files is None else files, tenant, version)
        return count, out.getvalue()

    def test_verified_rows_and_transaction(self):
        count, sql = self.generate()
        self.assertEqual(count, 13)
        self.assertEqual(len(self.files), 12)
        self.assertIn("START TRANSACTION", sql)
        self.assertIn("COMMIT;", sql)
        self.assertNotIn("0.0000000000000000001", sql)
        self.assertNotIn("outside-catalog", sql)

    def test_changed_bytes_or_missing_member_rejected(self):
        changed = self.files[MIX].replace(b"0.0000000000000000001", b"0.0000000000000000002")
        self.assertNotEqual(changed, self.files[MIX])
        with self.assertRaises(ValueError):
            self.generate(files={**self.files, MIX: changed})
        with self.assertRaises(ValueError):
            self.generate(files={k: b for k, b in self.files.items() if k != MIX})

    def test_blocked_report_and_invalid_scope_rejected(self):
        for tenant, version in [(0, "test"), (93000, "bad scope")]:
            with self.subTest(tenant=tenant, version=version), self.assertRaises(ValueError):
                self.generate(tenant=tenant, version=version)
        self.inspected[0]["group25Audit"]["status"] = "GROUP25_RELATION_BLOCKED"
        with self.assertRaises(ValueError):
            self.generate()


class Group25MySQLTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        directory = tempfile.TemporaryDirectory()
        cls.addClassCleanup(directory.cleanup)
        cls.good = synthetic_candidate(directory.name)
        cls.changed = synthetic_candidate(directory.name, changed=True)
        cls.command = core_stage.disposable_mysql_command(CONTAINER)

    def query(self, sql):
        result = subprocess.run(self.command, input=sql, text=True, capture_output=True, check=True, timeout=30)
        return result.stdout.strip()

    def core(self, tenant, version, package):
        return core_stage.persist(CONTAINER, tenant, version, package[0])

    def stage(self, tenant, version, package):
        return group_stage.persist(CONTAINER, tenant, version, *package)

    def assert_counts(self, tenant, cid, batches, records):
        where = f"WHERE tenant_id={tenant} AND candidate_id={int(cid)}"
        self.assertEqual(self.query(f"SELECT COUNT(*) FROM {BATCH} {where}"), str(batches))
        self.assertEqual(self.query(f"SELECT COUNT(*) FROM {RECORD} {where}"), str(records))

    def assert_all_rows(self, tenant, cid, files):
        # Independently read every stored field, including quoted newlines, leading zeros, blanks and an excluded source row.
        returned = self.query(f"SELECT HEX(source_path),record_no,HEX(payload),payload_sha256 FROM {RECORD} "
                              f"WHERE tenant_id={tenant} AND candidate_id={int(cid)} ORDER BY source_path,record_no")
        actual = {}
        for line in returned.splitlines():
            path_hex, number, payload_hex, digest = line.split("\t")
            key = (bytes.fromhex(path_hex).decode(), int(number))
            payload = bytes.fromhex(payload_hex)
            self.assertNotIn(key, actual)
            self.assertEqual(hashlib.sha256(payload).hexdigest(), digest)
            actual[key] = payload
        expected = {}
        for path, data in files.items():
            rows = csv.DictReader(io.StringIO(data.decode("utf-8-sig"), newline=""), strict=True)
            for number, row in enumerate(rows, 1):
                expected[path, number] = json.dumps(row, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()
        self.assertEqual(actual, expected)
        excluded = json.loads(actual[(fixture.PREFIX + fixture.dredging.PIPE, 2)])
        self.assertEqual((excluded["发布状态"], excluded["未发布原因"], excluded["定额编号"]),
                         ("不参与计算", "fixture reason", "outside-catalog"))

    def test_parent_conflict_replay_and_scope(self):
        tenant, version = 93101, "group25-synthetic-v1"
        parent = self.core(tenant, version, self.good)
        cid = parent["candidateId"]
        self.assertEqual(parent["catalogRecords"], 7)
        self.assert_counts(tenant, cid, 0, 0)
        a = self.stage(tenant, version, self.good)
        self.assertEqual((a["status"], a["candidateId"], a["fileCount"], a["recordCount"]),
                         ("GROUP25_STAGED_DISABLED", cid, 12, 13))
        self.assertEqual(a["manifestSha256"], self.good[0][0]["manifestSha256"])
        self.assertIs(a["adoptionAllowed"], False)
        self.assertIs(a["calculationAllowed"], False)
        self.assertEqual(self.stage(tenant, version, self.good), a)
        self.assert_counts(tenant, cid, 1, 13)
        self.assert_all_rows(tenant, cid, self.good[1])
        self.assertEqual(self.query(f"SELECT CONCAT_WS(':',state,file_count,record_count,manifest_sha256) "
                                    f"FROM {BATCH} WHERE tenant_id={tenant} AND candidate_id={int(cid)}"),
                         "GROUP25_STAGED_DISABLED:12:13:" + a["manifestSha256"])
        with self.assertRaises(ValueError):
            self.stage(tenant, version, self.changed)
        for separate_tenant, separate_version in ((93102, version), (tenant, "group25-synthetic-v2")):
            with self.assertRaises(ValueError):
                self.stage(separate_tenant, separate_version, self.changed)
            other = self.core(separate_tenant, separate_version, self.changed)
            other_id = self.stage(separate_tenant, separate_version, self.changed)["candidateId"]
            self.assertEqual(other_id, other["candidateId"])
            self.assertNotEqual(other_id, cid)
            self.assert_counts(separate_tenant, other_id, 1, 13)
            self.assert_all_rows(separate_tenant, other_id, self.changed[1])
            if separate_tenant != tenant:
                self.assert_counts(tenant, other_id, 0, 0)
                self.assert_counts(separate_tenant, cid, 0, 0)
        self.assert_all_rows(tenant, cid, self.good[1])

    def test_database_failure_rolls_back_and_allows_retry(self):
        tenant, version = 93103, "group25-rollback"
        cid = self.core(tenant, version, self.good)["candidateId"]
        self.query(f"DELIMITER $$\nCREATE TRIGGER reject_group25_row BEFORE INSERT ON {RECORD} FOR EACH ROW "
                   f"BEGIN IF NEW.tenant_id={tenant} AND NEW.record_no=2 THEN SIGNAL SQLSTATE '45000' "
                   "SET MESSAGE_TEXT='synthetic rejection'; END IF; END$$\nDELIMITER ;\n")
        try:
            with self.assertRaises(ValueError):
                self.stage(tenant, version, self.good)
            self.assert_counts(tenant, cid, 0, 0)
            self.assertEqual(self.query("SELECT COUNT(*) FROM wcp_bootstrap_catalog_record "
                                        f"WHERE tenant_id={tenant} AND candidate_id={int(cid)}"), "7")
        finally:
            self.query("DROP TRIGGER reject_group25_row")
        self.assertEqual(self.stage(tenant, version, self.good)["candidateId"], cid)
        self.assert_counts(tenant, cid, 1, 13)

    def test_two_database_sessions_first_append_and_parent_integrity(self):
        tenant, version = 93105, "group25-concurrent"
        parent = self.core(tenant, version, self.good)
        cid = int(parent["candidateId"])
        self.assert_counts(tenant, cid, 0, 0)
        # A third session holds the parent until both real append transactions are waiting inside InnoDB.
        command = [*self.command[:-1], "--unbuffered", self.command[-1]]
        with ThreadPoolExecutor(max_workers=2) as workers:
            with subprocess.Popen(command, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                  stderr=subprocess.DEVNULL, text=True) as lock:
                try:
                    lock.stdin.write(f"START TRANSACTION;\nSELECT id FROM wcp_bootstrap_candidate "
                                     f"WHERE id={cid} AND tenant_id={tenant} FOR UPDATE;\n")
                    lock.stdin.flush()
                    self.assertTrue(select.select([lock.stdout], [], [], 20)[0], "parent lock was not confirmed")
                    self.assertEqual(lock.stdout.readline().strip(), str(cid))
                    writes = [workers.submit(self.stage, tenant, version, self.good) for _ in range(2)]
                    deadline = time.monotonic() + 20
                    while time.monotonic() < deadline:
                        waiters = self.query("SELECT COUNT(DISTINCT w.REQUESTING_THREAD_ID) "
                                             "FROM performance_schema.data_lock_waits w "
                                             "JOIN performance_schema.data_locks r "
                                             "ON r.ENGINE=w.ENGINE AND r.ENGINE_LOCK_ID=w.REQUESTING_ENGINE_LOCK_ID "
                                             "WHERE r.OBJECT_SCHEMA=DATABASE() AND r.OBJECT_NAME='wcp_bootstrap_candidate'")
                        if int(waiters) == 2:
                            break
                        time.sleep(0.1)
                    else:
                        self.fail("two concurrent database transactions did not reach the parent lock")
                finally:
                    # Closing stdin ends this session and releases its uncommitted read lock even on assertion failures.
                    lock.stdin.close()
                    lock.wait(timeout=15)
            first, replay = (write.result(timeout=60) for write in writes)
        self.assertEqual(first, replay)
        self.assertEqual(first["candidateId"], parent["candidateId"])
        self.assert_counts(tenant, cid, 1, 13)
        self.assert_all_rows(tenant, cid, self.good[1])
        self.assertEqual(self.core(tenant, version, self.good), parent)
        core_path = core_stage.utf8(fixture.PREFIX + "工料机.csv")
        row = f"WHERE tenant_id={tenant} AND candidate_id={cid} AND source_path={core_path} AND record_no=1"
        self.query(f"UPDATE wcp_bootstrap_catalog_record SET payload=X'7b7d',payload_sha256=SHA2(X'7b7d',256) {row}")
        with self.assertRaises(ValueError):
            self.stage(tenant, version, self.good)
        self.assertEqual(self.query(f"SELECT HEX(payload) FROM wcp_bootstrap_catalog_record {row}"), "7B7D")
        self.assert_all_rows(tenant, cid, self.good[1])

    def test_replay_refuses_self_consistent_corruption(self):
        tenant, version = 93104, "group25-corruption"
        cid = self.core(tenant, version, self.good)["candidateId"]
        self.stage(tenant, version, self.good)
        row = (f"WHERE tenant_id={tenant} AND candidate_id={int(cid)} "
               f"AND source_path={core_stage.utf8(MIX)} AND record_no=1")
        self.query(f"UPDATE {RECORD} SET payload=X'7b7d',payload_sha256=SHA2(X'7b7d',256) {row}")
        with self.assertRaises(ValueError):
            self.stage(tenant, version, self.good)
        self.assertEqual(self.query(f"SELECT HEX(payload) FROM {RECORD} {row}"), "7B7D")
        self.assert_counts(tenant, cid, 1, 13)


if __name__ == "__main__":
    if sys.argv[1:] == ["--mysql"]:
        run = unittest.main(argv=[sys.argv[0]], defaultTest="Group25MySQLTest", exit=False)
        if not run.result.wasSuccessful():
            sys.exit(1)
        print("WCP-BOOTSTRAP GROUP25_12_FILES_13_ROWS_REPLAY_SCOPE_ROLLBACK_AND_CORRUPTION PASS (synthetic)")
    else:
        unittest.main(defaultTest="Group25StageTest")
