import csv
import importlib.util
import io
from pathlib import Path
import unittest

import bootstrap_dredging as dredge

spec = importlib.util.spec_from_file_location("catalog_fixture", Path(__file__).with_name("test-bootstrap-catalog-audit.py"))
fixture = importlib.util.module_from_spec(spec)
spec.loader.exec_module(fixture)


def source(name, **overrides):
    row = dict(库标识="Q", 工料机库标识="R", 定额编号="001", 适用章节="01, 01",
               客观影响时间率="大于10%，小于等于20%", 管线编号="001", 关联工料机编号="",
               工料机编号="", 原船机编号="001", 替换船机编号="001", 来源ID="001", 发布状态="可发布", 未发布原因="")
    row.update(overrides)
    fields = (*dredge.REQUIRED[name], "来源ID", "发布状态")
    stream = io.StringIO(newline="")
    writer = csv.DictWriter(stream, fieldnames=fields, extrasaction="ignore")
    writer.writeheader()
    writer.writerow(row)
    return stream.getvalue().encode()


class DredgingTest(unittest.TestCase):
    def setUp(self):
        self.files = {dredge.PREFIX + name: source(name) for name in dredge.REQUIRED}
        self.catalog = fixture.encode(fixture.fixture())

    def test_reference_lists_and_optional_resources(self):
        self.files[dredge.PREFIX + dredge.SHORE] = source(dredge.SHORE, 定额编号="001, 001", 工料机库标识="", 发布状态="待拆行")
        result = dredge.audit(self.files, self.catalog)
        self.assertEqual(result["issues"], {})
        self.assertEqual(result["records"], 4)
        self.assertEqual(result["references"]["levelChapterMatched"], 2)
        self.assertEqual(result["references"]["shoreQuotaMatched"], 2)
        self.assertEqual(result["references"]["shoreResourceBlank"], 1)
        self.assertEqual(result["references"]["linkedPipeResourceBlank"], 1)
        self.assertIs(result["calculationAllowed"], False)

    def test_excluded_missing_quota_cannot_hide_other_invalid_references(self):
        self.files[dredge.PREFIX + dredge.PIPE] = source(
            dredge.PIPE, 定额编号="absent", 管线编号="absent", 发布状态="不参与计算", 未发布原因="fixture")
        result = dredge.audit(self.files, self.catalog)
        self.assertEqual(result["excludedDistinctMissingQuotas"], 1)
        self.assertEqual(result["references"]["excludedPipeRowsWithMissingQuota"], 1)
        self.assertEqual(result["issues"], {"pipeResourceMissing": 1})

    def test_missing_scope_and_published_quota(self):
        self.files[dredge.PREFIX + dredge.PIPE] = source(dredge.PIPE, 库标识="other")
        result = dredge.audit(self.files, self.catalog)
        self.assertEqual(result["issues"], {"pipeQuotaMissing": 1, "疏浚排泥管线.csv:RESOURCE_LIBRARY_MISMATCH": 1})
        self.assertEqual(result["excludedDistinctMissingQuotas"], 0)

    def test_malformed_columns(self):
        self.files[dredge.PREFIX + dredge.PIPE] = b"header\nvalue\n"
        with self.assertRaisesRegex(ValueError, "DREDGING_HEADER_MISMATCH"):
            dredge.audit(self.files, self.catalog)


if __name__ == "__main__":
    unittest.main()
