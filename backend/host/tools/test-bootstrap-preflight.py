import hashlib
import importlib.util
import json
from pathlib import Path
import stat
import tempfile
import unittest
import warnings
import zipfile

spec = importlib.util.spec_from_file_location("preflight", Path(__file__).with_name("bootstrap-preflight.py"))
p = importlib.util.module_from_spec(spec)
spec.loader.exec_module(p)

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

if __name__ == "__main__":
    unittest.main()
