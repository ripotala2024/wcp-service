"""Repository inventory checks against authored Git history and SQLite snapshots."""
from contextlib import closing, redirect_stderr, redirect_stdout
import hashlib
import importlib.util
import io
import json
import os
from pathlib import Path
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch


spec = importlib.util.spec_from_file_location("g05_repository_intake", Path(__file__).with_name("g05-intake.py"))
g = importlib.util.module_from_spec(spec)
spec.loader.exec_module(g)

SCHEMA = """
CREATE TABLE PJ_ProjectSection(Identifier TEXT,PriceRule TEXT,CostType TEXT,ProjectModel TEXT,IsTwoAndThree INT,
    PriceFileCode TEXT,RateFileCode TEXT,RegionType TEXT,ConstDistance TEXT);
CREATE TABLE PJ_TermRationFee(ProjectSection TEXT,ItemID TEXT,ItemCode TEXT,RationFileCode TEXT,IsDeleted INT);
CREATE TABLE PJ_GLJFee(ProjectSection TEXT,ItemID TEXT);
CREATE TABLE PJ_CN19WaterCoastalJJBFeeDetail(ProjectSection TEXT,ItemID TEXT);
CREATE TABLE PJ_RateFile(Identifier TEXT,FeeRateCode TEXT);
CREATE TABLE PJ_SetRate(RateFileCode TEXT,ProjectType TEXT,FeeCode TEXT);
CREATE TABLE PJ_SetDefWhere(RateFileCode TEXT,RateItemCode TEXT,FeeWhereEN TEXT,FeeWhereVal TEXT);
"""


def make_snapshot(path, kind):
    if kind == "corrupt":
        path.write_bytes(b"not a SQLite database: synthetic-private-row")
        return
    with closing(sqlite3.connect(path)) as con:
        con.executescript(SCHEMA)
        if kind != "no-items":
            con.execute("INSERT INTO PJ_RateFile VALUES('rate','standard')")
            # In 'split', item 0 has the only resource and fee rows, while
            # item 1 has the only complete context. Neither meets both tests.
            for i in range(2 if kind == "split" else 1):
                section = f"synthetic-private-row-{i}"
                region = "" if kind == "split" and i == 0 else "private-region"
                stage = "3" if kind == "wrong-stage" else "1"
                con.execute("INSERT INTO PJ_ProjectSection VALUES(?,?,?,?,0,'price','rate',?,'distance')",
                            (section, g.RULE, stage, "2", region))
                con.execute("INSERT INTO PJ_TermRationFee VALUES(?,'item','quota','library',0)", (section,))
                if i == 0:
                    con.execute("INSERT INTO PJ_GLJFee VALUES(?,'item')", (section,))
                    con.execute("INSERT INTO PJ_CN19WaterCoastalJJBFeeDetail VALUES(?,'item')", (section,))
        if kind == "missing-schema":
            con.execute("DROP TABLE PJ_SetRate")
        con.commit()


class RepositoryInventoryTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(prefix="g05-private-repo-")
        self.addCleanup(temp.cleanup)
        self.repo = Path(temp.name)
        self.git("init", "-q")
        self.git("config", "user.name", "Fixture")
        self.git("config", "user.email", "fixture@example.invalid")
        self.directory = self.repo / g.PROJECT_DIR
        self.directory.mkdir(parents=True)

    def git(self, *args):
        return subprocess.run(["git", "--no-optional-locks", "-C", str(self.repo), *args],
                              capture_output=True, text=True, check=True).stdout.strip()

    def freeze(self, kinds):
        self.pins = {}
        self.blobs = {}
        self.hashes = {}
        for kind in kinds:
            path = self.directory / f"private-title-{kind}.db"
            make_snapshot(path, kind)
            blob = self.git("hash-object", "--", str(path))
            self.blobs[kind] = blob
            self.hashes[blob] = hashlib.sha256(path.read_bytes()).hexdigest()
            self.pins[blob] = path.stat().st_size
        self.git("add", "--", ".")
        self.git("commit", "-qm", "freeze authored snapshots")
        self.revision = self.git("rev-parse", "HEAD")
        for attr, value in (("PROJECT_REV", self.revision), ("PROJECT_BLOBS", self.pins)):
            mock = patch.object(g, attr, value)
            mock.start()
            self.addCleanup(mock.stop)

    def run_cli(self, ci=False):
        stdout, stderr = io.StringIO(), io.StringIO()
        args = ["g05-intake.py", "inventory-repository", "--authorized-local-use", str(self.repo)]
        env = {key: value for key, value in os.environ.items() if key not in ("CI", "GITHUB_ACTIONS")}
        if ci:
            env.update(CI="true", GITHUB_ACTIONS="true")
        with patch.dict(os.environ, env, clear=True), patch.object(sys, "argv", args), \
                redirect_stdout(stdout), redirect_stderr(stderr):
            code = g.main()
        output = stdout.getvalue() + stderr.getvalue()
        for private_text in (str(self.repo), g.PROJECT_DIR, "private-title-", "synthetic-private-row", "private-region"):
            self.assertNotIn(private_text, output)
        receipt = json.loads(stdout.getvalue())
        for flag in ("industryAcceptance", "calculationAllowed", "issueAllowed"):
            self.assertIs(receipt[flag], False)
        return code, receipt

    def test_reads_pinned_tree_once_per_blob_despite_dirty_newer_checkout(self):
        self.freeze(("matches", "split", "wrong-stage", "no-items"))
        good = self.directory / "private-title-matches.db"
        alias = self.directory / "private-title-alias.db"
        shutil.copyfile(good, alias)
        (self.directory / "private-title-placeholder.db").touch()
        self.git("add", "--", str(self.directory))
        self.git("commit", "-qm", "add snapshot alias")
        with patch.object(g, "PROJECT_REV", self.git("rev-parse", "HEAD")):
            good.unlink()
            alias.unlink()
            self.git("add", "-u")
            self.git("commit", "-qm", "new head without matching files")
            dirty = self.directory / "private-title-split.db"
            dirty.write_bytes(b"dirty worktree copy")
            self.git("add", "--", str(dirty))
            dirty.write_bytes(b"dirty uncommitted content")
            before = (self.git("rev-parse", "HEAD"), (self.repo / ".git/index").read_bytes(),
                      self.git("status", "--porcelain"), dirty.read_bytes())
            code, r = self.run_cli()
            self.assertEqual(before, (self.git("rev-parse", "HEAD"), (self.repo / ".git/index").read_bytes(),
                                      self.git("status", "--porcelain"), dirty.read_bytes()))
        self.assertEqual((code, r["status"], r["g05Status"]), (0, "PROJECT_INVENTORY_COMPLETE", "BLOCKED"))
        self.assertEqual((r["expectedDistinctSnapshots"], r["inspectedSnapshots"]), (4, 4))
        self.assertEqual(r["emptyDatabaseEntries"], 1)
        self.assertEqual((r["snapshotsWithMatchingRows"], r["snapshotsWithoutMatchingRows"],
                          r["unassessableSnapshots"], r["rowsMeetingAllInventoryChecks"]), (1, 3, 0, 1))
        self.assertEqual(len(r["snapshots"]), 4)
        for entry in r["snapshots"]:
            self.assertEqual(entry["fileSha256"], self.hashes[entry["gitBlob"]])
            self.assertEqual(entry["status"], "INVENTORY_ONLY")
        self.assertEqual({entry["gitBlob"]: entry["rowsMeetingAllInventoryChecks"] for entry in r["snapshots"]},
                         {blob: int(kind == "matches") for kind, blob in self.blobs.items()})

    def test_complete_zero_matches_is_not_an_accepted_project(self):
        self.freeze(("split", "wrong-stage", "no-items"))
        code, r = self.run_cli()
        self.assertEqual((code, r["status"], r["g05Status"]), (0, "PROJECT_INVENTORY_COMPLETE", "BLOCKED"))
        self.assertEqual((r["snapshotsWithMatchingRows"], r["unassessableSnapshots"],
                          r["rowsMeetingAllInventoryChecks"]), (0, 0, 0))

    def test_corrupt_and_missing_schema_do_not_suppress_other_snapshots(self):
        self.freeze(("corrupt", "missing-schema", "matches", "split"))
        code, r = self.run_cli()
        self.assertEqual((code, r["status"], r["g05Status"]), (1, "PROJECT_INVENTORY_INCOMPLETE", "BLOCKED"))
        self.assertEqual((r["snapshotsWithMatchingRows"], r["snapshotsWithoutMatchingRows"],
                          r["unassessableSnapshots"], r["rowsMeetingAllInventoryChecks"]), (1, 1, 2, 1))
        self.assertEqual(len(r["snapshots"]), 4)
        by_blob = {entry["gitBlob"]: entry for entry in r["snapshots"]}
        for kind in ("corrupt", "missing-schema"):
            row = by_blob[self.blobs[kind]]
            self.assertEqual(row["status"], "BLOCKED")
            self.assertEqual(row["fileSha256"], self.hashes[self.blobs[kind]])
            self.assertIsNone(row["rowsMeetingAllInventoryChecks"])
        self.assertEqual(by_blob[self.blobs["matches"]]["rowsMeetingAllInventoryChecks"], 1)

    def test_pinned_membership_and_size_must_match(self):
        self.freeze(("matches", "split", "wrong-stage", "no-items"))
        key = self.blobs["matches"]
        fewer = dict(self.pins)
        del fewer[key]
        for altered in (fewer, {**self.pins, "0" * 40: 1}, {**self.pins, key: self.pins[key] + 1}):
            with self.subTest(pins=altered), patch.object(g, "PROJECT_BLOBS", altered):
                code, r = self.run_cli()
                self.assertEqual((code, r["status"]), (1, "BLOCKED"))

    def test_ci_refuses_local_repository_inventory(self):
        code, r = self.run_cli(ci=True)
        self.assertEqual((code, r["status"], r["code"]), (1, "BLOCKED", "PRIVATE_LOCAL_ONLY"))

    def test_committed_journal_rejects_unfrozen_snapshot(self):
        self.freeze(("matches", "split", "wrong-stage", "no-items"))
        journal = self.directory / "private-title-matches.db-wal"
        journal.write_bytes(b"synthetic-private-row")
        self.git("add", "--", str(journal))
        self.git("commit", "-qm", "capture a journal with the snapshot")
        journal.unlink()
        with patch.object(g, "PROJECT_REV", self.git("rev-parse", "HEAD")):
            code, r = self.run_cli()
        self.assertEqual((code, r["status"], r["code"]), (1, "BLOCKED", "DATABASE_NOT_FROZEN"))


if __name__ == "__main__":
    unittest.main()
