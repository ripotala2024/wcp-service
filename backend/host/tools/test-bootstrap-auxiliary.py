"""Authored source relationship fixtures for auxiliary quota group 35."""
import csv
import io
import json
import unittest

import bootstrap_auxiliary as auxiliary


def encode(columns, rows):
    stream = io.StringIO(newline="")
    writer = csv.DictWriter(stream, columns)
    writer.writeheader()
    writer.writerows(rows)
    return stream.getvalue().encode()


def fixture():
    common = {"库标识": "Q", "主定额编号": "001", "辅助定额编号": "001", "来源ID": "1", "发布状态": "可发布"}
    return {
        auxiliary.RULES: [dict(common, 参数名="fixture input", 是否分段="0", 取整方式="0")],
        auxiliary.SEGMENTS: [dict(common, 已匹配辅助定额="1", 规则类型="2")],
        auxiliary.SPECIAL: [dict(common, 库标识=auxiliary.DREDGING_LIBRARY, 主定额存在="1", 选项名="authored option")],
    }


def sources(tables=None):
    tables = fixture() if tables is None else tables
    return {auxiliary.PREFIX + name: encode(auxiliary.HEADERS[name], values) for name, values in tables.items()}


def inventory(tables):
    return [{"path": auxiliary.PREFIX + name, "records": len(rows)} for name, rows in tables.items()]


def catalog():
    return {"定额库.csv": encode(["库标识"], [{"库标识": lib} for lib in ("Q", "Z", auxiliary.DREDGING_LIBRARY)]),
            "定额目录.csv": encode(["库标识", "定额编号"],
                                 [{"库标识": lib, "定额编号": q} for lib in ("Q", auxiliary.DREDGING_LIBRARY)
                                  for q in ("001", "002", "003")]
                                 + [{"库标识": "Z", "定额编号": q} for q in ("001", "009")])}


def check(tables):
    return auxiliary.audit(sources(tables), catalog(), inventory(tables))


class AuxiliaryAuditTest(unittest.TestCase):
    def test_three_independent_sources_keep_distinct_lookup_keys(self):
        tables = fixture()
        tables[auxiliary.RULES].append(dict(tables[auxiliary.RULES][0], 来源ID="2", 参数名="second input",
                                            取整方式="4", 是否分段="1"))
        tables[auxiliary.SPECIAL][0]["主定额编号"] = "003"  # No matching definition triple is required.
        result = check(tables)
        self.assertEqual((result["status"], result["files"], result["records"]), ("GROUP35_STRUCTURE_AUDITED", 3, 4))
        self.assertEqual(result["issues"], {})
        self.assertEqual(result["references"], {"ruleHostQuotas": 2, "ruleAuxiliaryQuotas": 2, "segmentsWithRule": 1,
                                                "specialAuxiliaryQuotas": 1, "specialSingleHostRows": 1,
                                                "specialSplitHostReferences": 0, "distinctSplitHostQuotas": 0})
        self.assertEqual(result["observations"]["segmentsWithMultipleRuleParameters"], 1)
        self.assertEqual(result["observations"]["rulesWithUnverifiedRounding"], 1)
        self.assertEqual(result["roundingCodes"], {"0": 1, "2": 0, "4": 1})
        self.assertEqual(result["segmentTypes"], {"2": 1, "3": 0})
        for flag in ("adoptionAllowed", "databaseWritten", "calculationAllowed"):
            self.assertIs(result[flag], False)
        self.assertNotIn("authored option", json.dumps(result))

    def test_only_explicitly_excluded_unmatched_segment_is_retained(self):
        tables = fixture()
        segment = tables[auxiliary.SEGMENTS][0]
        segment.update({"主定额编号": "source-missing", "辅助定额编号": "missing-as-well",
                        "已匹配辅助定额": "0", "发布状态": "不参与计算"})
        result = check(tables)
        self.assertEqual(result["issues"], {})
        self.assertEqual(result["observations"]["excludedUnmatchedSegments"], 1)
        self.assertEqual(result["references"]["segmentsWithRule"], 0)
        segment["发布状态"] = "可发布"
        self.assertIn("SEGMENT_RULE_MISSING", check(tables)["issues"])
        segment.update(发布状态="不参与计算", 已匹配辅助定额="1")
        self.assertIn("SEGMENT_MATCH_FLAG_MISMATCH", check(tables)["issues"])
        segment.update(主定额编号="001", 辅助定额编号="001", 已匹配辅助定额="0")
        issues = check(tables)["issues"]
        self.assertIn("SEGMENT_SOURCE_STATE_MISMATCH", issues)
        self.assertIn("SEGMENT_MATCH_FLAG_MISMATCH", issues)

    def test_split_rows_check_every_occurrence_without_adopting_or_rewriting_them(self):
        tables = fixture()
        single = tables[auxiliary.SPECIAL][0]
        for number, host in enumerate(("001, 002", "002,003"), 2):
            tables[auxiliary.SPECIAL].append(dict(single, 来源ID=str(number), 主定额编号=host, 主定额存在="0",
                                                 发布状态="待拆行", 未发布原因="authored split"))
        original = sources(tables)
        result = check(tables)
        self.assertEqual(result["issues"], {})
        self.assertEqual(result["observations"]["pendingSplitRows"], 2)
        self.assertEqual(result["references"]["specialSplitHostReferences"], 4)
        self.assertEqual(result["references"]["distinctSplitHostQuotas"], 3)
        self.assertEqual(result["references"]["specialSingleHostRows"], 1)
        self.assertEqual(original, sources(tables))
        for host, error in (("001,missing", "SPECIAL_SPLIT_HOST_QUOTA_MISSING"),
                            ("001,,002", "SPECIAL_SPLIT_HOST_EMPTY_MEMBER"),
                            ("001,", "SPECIAL_SPLIT_HOST_SINGLE_MEMBER")):
            tables[auxiliary.SPECIAL][-1]["主定额编号"] = host
            with self.subTest(host=host):
                self.assertIn(error, check(tables)["issues"])
        tables[auxiliary.SPECIAL][-1].update(主定额编号="001,002", 主定额存在="1", 发布状态="可发布")
        issues = check(tables)["issues"]
        self.assertIn("SPECIAL_HOST_EXISTS_FLAG_MISMATCH", issues)
        self.assertIn("SPECIAL_SPLIT_STATE_MISMATCH", issues)

    def test_split_boundaries_and_invalid_slots_are_reported_separately(self):
        tables = fixture()
        special = tables[auxiliary.SPECIAL][0]
        special.update(主定额存在="0", 发布状态="待拆行")
        for host, leading, trailing, blanks, matched, expected in (
                ("001,002", 0, 0, 0, 2, {}),
                (",001,002", 1, 0, 0, 2, {}),
                ("001,002, ", 0, 1, 0, 2, {}),
                (",001,001,002,", 1, 1, 0, 3, {}),
                ("001, ,002", 0, 0, 1, 2, {"SPECIAL_SPLIT_HOST_EMPTY_MEMBER": 1}),
                (",,001,002,,", 1, 1, 2, 2, {"SPECIAL_SPLIT_HOST_EMPTY_MEMBER": 2}),
                (",001,", 1, 1, 0, 1, {"SPECIAL_SPLIT_HOST_SINGLE_MEMBER": 1}),
                (" , ", 1, 1, 0, 0, {"SPECIAL_SPLIT_HOST_NO_MEMBERS": 1}),
                (",,", 1, 1, 1, 0, {"SPECIAL_SPLIT_HOST_NO_MEMBERS": 1, "SPECIAL_SPLIT_HOST_EMPTY_MEMBER": 1})):
            with self.subTest(host=host):
                special["主定额编号"] = host
                original = sources(tables)
                result = check(tables)
                self.assertEqual(result["issues"], expected)
                self.assertEqual(result["status"], "GROUP35_RELATION_BLOCKED" if expected else "GROUP35_STRUCTURE_AUDITED")
                self.assertEqual(result["references"]["specialSplitHostReferences"], matched)
                stats = result["observations"]
                self.assertEqual((stats["splitHostLeadingEmptySlots"], stats["splitHostTrailingEmptySlots"],
                                  stats["splitHostInteriorEmptySlots"]), (leading, trailing, blanks))
                self.assertEqual((stats["splitHostNonemptyMissingReferences"], stats["splitHostReferencesInOtherLibraries"]),
                                 (0, 0))
                self.assertEqual(original, sources(tables))

    def test_boundary_does_not_hide_unknown_or_cross_library_references(self):
        tables = fixture()
        tables[auxiliary.SPECIAL][0].update(主定额编号=",001,009, ,missing-code,009,", 主定额存在="0", 发布状态="待拆行")
        result = check(tables)
        self.assertEqual(result["status"], "GROUP35_RELATION_BLOCKED")
        self.assertEqual(result["issues"], {"SPECIAL_SPLIT_HOST_EMPTY_MEMBER": 1, "SPECIAL_SPLIT_HOST_QUOTA_MISSING": 3})
        self.assertEqual(result["references"]["specialSplitHostReferences"], 1)
        self.assertEqual(result["observations"]["splitHostNonemptyMissingReferences"], 3)
        self.assertEqual(result["observations"]["splitHostReferencesInOtherLibraries"], 2)
        self.assertNotIn("missing-code", json.dumps(result))

    def test_forty_trailing_delimiters_keep_all_955_verified_references(self):
        tables = fixture()
        template = dict(tables[auxiliary.SPECIAL][0], 主定额存在="0", 发布状态="待拆行")
        unique_codes = [f"fixture-{i:03}" for i in range(191)]
        occurrences = unique_codes * 5
        tables[auxiliary.SPECIAL] = [
            dict(template, 来源ID=str(i + 1), 主定额编号=",".join(occurrences[i::40]) + ",") for i in range(40)]
        catalog_files = catalog()
        catalog_files["定额目录.csv"] = encode(["库标识", "定额编号"],
            [{"库标识": auxiliary.DREDGING_LIBRARY, "定额编号": code} for code in ["001", *unique_codes]]
            + [{"库标识": "Q", "定额编号": "001"}])
        result = auxiliary.audit(sources(tables), catalog_files, inventory(tables))
        self.assertEqual(result["status"], "GROUP35_STRUCTURE_AUDITED")
        self.assertEqual(result["issues"], {})
        self.assertEqual(result["references"]["specialSplitHostReferences"], 955)
        self.assertEqual(result["references"]["distinctSplitHostQuotas"], 191)
        self.assertEqual(result["observations"]["splitHostTrailingEmptySlots"], 40)
        self.assertEqual(result["observations"]["splitHostNonemptyMissingReferences"], 0)

    def test_exact_codes_library_scope_and_source_states(self):
        for name, change, error in (
            (auxiliary.RULES, {"主定额编号": "1"}, "RULE_HOST_QUOTA_MISSING"),
            (auxiliary.RULES, {"库标识": "Z", "辅助定额编号": "002"}, "RULE_AUXILIARY_QUOTA_MISSING"),
            (auxiliary.RULES, {"库标识": "missing"}, auxiliary.RULES + ":LIBRARY_MISSING"),
            (auxiliary.RULES, {"参数名": " "}, "RULE_PARAMETER_MISSING"),
            (auxiliary.RULES, {"取整方式": "unknown"}, "RULE_ROUNDING_CODE_UNKNOWN"),
            (auxiliary.RULES, {"发布状态": "unknown"}, "RULE_SOURCE_STATE_MISMATCH"),
            (auxiliary.SEGMENTS, {"库标识": "Z"}, "SEGMENT_RULE_MISSING"),
            (auxiliary.SEGMENTS, {"规则类型": "unknown"}, "SEGMENT_TYPE_UNKNOWN"),
            (auxiliary.SPECIAL, {"库标识": "Q"}, "SPECIAL_REQUIRES_DREDGING_LIBRARY"),
            (auxiliary.SPECIAL, {"库标识": "Z", "辅助定额编号": "002"}, "SPECIAL_AUXILIARY_QUOTA_MISSING"),
            (auxiliary.SPECIAL, {"库标识": "Z", "主定额编号": "001,002", "主定额存在": "0",
                                 "发布状态": "待拆行"}, "SPECIAL_SPLIT_HOST_QUOTA_MISSING"),
            (auxiliary.SPECIAL, {"主定额编号": "002", "主定额存在": "0"}, "SPECIAL_HOST_EXISTS_FLAG_MISMATCH"),
            (auxiliary.SPECIAL, {"主定额编号": "002", "发布状态": "待拆行"}, "SPECIAL_SINGLE_STATE_MISMATCH"),
            (auxiliary.SPECIAL, {"来源ID": ""}, auxiliary.SPECIAL + ":INVALID_SOURCE_ID"),
        ):
            tables = fixture()
            tables[name][0].update(change)
            result = check(tables)
            with self.subTest(table=name, change=change):
                self.assertEqual(result["status"], "GROUP35_RELATION_BLOCKED")
                self.assertIn(error, result["issues"])

    def test_no_deduplication_of_distinct_sources_or_duplicate_source_ids(self):
        tables = fixture()
        for name in auxiliary.HEADERS:
            tables[name].append(dict(tables[name][0], 来源ID="2"))
        self.assertEqual(check(tables)["records"], 6)
        self.assertEqual(check(tables)["issues"], {})
        for name in auxiliary.HEADERS:
            tables[name][1]["来源ID"] = "1"
        result = check(tables)
        self.assertEqual(result["status"], "GROUP35_RELATION_BLOCKED")
        for name in auxiliary.HEADERS:
            self.assertEqual(result["issues"][name + ":INVALID_SOURCE_ID"], 1)

    def test_archive_members_count_and_header_contract(self):
        tables = fixture()
        files, entries = sources(tables), inventory(tables)
        path = auxiliary.PREFIX + auxiliary.SEGMENTS
        with self.assertRaisesRegex(ValueError, "GROUP35_MEMBER_MISSING"):
            auxiliary.audit({p: data for p, data in files.items() if p != path}, catalog(), entries)
        with self.assertRaisesRegex(ValueError, "GROUP35_MEMBER_MISSING"):
            auxiliary.audit(files, catalog(), entries + entries[:1])
        with self.assertRaisesRegex(ValueError, "GROUP35_ROW_COUNT_MISMATCH"):
            auxiliary.audit(files, catalog(), [dict(entry, records=99) for entry in entries])
        with self.assertRaisesRegex(ValueError, "AUXILIARY_HEADER_MISMATCH"):
            auxiliary.audit({**files, path: b"bad,header\na,b\n"}, catalog(), entries)
        with self.assertRaisesRegex(ValueError, "AUXILIARY_ROW_WIDTH"):
            auxiliary.audit({**files, path: files[path] + b"bad\n"}, catalog(), entries)
        tables[auxiliary.RULES] = []
        self.assertIn(auxiliary.RULES + ":EMPTY_TABLE", check(tables)["issues"])


if __name__ == "__main__":
    unittest.main()
