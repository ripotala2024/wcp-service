"""Authored fixtures for the source-only precision audit."""
import csv
import io
import unittest

from bootstrap_catalog_audit import REQUIRED, SPEC
from bootstrap_precision import audit, DEFAULTS, HEADERS, PROFILE, RESOURCE


def encode(header, records):
    stream = io.StringIO(newline="")
    writer = csv.DictWriter(stream, fieldnames=header)
    writer.writeheader()
    writer.writerows(records)
    return stream.getvalue().encode("utf-8")


class PrecisionTest(unittest.TestCase):
    def setUp(self):
        self.profiles = [{"方案编号": "01", "方案名称": "fixture", "是否默认": "1"}]
        self.defaults = [{"精度方案": "01", "精度项编号": "001", "编辑与计算位数": "03",
                          "默认位数": "", "显示位数": " source text "}]
        self.rules = [{"工料机库标识": "A", "来源ID": "02", "专业": "fixture", "工料机类型": "10",
                       "单位": "", "工料机编号": ""}]
        self.catalog = {}
        for name, records in {
            "工料机库.csv": [{"工料机库标识": "A"}, {"工料机库标识": "B"}],
            "工料机类型.csv": [{"工料机库标识": "A", "类型编号": "10"}, {"工料机库标识": "B", "类型编号": "20"}],
            "工料机.csv": [{"工料机库标识": "A", "工料机编号": "002"}, {"工料机库标识": "B", "工料机编号": "003"}],
        }.items():
            self.catalog[name] = encode(SPEC[name] + REQUIRED[name] + ("发布状态",), records)

    def files(self):
        return {path: encode(HEADERS[path], records) for path, records in
                ((PROFILE, self.profiles), (DEFAULTS, self.defaults), (RESOURCE, self.rules))}

    def report(self):
        return audit(self.files(), self.catalog)

    def test_exact_keys_optional_selectors_and_digit_text(self):
        report = self.report()
        self.assertEqual(report["status"], "PRECISION_RELATION_PASS")
        self.assertEqual(report["records"], 3)
        self.assertEqual(report["recordsByFile"], {"精度方案.csv": 1, "计算精度默认.csv": 1, "工料机精度.csv": 1})
        self.assertEqual(report["emptyFieldsByFile"][RESOURCE]["工料机编号"], 1)
        self.assertEqual(report["matchedReferences"], {"PROFILE_REFERENCE": 1, "LIBRARY_REFERENCE": 1, "LIBRARY_TYPE_REFERENCE": 1})
        self.assertEqual(report["digitTextFormatsByFile"][DEFAULTS], {
            "编辑与计算位数": {"unsignedIntegerText": 1}, "默认位数": {"empty": 1}, "显示位数": {"otherText": 1}})
        self.assertIs(report["calculationAllowed"], False)
        self.assertIs(report["adoptionAllowed"], False)
        self.assertNotIn(" source text ", str(report))

    def test_profile_id_exact_and_item_keys_scoped_by_profile(self):
        self.profiles.append({"方案编号": "1"})
        self.defaults.append(dict(self.defaults[0], 精度方案="1"))
        self.assertEqual(self.report()["issues"], {})
        self.defaults.append(dict(self.defaults[0], 精度方案="1 "))
        self.assertEqual(self.report()["issues"], {"MISSING_PROFILE_REFERENCE": 1})
        self.defaults.append(self.defaults[0])
        self.assertEqual(self.report()["issues"]["DUPLICATE_PROFILE_ITEM"], 1)

    def test_resource_and_type_must_reference_same_library(self):
        self.rules[0].update(工料机类型="20", 工料机编号="003")
        self.assertEqual(self.report()["issues"], {"MISSING_LIBRARY_TYPE_REFERENCE": 1, "MISSING_LIBRARY_RESOURCE_REFERENCE": 1})
        self.rules[0].update(工料机类型="10", 工料机编号="002")
        self.assertEqual(self.report()["matchedReferences"]["LIBRARY_RESOURCE_REFERENCE"], 1)

    def test_source_identity_and_repeated_selectors(self):
        self.rules.append(dict(self.rules[0], 来源ID="03", 工料机编号="002"))
        self.assertEqual(self.report()["resourceSelectorGroupsWithMultipleRows"], 1)
        self.assertEqual(self.report()["issues"], {"DUPLICATE_RESOURCE_SCOPE": 1})
        self.rules[1]["单位"] = "fixture unit"
        self.assertEqual(self.report()["issues"], {})
        self.rules.append(dict(self.rules[0]))
        self.assertEqual(self.report()["issues"], {"DUPLICATE_LIBRARY_SOURCE": 1, "DUPLICATE_RESOURCE_SCOPE": 1})
        self.profiles.append({"方案编号": " "})
        self.assertEqual(self.report()["issues"]["EMPTY_PROFILE_ID"], 1)

    def test_empty_required_scope_except_unit(self):
        self.rules[0]["专业"] = ""
        self.assertEqual(self.report()["issues"], {"EMPTY_RESOURCE_SCOPE": 1})

    def test_rejects_missing_member_repeat_header_and_bad_width(self):
        files = self.files()
        del files[PROFILE]
        with self.assertRaisesRegex(ValueError, "PRECISION_MEMBER_MISSING"):
            audit(files, self.catalog)
        files[PROFILE] = encode(("方案编号", "方案编号", "是否默认", "发布状态"), [])
        with self.assertRaisesRegex(ValueError, "PRECISION_HEADER_MISMATCH"):
            audit(files, self.catalog)
        files[PROFILE] = self.files()[PROFILE] + b"x,y,z\r\n"
        with self.assertRaisesRegex(ValueError, "PRECISION_ROW_WIDTH"):
            audit(files, self.catalog)


if __name__ == "__main__":
    unittest.main()
