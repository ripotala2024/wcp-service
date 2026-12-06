"""Authored group 40 fixtures; no private package or business rows."""
import csv
import io
import json
import unittest

import bootstrap_fee_basis as fees


def encode(columns, rows):
    stream = io.StringIO(newline="")
    writer = csv.DictWriter(stream, columns)
    writer.writeheader()
    writer.writerows(rows)
    return stream.getvalue().encode()


def link(kind, target, enabled, state, source, stage=""):
    return {"依据标识": "B", "关联类型": kind, "关联标识": target, "计价阶段": stage,
            "首期启用": enabled, "发布状态": state, "来源ID": source}


def fixture():
    return {
        fees.BASES: [{"依据标识": "B", "依据名称": "basis", "发布状态": "可发布"}],
        fees.LINKS: [link("1", "Q", "1", "可发布", "1"), link("1", "not-exported", "0", "不参与计算", "2"),
                     link("2", "unpublished-project-table", "", "保留", "3"), link("3", "S", "1", "可发布", "4"),
                     link("4", "4", "", "保留", "5", "4")],
        fees.CATEGORIES: [{"费率标准标识": "S", "类别标识": "C", "来源ID": "1", "发布状态": "可发布"}],
        fees.ITEMS: [{"依据标识": "B", "费用标识": "F", "费用代号": "F", "表达式": "authored opaque formula",
                      "基数类型": "1", "是否计算": "1", "来源ID": "1", "发布状态": "可发布"}],
    }


def sources(tables=None):
    tables = fixture() if tables is None else tables
    return {fees.PREFIX + name: encode(fees.HEADERS[name], rows) for name, rows in tables.items()}


def standard(identifier="S"):
    return {"费率标准标识": identifier, "标准名称": "test", "发布状态": "可发布", "来源ID": "1"}


def inputs(tables=None, standards=None):
    tables = fixture() if tables is None else tables
    standards = [standard()] if standards is None else standards
    files = sources(tables)
    files[fees.STANDARD_PATH] = encode(fees.STANDARD_HEADER, standards)
    manifest = [{"path": fees.PREFIX + name, "records": len(rows)} for name, rows in tables.items()]
    manifest.append({"path": fees.STANDARD_PATH, "records": len(standards)})
    catalog = {"定额库.csv": encode(["库标识"], [{"库标识": "Q"}])}
    return files, catalog, manifest


def check(tables=None, standards=None):
    return fees.audit(*inputs(tables, standards))


class FeeBasisAuditTest(unittest.TestCase):
    def test_counts_owned_rows_and_retains_source_states(self):
        files, catalog, entries = inputs()
        files["unrelated.csv"] = b"not a group 40 member"
        entries.append({"path": "unrelated.csv", "records": 19})
        original = dict(files)
        result = fees.audit(files, catalog, entries)
        self.assertEqual((result["status"], result["files"], result["records"]), ("GROUP40_STRUCTURE_AUDITED", 4, 8))
        self.assertEqual(result["issues"], {})
        self.assertEqual(result["linkTypes"], {"1": 2, "2": 1, "3": 1, "4": 1})
        self.assertEqual(result["references"], {"linksWithBasis": 5, "publishedQuotaLibraryLinks": 1,
                                               "publishedRateStandardLinks": 1, "categoriesWithStandard": 1,
                                               "categoryParents": 0, "feeItemsWithBasis": 1, "feeItemParents": 0})
        self.assertEqual(result["observations"], {"excludedQuotaLibraryLinks": 1, "retainedProjectTableLinks": 1,
                                                  "retainedStageLinks": 1, "categoryRoots": 1, "feeItemRoots": 1,
                                                  "feeItemsWithExpression": 1, "stageLinksWithEmptyStage": 0,
                                                  "stageLinksOutsideListedStages": 0})
        self.assertEqual(files, original)
        self.assertNotIn("authored opaque formula", json.dumps(result))
        self.assertNotIn("unpublished-project-table", json.dumps(result))
        for flag in ("adoptionAllowed", "databaseWritten", "calculationAllowed"):
            self.assertIs(result[flag], False)

    def test_type_dependent_references_and_flags(self):
        cases = [(0, "关联标识", "S", "QUOTA_LINK_TARGET_MISSING"),
                 (0, "发布状态", "保留", "QUOTA_LINK_SOURCE_STATE_MISMATCH"),
                 (1, "首期启用", "1", "QUOTA_LINK_TARGET_MISSING"),
                 (1, "关联标识", "Q", "QUOTA_LINK_SOURCE_STATE_MISMATCH"),
                 (2, "首期启用", "0", "PROJECT_TABLE_LINK_SOURCE_STATE_MISMATCH"),
                 (2, "发布状态", "可发布", "PROJECT_TABLE_LINK_SOURCE_STATE_MISMATCH"),
                 (3, "关联标识", "Q", "LINK_RATE_STANDARD_MISSING"),
                 (3, "首期启用", "0", "RATE_STANDARD_LINK_SOURCE_STATE_MISMATCH"),
                 (4, "发布状态", "可发布", "STAGE_LINK_SOURCE_STATE_MISMATCH"),
                 (4, "关联标识", "5", "STAGE_LINK_ENUM_MISMATCH"),
                 (4, "关联类型", "untrusted-type", "LINK_TYPE_UNKNOWN"),
                 (4, "依据标识", "unknown", "LINK_BASIS_MISSING"),
                 (2, "关联标识", "", "LINK_TARGET_EMPTY")]
        for index, field, value, issue in cases:
            with self.subTest(field=field, value=value):
                tables = fixture()
                tables[fees.LINKS][index][field] = value
                result = check(tables)
                self.assertEqual(result["status"], "GROUP40_RELATION_BLOCKED")
                self.assertIn(issue, result["issues"])
                self.assertNotIn("untrusted-type", json.dumps(result))

    def test_stage_filter_remains_source_text(self):
        for source, empty, outside in (("1,4,", 0, 0), ("", 1, 0), ("1,2", 0, 1)):
            with self.subTest(source=source):
                tables = fixture()
                tables[fees.LINKS][-1]["计价阶段"] = source
                result = check(tables)
                self.assertEqual(result["issues"], {})
                self.assertEqual(result["observations"]["stageLinksWithEmptyStage"], empty)
                self.assertEqual(result["observations"]["stageLinksOutsideListedStages"], outside)

    def test_built_in_basis_cannot_point_to_another_published_standard(self):
        basis, correct = next(iter(fees.BASIS_STANDARDS.items()))
        tables = fixture()
        for name in (fees.BASES, fees.ITEMS, fees.LINKS):
            for row in tables[name]:
                row["依据标识"] = basis
        standards = [standard("S"), standard(correct)]
        self.assertIn("LINK_RATE_STANDARD_WRONG_BASIS", check(tables, standards)["issues"])
        tables[fees.LINKS][3]["关联标识"] = correct
        self.assertEqual(check(tables, standards)["issues"], {})

    def test_scoped_hierarchies_require_exact_keys_and_reject_cycles(self):
        for name, scope, key, parent, code in ((fees.ITEMS, "依据标识", "费用标识", "上级费用标识", "FEE_ITEM"),
                                               (fees.CATEGORIES, "费率标准标识", "类别标识", "上级类别标识", "CATEGORY")):
            with self.subTest(name=name):
                tables = fixture()
                tables[fees.BASES].append({"依据标识": "second", "发布状态": "可发布"})
                standards = [standard(), standard("second")]
                root = tables[name][0]
                child = {**root, key: "child", parent: root[key], "来源ID": "2"}
                tables[name].append(child)
                self.assertEqual(check(tables, standards)["issues"], {})
                child[scope] = "second"
                self.assertEqual(check(tables, standards)["issues"], {code + "_PARENT_MISSING": 1})
                child[scope] = root[scope]
                child[parent] = root[key] + " "
                self.assertEqual(check(tables, standards)["issues"], {code + "_PARENT_MISSING": 1})
                child[parent] = root[key]
                root[parent] = child[key]
                self.assertEqual(check(tables, standards)["issues"], {code + "_PARENT_CYCLE": 1})
                del root[parent]
                child[key] = root[key]
                self.assertIn(code + "_KEY_DUPLICATE", check(tables, standards)["issues"])

    def test_source_zero_root_is_specific_to_fee_items(self):
        tables = fixture()
        tables[fees.ITEMS][0]["上级费用标识"] = "0"
        self.assertEqual(check(tables)["issues"], {})
        self.assertEqual(check(tables)["observations"]["feeItemRoots"], 1)
        tables[fees.CATEGORIES][0]["上级类别标识"] = "0"
        self.assertEqual(check(tables)["issues"], {"CATEGORY_PARENT_MISSING": 1})
        tables[fees.CATEGORIES].append({"费率标准标识": "S", "类别标识": "0", "来源ID": "2", "发布状态": "可发布"})
        self.assertEqual(check(tables)["references"]["categoryParents"], 1)
        self.assertEqual(check(tables)["issues"], {})

    def test_missing_contexts_and_damaged_identities(self):
        cases = [(fees.CATEGORIES, "费率标准标识", "B", "CATEGORY_STANDARD_MISSING"),
                 (fees.ITEMS, "依据标识", "S", "FEE_ITEM_BASIS_MISSING"),
                 (fees.ITEMS, "费用标识", "", "FEE_ITEM_KEY_EMPTY"),
                 (fees.CATEGORIES, "发布状态", "保留", fees.CATEGORIES + ":SOURCE_STATE_MISMATCH"),
                 (fees.LINKS, "来源ID", "", fees.LINKS + ":INVALID_SOURCE_ID")]
        for name, field, value, issue in cases:
            with self.subTest(name=name, field=field):
                tables = fixture()
                tables[name][0][field] = value
                self.assertIn(issue, check(tables)["issues"])
        for name in (fees.BASES, fees.CATEGORIES, fees.ITEMS, fees.LINKS):
            tables = fixture()
            tables[name].append(dict(tables[name][0]))
            self.assertEqual(check(tables)["status"], "GROUP40_RELATION_BLOCKED")
        self.assertIn(fees.STANDARDS + ":INVALID_KEY", check(standards=[standard(), standard()])["issues"])

    def test_requires_dependency_even_though_it_is_counted_in_group_41(self):
        for name in (fees.ITEMS, fees.STANDARDS):
            with self.subTest(name=name):
                path = fees.PREFIX + name
                files, catalog, entries = inputs()
                entries.append(next(entry for entry in entries if entry["path"] == path))
                with self.assertRaisesRegex(ValueError, "GROUP40_MEMBER_MISSING"):
                    fees.audit(files, catalog, entries)
                entries.pop()
                files[path] = files[path].splitlines(keepends=True)[0]
                with self.assertRaisesRegex(ValueError, "GROUP40_ROW_COUNT_MISMATCH"):
                    fees.audit(files, catalog, entries)
                files[path] = b"unrelated,header\n"
                with self.assertRaisesRegex(ValueError, "HEADER_MISMATCH"):
                    fees.audit(files, catalog, entries)
                del files[path]
                with self.assertRaisesRegex(ValueError, "GROUP40_MEMBER_MISSING"):
                    fees.audit(files, catalog, entries)


if __name__ == "__main__":
    unittest.main()
