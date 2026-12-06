"""Synthetic group 25 fixtures for concrete links and source-row identity."""
import csv
import io
import json
import unittest

import bootstrap_concrete as concrete
from bootstrap_catalog_audit import REQUIRED, SPEC


def encode(columns, records):
    out = io.StringIO(newline="")
    writer = csv.DictWriter(out, columns, extrasaction="ignore")
    writer.writeheader()
    writer.writerows(records)
    return out.getvalue().encode()


class ConcreteTest(unittest.TestCase):
    def setUp(self):
        shared = {"工料机库标识": "R", "发布状态": "fixture-only", "来源ID": "private-fixture"}
        self.fixture = {
            concrete.MIX: [dict(shared, 混凝土编号="001", 组成编号="002", 用量="0.00000000000001")],
            concrete.DISTANCE: [dict(shared, 工料机编号="001", 规格="spec", 最小距离="0", 最大距离="1",
                                     系数=v, 来源ID=i, 备注=i) for v, i in (("0", "A"), ("0.00", "B"))],
            concrete.CHANGE: [dict(shared, 工料机编号="002", 变更类型="fixture-operation")],
        }
        name = "工料机.csv"
        columns = SPEC[name] + REQUIRED[name] + ("发布状态",)
        self.catalog = {name: encode(columns, [dict(shared, 工料机编号="001"), dict(shared, 工料机编号="002"),
                                               dict(shared, 工料机库标识="S", 工料机编号="003")])}

    def files(self):
        return {p: encode(concrete.COLUMNS[p], records) for p, records in self.fixture.items()}

    def test_links_distinct_source_rows_and_blank_quota_scope(self):
        r = concrete.audit(self.files(), self.catalog)
        self.assertEqual((r["status"], r["records"]), ("CONCRETE_RELATION_PASS", 4))
        self.assertEqual(r["mixtureBlankQuotaLibraryRows"], 1)
        self.assertEqual(r["matchedResourceReferences"]["混凝土配合比.csv"], {"混凝土编号": 1, "组成编号": 1})
        self.assertEqual((r["distanceRanges"], r["distanceRangesWithMultipleRows"],
                          r["distanceRangesWithMultipleCoefficientTexts"]), (1, 1, 1))
        self.assertFalse(r["adoptionAllowed"] or r["calculationAllowed"])
        self.assertNotIn("private-fixture", json.dumps(r))
        self.assertNotIn("fixture-operation", json.dumps(r))

    def test_resource_code_must_match_within_library(self):
        self.fixture[concrete.MIX][0].update(混凝土编号="1", 组成编号="003")
        self.fixture[concrete.CHANGE][0].update(工料机库标识="S")
        r = concrete.audit(self.files(), self.catalog)
        self.assertEqual(r["status"], "CONCRETE_RELATION_BLOCKED")
        self.assertEqual(r["issues"], {"混凝土配合比.csv:混凝土编号:RESOURCE_REFERENCE_MISSING": 1,
                                       "混凝土配合比.csv:组成编号:RESOURCE_REFERENCE_MISSING": 1,
                                       "现拌改商品混凝土.csv:工料机编号:RESOURCE_REFERENCE_MISSING": 1})

    def test_duplicate_source_key_and_empty_table(self):
        self.fixture[concrete.DISTANCE][1]["来源ID"] = "A"
        self.fixture[concrete.CHANGE].clear()
        r = concrete.audit(self.files(), self.catalog)
        self.assertEqual(r["issues"], {"混凝土输送距离.csv:DUPLICATE_SOURCE_KEY": 1, "现拌改商品混凝土.csv:EMPTY_TABLE": 1})

    def test_missing_member_or_column_or_truncated_row(self):
        files = self.files()
        files.pop(concrete.MIX)
        with self.assertRaisesRegex(ValueError, "CONCRETE_MEMBER_MISSING"):
            concrete.audit(files, self.catalog)
        columns = concrete.COLUMNS[concrete.MIX]
        files[concrete.MIX] = encode(columns[:-1], self.fixture[concrete.MIX])
        with self.assertRaisesRegex(ValueError, "CONCRETE_HEADER_MISMATCH"):
            concrete.audit(files, self.catalog)
        files[concrete.MIX] = encode(columns, []) + b"short,line\n"
        with self.assertRaisesRegex(ValueError, "CONCRETE_ROW_WIDTH"):
            concrete.audit(files, self.catalog)


if __name__ == "__main__":
    unittest.main()
