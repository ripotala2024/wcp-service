"""Synthetic source structures only."""
import csv
import io
import unittest

from bootstrap_subclasses import FIELDS, PATH, audit


def csv_bytes(fields, values):
    out = io.StringIO(newline="")
    writer = csv.writer(out)
    writer.writerow(fields)
    writer.writerows(values)
    return out.getvalue().encode()


def table(name, values):
    columns = {
        "工料机库.csv": ("工料机库标识", "库名称", "发布状态"),
        "工料机类型.csv": ("工料机库标识", "类型编号", "上级类型编号", "类型名称", "来源ID", "发布状态"),
        "工料机.csv": ("工料机库标识", "工料机编号", "类型", "子类"),
    }
    return csv_bytes(columns[name], values)


def subclass(code, parent, flag, source, library="R"):
    return (library, code, parent, flag, "", "", "", source, "")


def inspect(subclasses, resource_cells=()):
    catalog = {
        "工料机库.csv": table("工料机库.csv", [("R", "r", ""), ("S", "s", "")]),
        "工料机类型.csv": table("工料机类型.csv", [("R", "T", "", "type", "1", "")]),
        "工料机.csv": table("工料机.csv", resource_cells),
    }
    return audit({PATH: csv_bytes(FIELDS, subclasses)}, catalog)


class SubclassAuditTest(unittest.TestCase):
    def test_same_library_roots_chains_and_multiple_memberships(self):
        result = inspect([subclass("01", "T", "0", "A"), subclass("02", "01", "1", "B")],
                         [("R", "1", "T", "02,01"), ("R", "2", "T", ""), ("R", "3", "T", "01")])
        self.assertEqual(result["status"], "SUBCLASS_RELATION_PASS")
        self.assertEqual((result["subclassParentRows"], result["typeRootParentRows"],
                          result["typeRootParentRowsUsedByResources"]), (1, 1, 1))
        self.assertEqual(result["resourceReferences"],
                         {"blankRows": 1, "singleValueRows": 1, "multiValueRows": 1, "tokens": 3, "matchedTokens": 3})
        self.assertFalse(result["calculationAllowed"] or result["adoptionAllowed"])

    def test_unresolved_members_remain_observations_preserving_exact_text_and_scope(self):
        result = inspect([subclass("01", "T", "0", "A")],
                         [("S", "1", "", "01"), ("R", "2", "T", "1"), ("R", "3", "T", "01, 01"),
                          ("R", "4", "T", "T")])
        self.assertEqual(result["observations"], {"unmatchedSingleValueTokens": 3, "unmatchedMultiValueTokens": 1})
        self.assertEqual(result["distinctUnmatchedResourceSubclassKeys"], 4)
        self.assertEqual(result["issues"], {})

    def test_cycles_and_invalid_or_ambiguous_parents(self):
        result = inspect([subclass("a", "b", "1", "1"), subclass("b", "a", "1", "2"),
                          subclass("c", "a", "1", "3"), subclass("T", "T", "1", "4"),
                          subclass("d", "T", "0", "5", "S"), subclass("e", "b", "0", "6")])
        self.assertEqual(result["issues"], {"PARENT_CYCLE": 2, "AMBIGUOUS_PARENT": 1,
                                           "PARENT_NOT_SUBCLASS_OR_TYPE_IN_LIBRARY": 1,
                                           "PARENT_EXISTS_FLAG_MISMATCH": 1})

    def test_duplicate_source_and_keys_empty_members_and_missing_library(self):
        row = subclass("00", "T", "0", "01")
        result = inspect([row, row, subclass(" ", "T", "0", " ", "U")], [("R", "1", "T", "00,")])
        self.assertEqual(result["status"], "SUBCLASS_RELATION_BLOCKED")
        self.assertEqual(result["issues"], {"DUPLICATE_SOURCE_KEY": 1, "DUPLICATE_SUBCLASS_KEY": 1,
                                           "LIBRARY_MISSING": 1, "EMPTY_SOURCE_KEY": 1, "EMPTY_SUBCLASS_KEY": 1,
                                           "EMPTY_RESOURCE_SUBCLASS_TOKEN": 1})

    def test_empty_and_malformed_tables(self):
        self.assertEqual(inspect([])["issues"], {"EMPTY_SUBCLASS_TABLE": 1})
        with self.assertRaisesRegex(ValueError, "SUBCLASS_ROW_WIDTH"):
            inspect([("R", "short")])
        with self.assertRaisesRegex(ValueError, "SUBCLASS_MEMBER_MISSING"):
            audit({}, {})


if __name__ == "__main__":
    unittest.main()
