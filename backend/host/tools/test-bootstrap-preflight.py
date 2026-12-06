from contextlib import redirect_stderr, redirect_stdout
import csv
import hashlib
import importlib.util
import io
import json
import os
from pathlib import Path
import stat
import sys
import tempfile
import unittest
from unittest.mock import patch
import warnings
import zipfile


def load(name, filename):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).with_name(filename))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


p = load("preflight", "bootstrap-preflight.py")

class PreflightTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.path = Path(self.tmp.name) / "candidate.zip"
        self.data = "编号,发布状态\r\n001,可发布\r\n002,保留\r\n".encode()
        self.files = [{"path": f"synthetic/{i}.csv", "gitBlob": p.git_blob(self.data),
                       "bytes": len(self.data), "role": "CANDIDATE_DISABLED"} for i in range(38)]
        self.raw = json.dumps({"format": "WCP-SOURCE-INVENTORY-1", "status": "METADATA_ONLY",
                               "sourceRevision": "a" * 40, "files": self.files}).encode()

    def write(self, change_manifest=None, change_data=None, extra=None, omit=False, link=False):
        entries = [{**f, "archivePath": "data/" + f["path"], "sha256": p.sha(self.data),
                    "records": 2, "columns": 2, "sourceStates": {"可发布": 1, "保留": 1}} for f in self.files]
        m = {"format": "WCP-BOOTSTRAP-CANDIDATE-1", "status": "CANDIDATE_DISABLED",
             "sourceRevision": "a" * 40, "inventorySha256": p.sha(self.raw),
             "adoptionAllowed": False, "calculationAllowed": False, "files": entries}
        if change_manifest:
            change_manifest(m)
        with zipfile.ZipFile(self.path, "w", compression=zipfile.ZIP_DEFLATED) as z:
            for i, f in enumerate(entries):
                if omit and i == 0:
                    continue
                name = f["archivePath"]
                if link and i == 0:
                    info = zipfile.ZipInfo(name)
                    info.create_system = 3
                    info.external_attr = (stat.S_IFLNK | 0o777) << 16
                    z.writestr(info, self.data)
                else:
                    z.writestr(name, change_data if i == 0 and change_data is not None else self.data)
            z.writestr("manifest.json", json.dumps(m, ensure_ascii=False))
            if extra:
                with warnings.catch_warnings():
                    warnings.simplefilter("ignore", UserWarning)
                    z.writestr(extra, b"x")

    def test_full_candidate(self):
        self.write()
        r = p.preflight(self.path, self.raw)
        self.assertEqual((r["files"], r["records"]), (38, 76))
        self.assertIs(r["databaseWritten"], False)
        self.assertIs(r["calculationAllowed"], False)
        self.assertEqual(r["archiveSha256"], hashlib.sha256(self.path.read_bytes()).hexdigest())

    def test_manifest_type_and_activation(self):
        for value in (0, True, "false"):
            with self.subTest(value=value):
                self.write(change_manifest=lambda m: m.update(adoptionAllowed=value))
                with self.assertRaisesRegex(ValueError, "MANIFEST_MISMATCH"):
                    p.preflight(self.path, self.raw)

    def test_wrong_counts(self):
        self.write(change_manifest=lambda m: m["files"][0].update(records=3))
        with self.assertRaisesRegex(ValueError, "MANIFEST_MISMATCH"):
            p.preflight(self.path, self.raw)

    def test_modified_data(self):
        self.write(change_data=self.data.replace(b"001", b"999"))
        with self.assertRaisesRegex(ValueError, "SOURCE_BLOB_MISMATCH"):
            p.preflight(self.path, self.raw)

    def test_unexpected_duplicate_missing_members(self):
        for kwargs in ({"extra": "data/synthetic/0.csv"}, {"extra": "../escape"}, {"omit": True}):
            with self.subTest(kwargs=kwargs):
                self.write(**kwargs)
                with self.assertRaisesRegex(ValueError, "ARCHIVE_MEMBERS_MISMATCH"):
                    p.preflight(self.path, self.raw)

    def test_symlink(self):
        self.write(link=True)
        with self.assertRaisesRegex(ValueError, "INVALID_ARCHIVE_MEMBER"):
            p.preflight(self.path, self.raw)

    def test_invalid_csv(self):
        for data in (b"a,b\n1\n", b"a,a\n1,2\n", b"a\n\x00", b"a\n\"unfinished"):
            with self.subTest(data=data):
                with self.assertRaises((ValueError, p.csv.Error)):
                    p.stats(data)

    def test_pinned_metadata(self):
        raw = p.INVENTORY.read_bytes()
        self.assertEqual(p.git_blob(raw), p.PIN)
        inv = p.trusted_inventory(raw)
        self.assertEqual(inv["sourceRevision"], p.REVISION)
        self.assertEqual(len(inv["files"]), 38)
        self.assertEqual(sum(f["bytes"] for f in inv["files"]), 18844511)

    def test_duplicate_json_keys(self):
        with self.assertRaisesRegex(ValueError, "DUPLICATE_JSON_KEY"):
            p.decode(b'{"a":1,"a":2}')

    def test_archive_limit(self):
        with self.path.open("wb") as out:
            out.truncate(p.MAX_ARCHIVE + 1)
        with self.assertRaisesRegex(ValueError, "ARCHIVE_TOO_LARGE"):
            p.preflight(self.path, self.raw)


class GroupPreflightTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.group25 = load("supplement_fixture", "test-bootstrap-group25.py")
        cls.group30 = load("conversion_fixture", "test-bootstrap-conversion.py")
        cls.group35 = load("auxiliary_fixture", "test-bootstrap-auxiliary.py")

    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.path = Path(directory.name) / "synthetic.zip"
        self.sources = {**self.group25.sources(), **self.group30.sources()}

    def cross_library_sources(self):
        catalog = self.group25.core.fixture()
        libraries = catalog["定额库.csv"]
        libraries.append(dict(libraries[0], 库标识="Q2"))
        tables = self.group30.fixture()
        actions = tables[p.conversion.ACTIONS]
        for number in range(6):
            actions.append(dict(actions[0], 库标识="Q2", 动作标识=f"cross-{number}"))
        segments = tables[p.conversion.SEGMENTS]
        segments.append(dict(segments[0], 库标识="Q2", 动作ID="cross-0"))
        return {**self.sources, **self.group30.sources(tables),
                self.group25.PREFIX + "定额库.csv": self.group25.core.encode(catalog)["定额库.csv"]}

    def run_cli(self, raw, *options):
        output = io.StringIO()
        with patch.object(sys, "argv", ["preflight", str(self.path), *options]), \
             patch.object(p, "private_inventory", return_value=raw), redirect_stdout(output):
            exit_code = p.main()
        return exit_code, json.loads(output.getvalue())

    def with_auxiliary_sources(self, source):
        combined = {**source, **self.group35.sources()}
        for name in ("定额库.csv", "定额章节.csv", "定额目录.csv"):
            path = self.group25.PREFIX + name
            reader = csv.DictReader(io.StringIO(combined[path].decode("utf-8-sig"), newline=""))
            rows = list(reader)
            rows.append(dict(rows[0], 库标识=p.auxiliary.DREDGING_LIBRARY))
            combined[path] = self.group25.csv_bytes(reader.fieldnames, rows)
        return combined

    def test_group35_opt_in_and_combined_audits_read_each_member_once(self):
        source = self.with_auxiliary_sources(self.sources)
        raw = self.group25.write_archive(self.path, source)
        self.assertNotIn("group35Audit", p.preflight(self.path, raw))
        code, solo = self.run_cli(raw, "--group35")
        self.assertEqual((code, solo["status"]), (0, "PREFLIGHT_PASS"))
        self.assertNotIn("group25Audit", solo)
        self.assertNotIn("group30Audit", solo)
        audit = solo["group35Audit"]
        self.assertEqual((audit["status"], audit["files"], audit["issues"]), ("GROUP35_STRUCTURE_AUDITED", 3, {}))
        with patch.object(p, "bounded", wraps=p.bounded) as read_member:
            code, combined = self.run_cli(raw, "--group25", "--group30", "--group35")
        names = [call.args[1].filename for call in read_member.call_args_list]
        self.assertCountEqual(names, ["manifest.json", *("data/" + path for path in source)])
        self.assertEqual((code, combined["status"]), (0, "PREFLIGHT_PASS"))
        self.assertEqual(combined["group25Audit"]["status"], "GROUP25_STRUCTURE_AUDITED")
        self.assertEqual(combined["group30Audit"]["status"], "GROUP30_STRUCTURE_AUDITED")
        self.assertEqual(combined["group35Audit"], audit)
        for result in (combined, audit):
            for flag in ("databaseWritten", "adoptionAllowed", "calculationAllowed"):
                self.assertIs(result[flag], False)

    def test_group35_failure_takes_precedence_over_group30_quarantine(self):
        source = self.with_auxiliary_sources(self.cross_library_sources())
        path = self.group25.PREFIX + "辅助定额.csv"
        for broken in (False, True):
            with self.subTest(broken=broken):
                if broken:
                    changed = source[path].replace(b"001", b"099")
                    self.assertNotEqual(changed, source[path])
                    source[path] = changed
                raw = self.group25.write_archive(self.path, source)
                manifest = p.preflight(self.path, raw)["manifestSha256"]
                with patch.object(p.conversion, "QUARANTINE_MANIFEST_SHA256", manifest):
                    code, result = self.run_cli(raw, "--group25", "--group30", "--group35")
                self.assertEqual(result["group30Audit"]["status"], "GROUP30_AUDITED_WITH_QUARANTINE")
                if broken:
                    self.assertEqual((code, result["status"]), (1, "PREFLIGHT_BLOCKED"))
                    self.assertEqual(result["group35Audit"]["status"], "GROUP35_RELATION_BLOCKED")
                else:
                    self.assertEqual((code, result["status"]), (0, "PREFLIGHT_PASS_WITH_QUARANTINE"))
                    self.assertEqual(result["group35Audit"]["status"], "GROUP35_STRUCTURE_AUDITED")

    def test_group35_split_host_list_diagnostics_through_cli(self):
        source = self.with_auxiliary_sources(self.sources)
        catalog = self.group25.core.fixture()
        quotas = catalog["定额目录.csv"]
        quotas.extend([dict(quotas[0], 定额编号="Q-only"),
                       dict(quotas[0], 库标识=p.auxiliary.DREDGING_LIBRARY),
                       dict(quotas[0], 库标识=p.auxiliary.DREDGING_LIBRARY, 定额编号="002")])
        source[self.group25.PREFIX + "定额目录.csv"] = self.group25.core.encode(catalog)["定额目录.csv"]
        tables = self.group35.fixture()
        option = tables[p.auxiliary.SPECIAL][0]
        option.update(主定额存在="0", 发布状态="待拆行")
        for cell, issues, interior, missing, other_library in [
            ("001,002,", {}, 0, 0, 0),
            ("001,,002,", {"SPECIAL_SPLIT_HOST_EMPTY_MEMBER": 1}, 1, 0, 0),
            ("001,missing,002,", {"SPECIAL_SPLIT_HOST_QUOTA_MISSING": 1}, 0, 1, 0),
            ("001,Q-only,002,", {"SPECIAL_SPLIT_HOST_QUOTA_MISSING": 1}, 0, 1, 1),
        ]:
            with self.subTest(cell=cell):
                option["主定额编号"] = cell
                raw = self.group25.write_archive(self.path, {**source, **self.group35.sources(tables)})
                code, report = self.run_cli(raw, "--group35")
                self.assertEqual((code, report["status"]),
                                 (1, "PREFLIGHT_BLOCKED") if issues else (0, "PREFLIGHT_PASS"))
                audit = report["group35Audit"]
                self.assertEqual(audit["issues"], issues)
                self.assertEqual(audit["references"]["specialSplitHostReferences"], 2)
                self.assertEqual(audit["references"]["distinctSplitHostQuotas"], 2)
                observed = audit["observations"]
                self.assertEqual(observed["splitHostTrailingEmptySlots"], 1)
                self.assertEqual(observed["splitHostLeadingEmptySlots"], 0)
                self.assertEqual(observed["splitHostInteriorEmptySlots"], interior)
                self.assertEqual(observed["splitHostNonemptyMissingReferences"], missing)
                self.assertEqual(observed["splitHostReferencesInOtherLibraries"], other_library)
                for flag in ("databaseWritten", "adoptionAllowed", "calculationAllowed"):
                    self.assertIs(audit[flag], False)

    def test_group35_requires_trusted_members_and_verified_catalog(self):
        auxiliary = self.group35.sources()
        source = self.with_auxiliary_sources(self.sources)
        member = self.group25.PREFIX + "辅助定额.csv"
        raw = self.group25.write_archive(self.path, source, roles={member: "DIAGNOSTIC_ONLY"})
        with self.assertRaisesRegex(ValueError, "GROUP35_MEMBER_ROLE_MISMATCH"):
            p.preflight(self.path, raw, group35=True)
        raw = self.group25.write_archive(self.path, source, changed_bytes={member: source[member][:-1] + b"!"})
        with self.assertRaisesRegex(ValueError, "SOURCE_BLOB_MISMATCH"):
            p.preflight(self.path, raw, group35=True)
        del source[member]
        raw = self.group25.write_archive(self.path, source)
        with self.assertRaisesRegex(ValueError, "GROUP35_MEMBER_MISSING"):
            p.preflight(self.path, raw, group35=True)
        raw = self.group25.write_archive(self.path, auxiliary)
        with self.assertRaisesRegex(ValueError, "CATALOG_RELATION_BLOCKED"):
            p.preflight(self.path, raw, group35=True)

    def test_read_only_quarantine_is_bound_to_verified_manifest(self):
        source = self.cross_library_sources()
        raw = self.group25.write_archive(self.path, source)
        manifest = p.preflight(self.path, raw)["manifestSha256"]
        with patch.object(p.conversion, "QUARANTINE_MANIFEST_SHA256", manifest):
            code, result = self.run_cli(raw, "--group25", "--group30")
            self.assertEqual((code, result["status"]), (0, "PREFLIGHT_PASS_WITH_QUARANTINE"))
            audit = result["group30Audit"]
            self.assertEqual(audit["status"], "GROUP30_AUDITED_WITH_QUARANTINE")
            self.assertEqual(audit["issues"], {})
            self.assertEqual(audit["quarantine"]["actions"], 6)
            self.assertEqual(audit["quarantine"]["dependentSegments"], 1)
            for report in (result, audit):
                for flag in ("adoptionAllowed", "calculationAllowed", "databaseWritten"):
                    self.assertIs(report[flag], False)

            # Keep six cross-library actions but replace the identity of one action.
            path = p.conversion.PREFIX + p.conversion.ACTIONS
            source[path] = source[path].replace(b"cross-5", b"other-5")
            raw = self.group25.write_archive(self.path, source)
            code, result = self.run_cli(raw, "--group30")
            self.assertNotEqual(result["manifestSha256"], manifest)
            self.assertEqual((code, result["status"]), (1, "PREFLIGHT_BLOCKED"))
            self.assertEqual(result["group30Audit"]["issues"]["ACTION_CONDITION_LIBRARY_MISMATCH"], 6)

    def test_quarantine_cannot_clear_peer_group_block(self):
        source = self.cross_library_sources()
        change = self.group25.concrete.CHANGE
        source[change] = source[change].replace(b"001", b"999")
        raw = self.group25.write_archive(self.path, source)
        manifest = p.preflight(self.path, raw)["manifestSha256"]
        with patch.object(p.conversion, "QUARANTINE_MANIFEST_SHA256", manifest):
            code, result = self.run_cli(raw, "--group25", "--group30")
        self.assertEqual((code, result["status"]), (1, "PREFLIGHT_BLOCKED"))
        self.assertEqual(result["group25Audit"]["status"], "GROUP25_RELATION_BLOCKED")
        self.assertEqual(result["group30Audit"]["status"], "GROUP30_AUDITED_WITH_QUARANTINE")

    def test_unrecognized_or_contradictory_audit_cannot_pass_cli(self):
        raw = self.group25.write_archive(self.path, self.sources)
        for status, issues in (("UNKNOWN", {}), ("GROUP30_AUDITED_WITH_QUARANTINE", {"OTHER": 1})):
            audit = {"status": status, "issues": issues}
            with self.subTest(status=status), patch.object(p.conversion, "audit", return_value=audit):
                code, result = self.run_cli(raw, "--group30")
                self.assertEqual((code, result["status"]), (1, "PREFLIGHT_BLOCKED"))

    def test_opt_in_and_combined_audit_from_one_verified_archive(self):
        raw = self.group25.write_archive(self.path, self.sources)
        self.assertNotIn("group30Audit", p.preflight(self.path, raw))
        solo = p.preflight(self.path, raw, group30=True)
        self.assertNotIn("group25Audit", solo)
        self.assertEqual(solo["status"], "PREFLIGHT_PASS")
        self.assertEqual(solo["group30Audit"]["status"], "GROUP30_STRUCTURE_AUDITED")
        self.assertEqual(solo["group30Audit"]["files"], 5)
        output = io.StringIO()
        with patch.object(sys, "argv", ["preflight", str(self.path), "--group25", "--group30"]), \
             patch.object(p, "private_inventory", return_value=raw), redirect_stdout(output):
            self.assertEqual(p.main(), 0)
        both = json.loads(output.getvalue())
        self.assertEqual(both["group30Audit"], solo["group30Audit"])
        self.assertEqual(both["group25Audit"]["status"], "GROUP25_STRUCTURE_AUDITED")
        for result in (both, both["group30Audit"], both["group25Audit"]):
            self.assertIs(result["adoptionAllowed"], False)
            self.assertIs(result["calculationAllowed"], False)
            self.assertIs(result["databaseWritten"], False)

    def test_blocked_group_stays_blocked_even_when_peer_passes(self):
        condition = "发布数据/标准规则-v0/换算条件.csv"
        bad_condition = self.sources[condition].splitlines(keepends=True)[0]
        change = self.group25.concrete.CHANGE
        bad_change = self.sources[change].replace(b"001", b"999")
        for path, data, failed, passed in (
                (condition, bad_condition, "group30Audit", "group25Audit"),
                (change, bad_change, "group25Audit", "group30Audit")):
            with self.subTest(failed=failed):
                raw = self.group25.write_archive(self.path, {**self.sources, path: data})
                report = p.preflight(self.path, raw, group25=True, group30=True)
                self.assertEqual(report["status"], "PREFLIGHT_BLOCKED")
                self.assertTrue(report[failed]["status"].endswith("_RELATION_BLOCKED"))
                self.assertTrue(report[passed]["status"].endswith("_STRUCTURE_AUDITED"))

    def test_group30_member_role_membership_and_bytes(self):
        member = "发布数据/标准规则-v0/换算条件.csv"
        raw = self.group25.write_archive(self.path, self.sources, roles={member: "REFERENCE_ONLY"})
        error = io.StringIO()
        with patch.object(sys, "argv", ["preflight", str(self.path), "--group30"]), \
             patch.object(p, "private_inventory", return_value=raw), redirect_stderr(error):
            self.assertEqual(p.main(), 1)
        self.assertEqual(json.loads(error.getvalue()),
                         {"status": "BLOCKED", "code": "GROUP30_MEMBER_ROLE_MISMATCH", "databaseWritten": False})
        data = self.sources[member]
        raw = self.group25.write_archive(self.path, self.sources, changed_bytes={member: data[:-1] + b"!"})
        with self.assertRaisesRegex(ValueError, "SOURCE_BLOB_MISMATCH"):
            p.preflight(self.path, raw, group30=True)
        del self.sources[member]
        raw = self.group25.write_archive(self.path, self.sources)
        with self.assertRaisesRegex(ValueError, "GROUP30_MEMBER_MISSING"):
            p.preflight(self.path, raw, group30=True)

    def test_group30_requires_verified_catalog_relations(self):
        raw = self.group25.write_archive(self.path, self.group30.sources())
        with self.assertRaisesRegex(ValueError, "CATALOG_RELATION_BLOCKED"):
            p.preflight(self.path, raw, group30=True)

    def test_group30_cli_enforces_private_inventory_boundary(self):
        error = io.StringIO()
        with patch.object(sys, "argv", ["preflight", str(self.path), "--group30"]), \
             patch.dict(os.environ, {"CI": "true"}), redirect_stderr(error):
            self.assertEqual(p.main(), 1)
        self.assertEqual(json.loads(error.getvalue())["code"], "PRIVATE_LOCAL_ONLY")


if __name__ == "__main__":
    unittest.main()
