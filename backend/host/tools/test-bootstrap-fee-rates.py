"""Synthetic fee rate source and cross-standard relationship checks."""
import csv
import io
import json
import unittest

import bootstrap_fee_rates as rates


def encode(fields, rows):
    buf = io.StringIO(newline="")
    writer = csv.DictWriter(buf, fields)
    writer.writeheader()
    writer.writerows(rows)
    return buf.getvalue().encode()


def fixture():
    base = {"费率标准标识": "S", "来源ID": "1", "发布状态": "可发布"}
    return {
        rates.STANDARDS: [dict(base, 标准名称="test standard")],
        rates.ITEMS: [dict(base, 项目标识="I", 费用代号="F")],
        rates.CELLS: [dict(base, 费率项目标识="I", 费用代号="F", 工程类别="C", 费率="0.000",
                           工程等级或距离="private distance", 其他条件="private predicate")],
        rates.CONDITIONS: [dict(base, 费率项目标识="I", 费用代号="F", 条件代号="private field", 条件值="private choice")],
    }


def sources(tables=None):
    tables = fixture() if tables is None else tables
    return {rates.PREFIX + name: encode(rates.HEADERS[name], values) for name, values in tables.items()}


def files_and_entries(tables):
    files = sources(tables)
    categories = [dict(费率标准标识="S", 类别标识="C"), dict(费率标准标识="T", 类别标识="other")]
    files[rates.PREFIX + rates.CATEGORIES] = encode(
        rates.BASIS_HEADERS[rates.CATEGORIES], categories)
    entries = [{"path": rates.PREFIX + name, "records": len(values)} for name, values in tables.items()]
    entries.append({"path": rates.PREFIX + rates.CATEGORIES, "records": len(categories)})
    return files, entries


def check(tables):
    files, entries = files_and_entries(tables)
    return rates.audit(files, {}, entries)


class FeeRateTest(unittest.TestCase):
    def test_same_item_across_standards_and_distinct_rows_with_same_dimensions(self):
        tables = fixture()
        for name in (rates.STANDARDS, rates.ITEMS):
            tables[name].append(dict(tables[name][0], 费率标准标识="T", 来源ID="2"))
        tables[rates.ITEMS].append(dict(tables[rates.ITEMS][0], 项目标识="child", 上级项目标识="I", 来源ID="3"))
        tables[rates.CELLS].append(dict(tables[rates.CELLS][0], 来源ID="2"))
        tables[rates.CELLS].append(dict(tables[rates.CELLS][0], 来源ID="3", 费率项目标识="child", 费率=""))
        tables[rates.CONDITIONS].append(dict(tables[rates.CONDITIONS][0], 来源ID="2"))
        result = check(tables)
        self.assertEqual((result["status"], result["files"], result["records"]), ("GROUP41_STRUCTURE_AUDITED", 4, 10))
        self.assertEqual(result["issues"], {})
        self.assertEqual(result["references"], {"itemsWithStandard": 3, "itemParents": 1,
                                                "cellsWithItem": 3, "conditionsWithItem": 2})
        self.assertEqual(result["observations"]["standardsWithoutConditions"], 1)
        self.assertEqual(result["observations"]["itemRoots"], 2)
        self.assertEqual(result["observations"]["cellsWithBlankRate"], 1)
        self.assertEqual(result["observations"]["cellsWithKnownCategory"], 3)
        for flag in ("adoptionAllowed", "calculationAllowed", "databaseWritten"):
            self.assertIs(result[flag], False)
        self.assertNotIn("private", json.dumps(result))

    def test_optional_dimension_does_not_use_distance_or_fee_code_to_find_targets(self):
        tables = fixture()
        cell = tables[rates.CELLS][0]
        cell.update(工程类别="other", 工程等级或距离="C", 费用代号="second code", 费率="opaque text")
        tables[rates.CELLS].append(dict(cell, 来源ID="2", 工程类别=""))
        tables[rates.CONDITIONS][0]["费用代号"] = ""
        result = check(tables)
        self.assertEqual(result["issues"], {})
        observations = result["observations"]
        self.assertEqual((observations["cellsWithKnownCategory"], observations["cellsWithUnresolvedCategory"],
                          observations["cellsWithBlankCategory"]), (0, 1, 1))
        self.assertEqual((observations["cellsWithDifferentFeeCode"], observations["conditionsWithDifferentFeeCode"]),
                         (2, 1))
        for name in (rates.CELLS, rates.CONDITIONS):
            tables[name][0].update(费率项目标识="missing", 费用代号="F")
        self.assertEqual(check(tables)["issues"], {"CELL_ITEM_MISSING": 1, "CONDITION_ITEM_MISSING": 1})

    def test_references_must_resolve_in_same_standard(self):
        tables = fixture()
        tables[rates.STANDARDS].append(dict(tables[rates.STANDARDS][0], 费率标准标识="T", 来源ID="2"))
        tables[rates.ITEMS].append(dict(tables[rates.ITEMS][0], 费率标准标识="T", 项目标识="other", 来源ID="2"))
        for name in (rates.CELLS, rates.CONDITIONS):
            tables[name][0]["费率标准标识"] = "T"
        result = check(tables)
        self.assertEqual(result["status"], "GROUP41_RELATION_BLOCKED")
        self.assertEqual(result["issues"], {"CELL_ITEM_MISSING": 1, "CONDITION_ITEM_MISSING": 1})
        tables[rates.ITEMS][0]["上级项目标识"] = "other"
        for name in (rates.CELLS, rates.CONDITIONS):
            tables[name][0]["费率项目标识"] = "other"
        self.assertTrue(check(tables)["issues"])
        tables[rates.ITEMS][0]["上级项目标识"] = ""
        self.assertFalse(check(tables)["issues"])

    def test_cycles_duplicates_and_dangling_standard(self):
        tables = fixture()
        item = tables[rates.ITEMS][0]
        tables[rates.ITEMS].append(dict(item, 项目标识="J", 上级项目标识="I", 来源ID="2"))
        item["上级项目标识"] = "J"
        self.assertEqual(check(tables)["status"], "GROUP41_RELATION_BLOCKED")
        item["上级项目标识"] = ""
        tables[rates.ITEMS][1].update(项目标识="I", 上级项目标识="")
        self.assertEqual(check(tables)["status"], "GROUP41_RELATION_BLOCKED")
        tables[rates.ITEMS][1]["费率标准标识"] = "missing"
        self.assertEqual(check(tables)["issues"], {"ITEM_STANDARD_MISSING": 1})

    def test_source_id_and_publication_state(self):
        for name in rates.HEADERS:
            tables = fixture()
            tables[name][0].update(来源ID=" ", 发布状态="unknown")
            with self.subTest(name=name):
                self.assertEqual(check(tables)["issues"], {name + ":INVALID_SOURCE_ID": 1,
                                                          name + ":SOURCE_STATE_MISMATCH": 1})
        tables = fixture()
        tables[rates.CELLS].append(dict(tables[rates.CELLS][0], 费率="3"))
        self.assertEqual(check(tables)["issues"], {rates.CELLS + ":INVALID_SOURCE_ID": 1})
        tables[rates.STANDARDS].append(dict(tables[rates.STANDARDS][0], 来源ID="2"))
        self.assertIn("INVALID_STANDARD_ID", check(tables)["issues"])

    def test_inventory_dependency_and_csv_contract(self):
        tables = fixture()
        files, entries = files_and_entries(tables)
        for path in rates.PATHS | rates.DEPENDENCIES:
            with self.subTest(path=path), self.assertRaisesRegex(ValueError, "GROUP41_MEMBER_MISSING"):
                rates.audit({p: data for p, data in files.items() if p != path}, {}, entries)
        with self.assertRaisesRegex(ValueError, "GROUP41_MEMBER_MISSING"):
            rates.audit(files, {}, entries + entries[:1])
        with self.assertRaisesRegex(ValueError, "GROUP41_ROW_COUNT_MISMATCH"):
            rates.audit(files, {}, [dict(entry, records=99) if entry["path"] == rates.PREFIX + rates.ITEMS else entry
                                    for entry in entries])
        with self.assertRaisesRegex(ValueError, "GROUP41_ROW_COUNT_MISMATCH"):
            rates.audit(files, {}, entries[:-1] + [dict(entries[-1], records=0)])
        path = rates.PREFIX + rates.CELLS
        for data, error in ((b"other\n", "FEE_RATE_HEADER_MISMATCH"), (files[path] + b"short\n", "FEE_RATE_ROW_WIDTH")):
            with self.assertRaisesRegex(ValueError, error):
                rates.audit({**files, path: data}, {}, entries)
        tables[rates.CONDITIONS] = []
        self.assertEqual(check(tables)["issues"], {rates.CONDITIONS + ":EMPTY_TABLE": 1})


if __name__ == "__main__":
    unittest.main()
