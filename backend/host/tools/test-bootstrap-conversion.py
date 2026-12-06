"""Synthetic source relationships for group 30. No private archive is used."""
import csv
import io
import json
import unittest

import bootstrap_conversion as conversion


def encode(columns, rows):
    stream = io.StringIO(newline="")
    writer = csv.DictWriter(stream, columns, extrasaction="ignore")
    writer.writeheader()
    writer.writerows(rows)
    return stream.getvalue().encode()


def fixture():
    shared = {"库标识": "Q", "工料机库标识": "R", "发布状态": "可发布", "条件标识": "C",
              "动作标识": "A", "条件存在": "1", "来源ID": "009"}
    return {
        conversion.CONDITIONS: [dict(shared, 已解析="1")],
        conversion.SCOPES: [dict(shared, 定额编号="001", 展开方式="精确")],
        conversion.ACTIONS: [dict(shared, 工料机编号="fixture resource category")],
        conversion.SEGMENTS: [dict(shared, 动作ID="A", 动作存在="1", 分段类型="4")],
        conversion.REPLACEMENTS: [dict(shared, 替换标识="fixture replacement")],
    }


def sources(tables=None):
    tables = fixture() if tables is None else tables
    return {conversion.PREFIX + name: encode(conversion.HEADERS[name], rows) for name, rows in tables.items()}


def inventory(tables):
    return [{"path": conversion.PREFIX + name, "records": len(rows)} for name, rows in tables.items()]


def catalog():
    return {"定额库.csv": encode(["库标识"], [{"库标识": "Q"}, {"库标识": "Q2"}]),
            "定额目录.csv": encode(["库标识", "定额编号"], [{"库标识": "Q", "定额编号": "001"},
                                                  {"库标识": "Q2", "定额编号": "other-library-only"}])}


def check(tables):
    return conversion.audit(sources(tables), catalog(), inventory(tables))


class ConversionAuditTest(unittest.TestCase):
    def test_valid_catalog_links_report_only_aggregates(self):
        result = check(fixture())
        self.assertEqual((result["status"], result["files"], result["records"]),
                         ("GROUP30_STRUCTURE_AUDITED", 5, 5))
        self.assertEqual(result["references"], {"scopeQuotaRows": 1, "actionsWithPublishedCondition": 1,
                                                "segmentsWithPublishedAction": 1, "replacementsWithPublishedCondition": 1})
        self.assertEqual(result["segmentTypes"], {"4": 1})
        self.assertFalse(result["databaseWritten"] or result["adoptionAllowed"] or result["calculationAllowed"])
        self.assertNotIn("fixture resource category", json.dumps(result))

    def test_preserves_unresolved_conditions_and_two_distinct_exclusion_reasons(self):
        tables = fixture()
        excluded = {"发布状态": "不参与计算", "未发布原因": "author fixture"}
        condition = tables[conversion.CONDITIONS][0]
        tables[conversion.CONDITIONS].append(dict(condition, **excluded, 已解析="0", 条件标识="unresolved"))
        action = tables[conversion.ACTIONS][0]
        tables[conversion.ACTIONS].append(dict(action, **excluded, 动作标识="without-scope", 条件标识="unresolved"))
        for n in range(3):
            tables[conversion.ACTIONS].append(dict(action, **excluded, 动作标识=f"orphan{n}",
                                                   条件标识="same-missing-parent", 条件存在="0"))
        result = check(tables)
        self.assertEqual(result["issues"], {})
        self.assertEqual(result["observations"], {"excludedConditions": 1, "excludedActionsWithExcludedCondition": 1,
                                                  "excludedActionsWithMissingCondition": 3})
        self.assertEqual(result["distinctMissingActionConditions"], 1)
        tables[conversion.ACTIONS].append(dict(action, **excluded, 动作标识="cross-library",
                                              库标识="Q2", 条件标识="C", 条件存在="0"))
        result = check(tables)
        self.assertEqual(result["issues"]["ACTION_CONDITION_LIBRARY_MISMATCH"], 1)
        self.assertEqual(result["observations"]["excludedActionsWithMissingCondition"], 3)

    def test_never_reassigns_children_to_another_quota_or_library(self):
        for name, changes, code in (
            (conversion.SCOPES, {"库标识": "Q2"}, "SCOPE_REQUIRES_PUBLISHED_CONDITION"),
            (conversion.SCOPES, {"定额编号": "other-library-only"}, "SCOPE_QUOTA_MISSING_IN_LIBRARY"),
            (conversion.SCOPES, {"定额编号": "1"}, "SCOPE_QUOTA_MISSING_IN_LIBRARY"),
            (conversion.ACTIONS, {"库标识": "Q2"}, "ACTION_REQUIRES_EXCLUSION"),
            (conversion.SEGMENTS, {"动作ID": "009"}, "SEGMENT_REQUIRES_PUBLISHED_ACTION"),
            (conversion.SEGMENTS, {"库标识": "Q2"}, "SEGMENT_REQUIRES_PUBLISHED_ACTION"),
            (conversion.REPLACEMENTS, {"库标识": "Q2"}, "REPLACEMENT_REQUIRES_PUBLISHED_CONDITION"),
        ):
            with self.subTest(name=name, changes=changes):
                tables = fixture()
                tables[name][0].update(changes)
                self.assertIn(code, check(tables)["issues"])

    def test_checks_published_flags_exclusions_and_live_parents(self):
        for name, changes, code in (
            (conversion.CONDITIONS, {"已解析": "0"}, "CONDITION_RESOLUTION_FLAG_MISMATCH"),
            (conversion.SEGMENTS, {"动作存在": "0"}, "SEGMENT_ACTION_EXISTS_FLAG_MISMATCH"),
            (conversion.REPLACEMENTS, {"条件存在": "0"}, "REPLACEMENT_CONDITION_EXISTS_FLAG_MISMATCH"),
            (conversion.REPLACEMENTS, {"替换标识": ""}, "REPLACEMENT_IDENTIFIER_EMPTY"),
            (conversion.ACTIONS, {"条件存在": "0"}, "ACTION_CONDITION_EXISTS_FLAG_MISMATCH"),
            (conversion.ACTIONS, {"发布状态": "不参与计算"}, conversion.ACTIONS + ":EXCLUSION_REASON_MISSING"),
            (conversion.ACTIONS, {"发布状态": "fixture-unknown"}, conversion.ACTIONS + ":UNRECOGNIZED_SOURCE_STATE"),
            (conversion.ACTIONS, {"工料机编号": ""}, "ACTION_TARGET_EMPTY"),
            (conversion.SEGMENTS, {"分段类型": "unknown"}, "SEGMENT_TYPE_UNKNOWN"),
        ):
            with self.subTest(name=name, changes=changes):
                tables = fixture()
                tables[name][0].update(changes)
                self.assertIn(code, check(tables)["issues"])
        tables = fixture()
        tables[conversion.CONDITIONS][0].update({"已解析": "0", "发布状态": "不参与计算", "未发布原因": "reason"})
        issues = check(tables)["issues"]
        for code in ("SCOPE_REQUIRES_PUBLISHED_CONDITION", "ACTION_REQUIRES_EXCLUSION",
                     "REPLACEMENT_REQUIRES_PUBLISHED_CONDITION"):
            self.assertIn(code, issues)
        tables[conversion.ACTIONS][0].update({"发布状态": "不参与计算", "未发布原因": "reason"})
        self.assertIn("SEGMENT_REQUIRES_PUBLISHED_ACTION", check(tables)["issues"])

    def test_requires_every_published_condition_to_have_a_valid_scope(self):
        tables = fixture()
        tables[conversion.SCOPES][0]["定额编号"] = "out-of-scope"
        self.assertIn("PUBLISHED_CONDITION_WITHOUT_VALID_SCOPE", check(tables)["issues"])
        tables = fixture()
        for name in (conversion.CONDITIONS, conversion.ACTIONS, conversion.SCOPES):
            tables[name].append(tables[name][0].copy())
        issues = check(tables)["issues"]
        self.assertIn(conversion.CONDITIONS + ":DUPLICATE_IDENTIFIER", issues)
        self.assertIn(conversion.ACTIONS + ":DUPLICATE_IDENTIFIER", issues)
        self.assertIn("DUPLICATE_CONDITION_QUOTA_SCOPE", issues)
        for name in (conversion.CONDITIONS, conversion.ACTIONS):
            tables[name][-1]["库标识"] = "Q2"
        issues = check(tables)["issues"]
        self.assertIn(conversion.CONDITIONS + ":DUPLICATE_IDENTIFIER", issues)
        self.assertIn(conversion.ACTIONS + ":DUPLICATE_IDENTIFIER", issues)

    def test_checks_five_members_headers_record_counts_and_duplicate_manifest_entries(self):
        tables = fixture()
        data, entries = sources(tables), inventory(tables)
        path = conversion.PREFIX + conversion.ACTIONS
        with self.assertRaisesRegex(ValueError, "GROUP30_MEMBER_MISSING"):
            conversion.audit({k: v for k, v in data.items() if k != path}, catalog(), entries)
        with self.assertRaisesRegex(ValueError, "GROUP30_MEMBER_MISSING"):
            conversion.audit(data, catalog(), entries + entries[:1])
        with self.assertRaisesRegex(ValueError, "CONVERSION_HEADER_MISMATCH"):
            conversion.audit({**data, path: b"bad,header\n"}, catalog(), entries)
        with self.assertRaisesRegex(ValueError, "CONVERSION_ROW_WIDTH"):
            conversion.audit({**data, path: data[path] + b"T\n"}, catalog(), entries)
        with self.assertRaisesRegex(ValueError, "GROUP30_ROW_COUNT_MISMATCH"):
            conversion.audit(data, catalog(), [dict(e, records=0) for e in entries])


if __name__ == "__main__":
    unittest.main()
