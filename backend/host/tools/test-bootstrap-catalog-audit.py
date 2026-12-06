import csv
import io
import unittest
from bootstrap_catalog_audit import SPEC, REQUIRED, audit

def fixture():
    values = {"库标识": "Q", "工料机库标识": "R", "库名称": "fixture",
              "章节编号": "01", "上级章节编号": "", "章节名称": "chapter",
              "定额编号": "001", "定额名称": "quota", "定额单位": "100m3",
              "定额基价": "0.00", "来源ID": "001", "类型编号": "0",
              "上级类型编号": "", "类型名称": "type", "工料机编号": "001",
              "名称": "resource", "单位": "unit", "类型": "0", "基价": "",
              "消耗量": "0.001", "仅计量": "0", "发布状态": "可发布"}
    return {name: [dict(values)] for name in SPEC}

def encode(data):
    out = {}
    for name, records in data.items():
        fields = list(dict.fromkeys(SPEC[name] + REQUIRED[name] + ("发布状态",)))
        stream = io.StringIO(newline="")
        writer = csv.DictWriter(stream, fieldnames=fields, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(records)
        out[name] = stream.getvalue().encode()
    return out

class AuditTest(unittest.TestCase):
    def test_closed(self):
        r = audit(encode(fixture()))
        self.assertEqual(r["status"], "CATALOG_RELATION_PASS")
        self.assertEqual(sum(r["records"].values()), 7)
        self.assertIs(r["calculationAllowed"], False)

    def test_duplicate(self):
        f = fixture()
        f["定额目录.csv"] *= 2
        self.assertEqual(audit(encode(f))["issues"]["定额目录.csv:DUPLICATE_KEY"], 1)

    def test_wrong_resource_library(self):
        f = fixture()
        f["标准消耗.csv"][0]["工料机库标识"] = "OTHER"
        self.assertEqual(audit(encode(f))["issues"]["标准消耗.csv:RESOURCE_LIBRARY_MISMATCH"], 1)

    def test_orphan_chapter(self):
        f = fixture()
        f["定额目录.csv"][0]["章节编号"] = "missing"
        self.assertEqual(audit(encode(f))["issues"]["定额目录.csv:MISSING_定额章节.csv"], 1)

    def test_cycle(self):
        f = fixture()
        f["定额章节.csv"][0]["上级章节编号"] = "01"
        self.assertEqual(audit(encode(f))["issues"]["定额章节.csv:PARENT_CYCLE"], 1)

    def test_distinct_consumption_lines(self):
        f = fixture()
        f["标准消耗.csv"].append(dict(f["标准消耗.csv"][0], 来源ID="002"))
        self.assertEqual(audit(encode(f))["status"], "CATALOG_RELATION_PASS")

if __name__ == "__main__":
    unittest.main()
