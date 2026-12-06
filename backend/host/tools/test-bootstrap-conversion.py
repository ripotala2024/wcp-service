"""Synthetic source relationships for group 30. No private archive is used."""
import csv
import hashlib
import io
import json
import unittest
from unittest.mock import patch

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


def check(tables, manifest_sha256=None):
    return conversion.audit(sources(tables), catalog(), inventory(tables), manifest_sha256=manifest_sha256)


def with_cross_library_actions(count=6):
    tables = fixture()
    action = tables[conversion.ACTIONS][0]
    tables[conversion.ACTIONS].extend(dict(action, 库标识="Q2", 动作标识=f"other-{i}") for i in range(count))
    segment = tables[conversion.SEGMENTS][0]
    tables[conversion.SEGMENTS].extend(dict(segment, 库标识="Q2", 动作ID="other-0") for _ in range(2))
    return tables


def fixture_digest(tables):
    # Synthetic unit-test identity. The preflight integration tests use the actual ZIP manifest.
    content_hashes = {name: hashlib.sha256(data).hexdigest() for name, data in sources(tables).items()}
    return hashlib.sha256(json.dumps(content_hashes, sort_keys=True).encode()).hexdigest()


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

    def test_all_segments_quarantined_reports_zero_normal_segments(self):
        tables = with_cross_library_actions()
        tables[conversion.SEGMENTS] = tables[conversion.SEGMENTS][1:]
        digest = fixture_digest(tables)
        with patch.object(conversion, "QUARANTINE_MANIFEST_SHA256", digest):
            result = check(tables, digest)
        self.assertEqual(result["status"], "GROUP30_AUDITED_WITH_QUARANTINE")
        self.assertEqual(result["references"]["segmentsWithPublishedAction"], 0)
        self.assertEqual(result["quarantine"], {"actions": 6, "dependentSegments": 2})

    def test_only_successfully_quarantined_source_positions_reach_staging(self):
        tables = with_cross_library_actions()
        tables[conversion.ACTIONS].reverse()
        tables[conversion.SEGMENTS].reverse()
        digest = fixture_digest(tables)

        def inspect(digest):
            positions = set()
            report = conversion.audit(sources(tables), catalog(), inventory(tables), manifest_sha256=digest,
                                      quarantined_rows=positions)
            return report["status"], positions

        expected = {(conversion.PREFIX + conversion.ACTIONS, n) for n in range(1, 7)}
        expected.update((conversion.PREFIX + conversion.SEGMENTS, n) for n in (1, 2))
        with patch.object(conversion, "QUARANTINE_MANIFEST_SHA256", digest):
            self.assertEqual(inspect(digest), ("GROUP30_AUDITED_WITH_QUARANTINE", expected))
            self.assertEqual(inspect(None), ("GROUP30_RELATION_BLOCKED", set()))
            tables[conversion.REPLACEMENTS][0]["条件存在"] = "0"
            self.assertEqual(inspect(digest), ("GROUP30_RELATION_BLOCKED", set()))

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
            (conversion.ACTIONS, {"库标识": "Q2"}, "ACTION_CONDITION_LIBRARY_MISMATCH"),
            (conversion.SEGMENTS, {"动作ID": "009"}, "SEGMENT_REQUIRES_PUBLISHED_ACTION"),
            (conversion.SEGMENTS, {"库标识": "Q2"}, "SEGMENT_REQUIRES_PUBLISHED_ACTION"),
            (conversion.REPLACEMENTS, {"库标识": "Q2"}, "REPLACEMENT_REQUIRES_PUBLISHED_CONDITION"),
        ):
            with self.subTest(name=name, changes=changes):
                tables = fixture()
                tables[name][0].update(changes)
                self.assertIn(code, check(tables)["issues"])

    def test_source_existence_flag_and_local_eligibility_are_independent(self):
        tables = with_cross_library_actions(1)
        tables[conversion.SEGMENTS] = tables[conversion.SEGMENTS][:1]
        result = check(tables)
        self.assertEqual(result["status"], "GROUP30_RELATION_BLOCKED")
        self.assertEqual(result["issues"], {"ACTION_CONDITION_LIBRARY_MISMATCH": 1})
        tables[conversion.ACTIONS][-1]["条件存在"] = "0"
        self.assertEqual(check(tables)["issues"], {"ACTION_CONDITION_LIBRARY_MISMATCH": 1,
                         "ACTION_CONDITION_EXISTS_FLAG_MISMATCH": 1})

    def test_fixed_candidate_quarantines_only_six_distinct_actions_and_their_segments(self):
        tables = with_cross_library_actions()
        pinned = fixture_digest(tables)
        with patch.object(conversion, "QUARANTINE_MANIFEST_SHA256", pinned):
            result = check(tables, pinned)
            self.assertEqual(result["status"], "GROUP30_AUDITED_WITH_QUARANTINE")
            self.assertEqual(result["issues"], {})
            self.assertEqual(result["quarantine"], {"actions": 6, "dependentSegments": 2})
            self.assertEqual(result["references"]["actionsWithPublishedCondition"], 1)
            self.assertEqual(result["references"]["segmentsWithPublishedAction"], 1)
            self.assertEqual(result["records"], 13)
            for flag in ("databaseWritten", "adoptionAllowed", "calculationAllowed"):
                self.assertIs(result[flag], False)
            for digest in (None, "0" * 64):
                strict = check(tables, digest)
                self.assertEqual(strict["status"], "GROUP30_RELATION_BLOCKED")
                self.assertEqual(strict["issues"]["ACTION_CONDITION_LIBRARY_MISMATCH"], 6)
                self.assertEqual(strict["references"]["segmentsWithPublishedAction"], 1)
            tables[conversion.ACTIONS][-1]["动作标识"] = "different-sixth-action"
            changed = fixture_digest(tables)
            self.assertNotEqual(changed, pinned)
            self.assertEqual(check(tables, changed)["status"], "GROUP30_RELATION_BLOCKED")

    def test_pinned_identity_alone_cannot_suppress_bad_counts_flags_keys_or_unrelated_issues(self):
        pinned = "f" * 64
        with patch.object(conversion, "QUARANTINE_MANIFEST_SHA256", pinned):
            for n in (0, 5, 7):
                tables = with_cross_library_actions(n)
                tables[conversion.SEGMENTS] = tables[conversion.SEGMENTS][:1]
                result = check(tables, pinned)
                self.assertEqual(result["status"], "GROUP30_RELATION_BLOCKED")
                self.assertEqual(result["quarantine"], {"actions": 0, "dependentSegments": 0})
            for change in ({"条件存在": "0"}, {"库标识": "unknown-library"},
                           {"发布状态": "不参与计算", "未发布原因": "synthetic reason"},
                           {"动作标识": "other-0"}, {"工料机编号": ""}):
                with self.subTest(change=change):
                    tables = with_cross_library_actions()
                    tables[conversion.ACTIONS][-1].update(change)
                    result = check(tables, pinned)
                    self.assertEqual(result["status"], "GROUP30_RELATION_BLOCKED")
                    self.assertEqual(result["quarantine"]["actions"], 0)
            tables = with_cross_library_actions()
            tables[conversion.REPLACEMENTS][0]["条件存在"] = "0"
            result = check(tables, pinned)
            self.assertEqual(result["status"], "GROUP30_RELATION_BLOCKED")
            self.assertEqual(result["issues"], {"REPLACEMENT_CONDITION_EXISTS_FLAG_MISMATCH": 1})
            tables = with_cross_library_actions()
            tables[conversion.SEGMENTS][-1]["动作存在"] = "0"
            self.assertIn("SEGMENT_ACTION_EXISTS_FLAG_MISMATCH", check(tables, pinned)["issues"])
            tables = with_cross_library_actions()
            tables[conversion.CONDITIONS].append(dict(tables[conversion.CONDITIONS][0], 库标识="Q3"))
            result = check(tables, pinned)
            self.assertEqual(result["status"], "GROUP30_RELATION_BLOCKED")
            self.assertEqual(result["quarantine"]["actions"], 0)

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
