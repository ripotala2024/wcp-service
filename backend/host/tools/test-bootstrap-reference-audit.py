"""Authored fixtures for the reference and diagnostic roles. No business records."""
import csv
import io
import unittest

import bootstrap_reference_audit as reference
from bootstrap_catalog_audit import REQUIRED, SPEC

PREFIX = "发布数据/标准规则-v0/"


def csv_bytes(fields, records):
    stream = io.StringIO(newline="")
    writer = csv.DictWriter(stream, fields, extrasaction="ignore")
    writer.writeheader()
    writer.writerows(records)
    return stream.getvalue().encode()


def replace_field(data, field, value):
    reader = csv.DictReader(io.StringIO(data.decode(), newline=""))
    return csv_bytes(reader.fieldnames, [dict(row, **{field: value}) for row in reader])


def sources():
    component = {"序号": "1", "库标识": reference.COASTAL_QUOTAS, "构件名称": "synthetic component",
                 "数据类型": "范围", "非预应力钢筋量_kg_per_10m3": "10~20", "来源": reference.COMPONENT_SOURCE,
                 "发布状态": "参考数据"}
    quota = {"库标识": reference.COASTAL_QUOTAS, "子目编码": "30399", "定额名称": "synthetic processing",
             "定额单位": "fixture-unit", "定额基价": "123.450", "定额分组": "fixture group",
             "工料机库标识": reference.COASTAL_RESOURCES, "标准消耗行数": "1", "关键资源": "r-90", "发布状态": "可发布"}
    diagnostic = {"来源文件": "疏浚排泥管线.csv", "键": "private-fixture-key", "原因": "private-fixture-reason",
                  "上下文": "private-fixture-context"}
    return {path: csv_bytes(reference.HEADERS[path], [row]) for path, row in (
        (reference.COMPONENTS, component), (reference.PROCESSING, quota), (reference.DIAGNOSTIC_PATH, diagnostic))}


def extend_catalog(source):
    # Add self-contained catalog rows to an existing fixture without disturbing its schema.
    values = {"库标识": reference.COASTAL_QUOTAS, "工料机库标识": reference.COASTAL_RESOURCES,
              "库名称": "fixture library", "章节编号": "ref-90", "章节名称": "fixture chapter",
              "定额编号": "30399", "定额名称": "synthetic processing", "定额单位": "fixture-unit",
              "定额基价": "123.45", "来源ID": "ref-90", "类型编号": "type-90", "类型名称": "fixture type",
              "工料机编号": "r-90", "名称": "fixture resource", "单位": "unit", "类型": "type-90",
              "消耗量": "1", "仅计量": "0", "发布状态": "可发布"}
    for name, keys in SPEC.items():
        path = PREFIX + name
        if path in source:
            reader = csv.DictReader(io.StringIO(source[path].decode(), newline=""))
            fields = reader.fieldnames
            rows = list(reader)
        else:
            fields = tuple(dict.fromkeys(keys + REQUIRED[name] + ("发布状态",)))
            rows = []
        if not any(all(row[k] == values[k] for k in keys) for row in rows):
            rows.append(values)
        source[path] = csv_bytes(fields, rows)


class ReferenceAuditTest(unittest.TestCase):
    def setUp(self):
        self.files = sources()
        tables = {}
        extend_catalog(tables)
        self.catalog = {name: tables[PREFIX + name] for name in SPEC}
        self.entries = [{"path": p, "role": role, "records": 1} for p, role in reference.ROLES.items()]
        self.entries.append({"path": PREFIX + "疏浚排泥管线.csv", "role": "CANDIDATE_DISABLED", "records": 10})

    def group(self):
        return reference.audit_reference(self.files, self.catalog, self.entries)

    def ledger(self):
        return reference.audit_diagnostic(self.files, self.entries)

    def test_two_envelopes_and_ledger_are_independent(self):
        group = self.group()
        diagnostic = self.ledger()
        self.assertEqual((group["status"], group["files"], group["records"]), ("GROUP90_STRUCTURE_AUDITED", 2, 2))
        self.assertEqual(group["references"], {"componentLibraryRows": 1, "processingQuotaRows": 1,
                                               "matchingConsumptionRows": 1, "matchingKeyResourceReferences": 1})
        self.assertEqual(group["componentValueTypes"], {"单值": 0, "范围": 1, "空值": 0})
        self.assertEqual((diagnostic["status"], diagnostic["files"]), ("DIAGNOSTIC_STRUCTURE_AUDITED", 1))
        self.assertEqual(diagnostic["observations"]["rowsWithIdentifiedSourceFile"], 1)
        for result in (group, diagnostic):
            self.assertEqual(result["issues"], {})
            for flag in ("adoptionAllowed", "calculationAllowed", "databaseWritten"):
                self.assertIs(result[flag], False)
            self.assertNotIn("private-fixture", str(result))
            self.assertNotIn("synthetic processing", str(result))

    def test_role_membership_integrity_and_csv_structure(self):
        for path, group in ((reference.COMPONENTS, self.group), (reference.PROCESSING, self.group),
                            (reference.DIAGNOSTIC_PATH, self.ledger)):
            with self.subTest(path=path):
                e = next(entry for entry in self.entries if entry["path"] == path)
                e["role"] = "CANDIDATE_DISABLED"
                with self.assertRaisesRegex(ValueError, "_ROLE_MISMATCH"):
                    group()
                e["role"] = reference.ROLES[path]
                e["records"] = 2
                with self.assertRaisesRegex(ValueError, "_ROW_COUNT_MISMATCH"):
                    group()
                e["records"] = 1
                data = self.files.pop(path)
                with self.assertRaisesRegex(ValueError, "_MEMBER_MISSING"):
                    group()
                self.files[path] = b"wrong\n"
                with self.assertRaisesRegex(ValueError, "_HEADER_MISMATCH"):
                    group()
                self.files[path] = data

    def test_processing_detects_wrong_catalog_and_consumption(self):
        path = reference.PROCESSING
        original = self.files[path]
        for field, value, issue in (
                ("库标识", "other", "PROCESSING_LIBRARY_MISMATCH"),
                ("工料机库标识", "other", "PROCESSING_LIBRARY_MISMATCH"),
                ("子目编码", "outside", "PROCESSING_QUOTA_MISSING_OR_OUT_OF_SCOPE"),
                ("定额基价", "123.46", "PROCESSING_CATALOG_FIELDS_MISMATCH"),
                ("定额单位", "other", "PROCESSING_CATALOG_FIELDS_MISMATCH"),
                ("定额名称", "other", "PROCESSING_CATALOG_FIELDS_MISMATCH"),
                ("定额基价", "NaN", "PROCESSING_CATALOG_FIELDS_MISMATCH"),
                ("标准消耗行数", "2", "PROCESSING_CONSUMPTION_COUNT_MISMATCH"),
                ("关键资源", "r-90,x", "PROCESSING_KEY_RESOURCE_MISSING"),
                ("发布状态", "参考数据", "PROCESSING_SOURCE_STATE_MISMATCH")):
            with self.subTest(field=field, value=value):
                self.files[path] = replace_field(original, field, value)
                report = self.group()
                self.assertEqual(report["status"], "GROUP90_RELATION_BLOCKED")
                self.assertEqual(report["issues"], {issue: 1})

    def test_same_quota_code_in_other_library_does_not_match(self):
        name = "定额目录.csv"
        self.catalog[name] = replace_field(self.catalog[name], "库标识", "other")
        self.assertEqual(self.group()["issues"], {"PROCESSING_QUOTA_MISSING_OR_OUT_OF_SCOPE": 1})

    def test_reference_state_and_optional_display_fields(self):
        component, processing = reference.COMPONENTS, reference.PROCESSING
        self.files[component] = replace_field(self.files[component], "构件名称", "")
        self.files[processing] = replace_field(self.files[processing], "关键资源", "r-90， ")
        result = self.group()
        self.assertEqual(result["issues"], {})
        self.assertEqual(result["observations"]["componentsWithoutName"], 1)
        self.assertEqual(result["observations"]["emptyKeyResourceListSlots"], 1)
        self.assertEqual(result["references"]["matchingKeyResourceReferences"], 1)
        self.files[processing] = replace_field(self.files[processing], "关键资源", "")
        self.assertEqual(self.group()["observations"]["processingRowsWithoutKeyResources"], 1)
        self.files[component] = replace_field(self.files[component], "来源", "other appendix")
        self.files[component] = replace_field(self.files[component], "数据类型", "other")
        self.assertEqual(self.group()["issues"], {"COMPONENT_SOURCE_MISMATCH": 1, "COMPONENT_UNKNOWN_VALUE_TYPE": 1})

    def test_component_duplicate_id_and_reference_state(self):
        path = reference.COMPONENTS
        original = self.files[path]
        self.files[path] = original + original.split(b"\n", 1)[1]
        next(e for e in self.entries if e["path"] == path)["records"] = 2
        self.assertEqual(self.group()["issues"], {"COMPONENT_INVALID_ID": 1})
        self.files[path] = replace_field(self.files[path], "发布状态", "可发布")
        self.assertEqual(self.group()["issues"]["COMPONENT_SOURCE_STATE_MISMATCH"], 2)

    def test_diagnostic_descriptive_key_and_source_coverage(self):
        path = reference.DIAGNOSTIC_PATH
        self.files[path] = replace_field(self.files[path], "来源文件", "unknown historical label")
        self.files[path] = replace_field(self.files[path], "键", "")
        result = self.ledger()
        self.assertEqual(result["status"], "DIAGNOSTIC_STRUCTURE_AUDITED")
        self.assertEqual(result["observations"]["rowsWithoutIdentifiedSourceFile"], 1)
        self.assertEqual(result["observations"]["rowsWithKey"], 0)
        self.files[path] = replace_field(self.files[path], "原因", "  ")
        self.assertEqual(self.ledger()["issues"], {"DIAGNOSTIC_REASON_MISSING": 1})
        self.assertEqual(self.ledger()["status"], "DIAGNOSTIC_RELATION_BLOCKED")
        self.assertEqual(self.group()["status"], "GROUP90_STRUCTURE_AUDITED")

    def test_empty_inputs_fail_their_own_scope(self):
        for e in self.entries:
            path = e["path"]
            if path in self.files:
                self.files[path] = csv_bytes(reference.HEADERS[path], [])
                e["records"] = 0
        self.assertEqual(self.group()["issues"], {"EMPTY_REFERENCE_TABLE": 2})
        self.assertEqual(self.ledger()["issues"], {"EMPTY_DIAGNOSTIC_TABLE": 1})


if __name__ == "__main__":
    unittest.main()
