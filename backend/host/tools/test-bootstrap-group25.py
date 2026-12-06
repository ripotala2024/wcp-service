"""Integration tests for the opt-in group 25 audit using only authored CSV/ZIP fixtures."""
import csv
import importlib.util
import io
import json
from pathlib import Path
import tempfile
import unittest
import zipfile

import bootstrap_concrete as concrete
import bootstrap_dredging as dredging
import bootstrap_precision as precision
import bootstrap_ship_components as ships
import bootstrap_subclasses as subclasses


def load(name, filename):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).with_name(filename))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


pre = load("group_preflight", "bootstrap-preflight.py")
core = load("group_core_fixture", "test-bootstrap-catalog-audit.py")
PREFIX = "发布数据/标准规则-v0/"


def csv_bytes(columns, records):
    stream = io.StringIO(newline="")
    writer = csv.DictWriter(stream, columns, extrasaction="ignore")
    writer.writeheader()
    writer.writerows(records)
    return stream.getvalue().encode()


def sources():
    catalog = core.fixture()
    catalog["工料机.csv"][0]["子类"] = "child"
    result = {}
    for name, records in catalog.items():
        columns = core.SPEC[name] + core.REQUIRED[name] + ("发布状态",)
        if name == "工料机.csv":
            columns += ("子类",)
        result[PREFIX + name] = csv_bytes(columns, records)

    supplement = {
        ships.SHIP_PATH: {"船机编号": "001"},
        subclasses.PATH: {"子类编号": "child", "上级子类编号": "0", "上级存在": "0"},
        precision.PROFILE: {"方案编号": "profile"},
        precision.DEFAULTS: {"精度项编号": "item", "精度方案": "profile"},
        precision.RESOURCE: {"专业": "fixture", "工料机类型": "0"},
        concrete.MIX: {"混凝土编号": "001", "组成编号": "001", "用量": "0.0000000000000000001"},
        concrete.DISTANCE: {"工料机编号": "001", "备注": '合成"备注", 换行\n下一行'},
        concrete.CHANGE: {"工料机编号": "001"},
        PREFIX + dredging.LEVEL: {"适用章节": "01", "客观影响时间率": "fixture 5%"},
        PREFIX + dredging.SHORE: {"定额编号": "001", "工料机编号": "001"},
        PREFIX + dredging.PIPE: {"定额编号": "001", "管线编号": "001"},
        PREFIX + dredging.VESSEL: {"原船机编号": "001", "替换船机编号": "001"},
    }
    columns = {ships.SHIP_PATH: ships.FIELDS, subclasses.PATH: subclasses.FIELDS,
               **precision.HEADERS, **concrete.COLUMNS}
    for name, required in dredging.REQUIRED.items():
        columns[PREFIX + name] = tuple(dict.fromkeys((*required, "来源ID", "发布状态")))
    for number, (path, values) in enumerate(supplement.items()):
        row = {"库标识": "Q", "工料机库标识": "R", "来源ID": f"fixture-{number}", "发布状态": "可发布", **values}
        records = [row]
        if path == PREFIX + dredging.PIPE:
            records.append(dict(row, 来源ID="excluded", 发布状态="不参与计算", 未发布原因="fixture reason",
                                定额编号="outside-catalog"))
        result[path] = csv_bytes(columns[path], records)
    return result


def write_archive(archive, source, roles=None, changed_bytes=None):
    roles = roles or {}
    changed_bytes = changed_bytes or {}
    entries = [{"path": name, "bytes": len(data), "gitBlob": pre.git_blob(data),
                "role": roles.get(name, "CANDIDATE_DISABLED")} for name, data in source.items()]
    revision = "b" * 40
    raw = json.dumps({"format": "WCP-SOURCE-INVENTORY-1", "status": "METADATA_ONLY",
                      "sourceRevision": revision, "files": entries}).encode()
    files = [{**e, "archivePath": "data/" + e["path"], "sha256": pre.sha(source[e["path"]]),
              **pre.stats(source[e["path"]])} for e in entries]
    manifest = {"format": "WCP-BOOTSTRAP-CANDIDATE-1", "status": "CANDIDATE_DISABLED",
                "inventorySha256": pre.sha(raw), "sourceRevision": revision, "files": files,
                "adoptionAllowed": False, "calculationAllowed": False}
    with zipfile.ZipFile(archive, "w", compression=zipfile.ZIP_DEFLATED) as z:
        for name, data in source.items():
            z.writestr("data/" + name, changed_bytes.get(name, data))
        z.writestr("manifest.json", json.dumps(manifest, ensure_ascii=False))
    return raw


class Group25IntegrationTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.archive = Path(temporary.name) / "synthetic.zip"
        self.source = sources()

    def write(self, roles=None, changed_bytes=None):
        return write_archive(self.archive, self.source, roles, changed_bytes)

    def test_all_five_sections_from_one_verified_archive(self):
        report = pre.preflight(self.archive, self.write(), group25=True)
        self.assertEqual((report["status"], report["files"], report["records"]), ("PREFLIGHT_PASS", 19, 20))
        group = report["group25Audit"]
        self.assertEqual((group["status"], group["files"], group["records"]), ("GROUP25_STRUCTURE_AUDITED", 12, 13))
        sections = group["sections"]
        self.assertEqual({k: s["records"] for k, s in sections.items()},
                         {"shipComponents": 1, "subclasses": 1, "precision": 3, "concrete": 3, "dredging": 5})
        self.assertEqual(sections["dredging"]["excludedDistinctMissingQuotas"], 1)
        self.assertEqual(sections["subclasses"]["resourceReferences"]["matchedTokens"], 1)
        for result in (report, group, *sections.values()):
            self.assertIs(result["adoptionAllowed"], False)
            self.assertIs(result["calculationAllowed"], False)
        self.assertIs(group["databaseWritten"], False)
        self.assertIs(report["databaseWritten"], False)

    def test_default_and_ship_only_contracts(self):
        raw = self.write()
        default, entries, catalog = pre.inspect_candidate(self.archive, raw)
        self.assertEqual(set(catalog), set(core.SPEC))
        self.assertEqual(len(entries), 19)
        self.assertNotIn("group25Audit", default)
        self.assertNotIn("shipComponentsAudit", default)
        ship_only = pre.preflight(self.archive, raw, ship_components=True)
        self.assertNotIn("group25Audit", ship_only)
        both = pre.preflight(self.archive, raw, ship_components=True, group25=True)
        self.assertEqual(ship_only["shipComponentsAudit"], both["group25Audit"]["sections"]["shipComponents"])
        self.assertEqual(both["shipComponentsAudit"], ship_only["shipComponentsAudit"])

    def test_changed_bytes_rejected_before_relationship_checks(self):
        original = self.source[concrete.MIX]
        changed = original.replace(b"001", b"999")
        self.assertNotEqual(changed, original)
        raw = self.write(changed_bytes={concrete.MIX: changed})
        with self.assertRaisesRegex(ValueError, "SOURCE_BLOB_MISMATCH"):
            pre.preflight(self.archive, raw, group25=True)

    def test_required_table_missing_or_declared_reference_only(self):
        raw = self.write(roles={concrete.MIX: "REFERENCE_ONLY"})
        with self.assertRaisesRegex(ValueError, "GROUP_MEMBER_ROLE_MISMATCH"):
            pre.preflight(self.archive, raw, group25=True)
        del self.source[concrete.MIX]
        raw = self.write()
        with self.assertRaisesRegex(ValueError, "GROUP_MEMBER_MISSING"):
            pre.preflight(self.archive, raw, group25=True)

    def test_header_only_ship_table_blocks_source_audit(self):
        self.source[ships.SHIP_PATH] = csv_bytes(ships.FIELDS, [])
        raw = self.write()
        report = pre.preflight(self.archive, raw, group25=True)
        self.assertEqual(report["status"], "PREFLIGHT_BLOCKED")
        self.assertEqual(report["group25Audit"]["sections"]["shipComponents"]["issues"],
                         {"EMPTY_COMPOSITION": 1})

    def test_subgroup_relationship_failure_blocks_whole_preflight(self):
        self.source[concrete.CHANGE] = self.source[concrete.CHANGE].replace(b"001", b"999")
        raw = self.write()
        self.assertEqual(pre.preflight(self.archive, raw)["status"], "PREFLIGHT_PASS")
        report = pre.preflight(self.archive, raw, group25=True)
        self.assertEqual(report["status"], "PREFLIGHT_BLOCKED")
        group = report["group25Audit"]
        self.assertEqual(group["status"], "GROUP25_RELATION_BLOCKED")
        self.assertEqual(group["sections"]["concrete"]["issues"], {"现拌改商品混凝土.csv:工料机编号:RESOURCE_REFERENCE_MISSING": 1})


if __name__ == "__main__":
    unittest.main()
