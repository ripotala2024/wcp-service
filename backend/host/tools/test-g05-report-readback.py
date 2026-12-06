"""Author-created workbook readback mechanics, not actual G05 output."""
import copy
import importlib.util
import io
import pathlib
from types import SimpleNamespace
import unittest
import zipfile
from xml.sax.saxutils import escape

spec=importlib.util.spec_from_file_location("readback",pathlib.Path(__file__).with_name("g05-report-readback.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
g=m.g
NS=m.NS[1:-1]
REL=m.PR[1:-1]
REL_DOC=m.OFFICE_REL[:-1]
CANDIDATE="a"*40
INPUT="b"*64
REPORT="c"*64
def make_xlsx(cell='<c r="B2" t="inlineStr"><is><t>32.05</t></is></c>',title="施工取费明细",external=False,shared=None):
    out=io.BytesIO()
    with zipfile.ZipFile(out,"w",zipfile.ZIP_DEFLATED) as z:
        z.writestr("_rels/.rels",f'<Relationships xmlns="{REL}"><Relationship Id="r1" Type="{REL_DOC}/officeDocument" Target="xl/workbook.xml"/></Relationships>')
        z.writestr("xl/workbook.xml",f'<workbook xmlns="{NS}" xmlns:r="{REL_DOC}"><sheets><sheet name="Sheet1" sheetId="1" r:id="r1"/></sheets></workbook>')
        rel=f'<Relationship Id="r1" Type="{REL_DOC}/worksheet" Target="worksheets/sheet1.xml"/>'
        if external:
            rel+='<Relationship Id="external" Type="bad" Target="https://example.com" TargetMode="External"/>'
        if shared is not None:
            rel+=f'<Relationship Id="r2" Type="{REL_DOC}/sharedStrings" Target="sharedStrings.xml"/>'
            z.writestr("xl/sharedStrings.xml",f'<sst xmlns="{NS}">{shared}</sst>')
        z.writestr("xl/_rels/workbook.xml.rels",f'<Relationships xmlns="{REL}">{rel}</Relationships>')
        z.writestr("xl/worksheets/sheet1.xml",f'<worksheet xmlns="{NS}"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>{escape(title)}</t></is></c></row><row r="2">{cell}</row></sheetData></worksheet>')
    return out.getvalue()
def rewrite_part(raw,name,transform):
    out=io.BytesIO()
    with zipfile.ZipFile(io.BytesIO(raw)) as src, zipfile.ZipFile(out,"w",zipfile.ZIP_DEFLATED) as dst:
        for entry in src.infolist():
            data=src.read(entry)
            dst.writestr(entry.filename,transform(data) if entry.filename==name else data)
    return out.getvalue()
class ReportTest(unittest.TestCase):
    def setUp(self):
        scope={"reportTemplateId":"fixture-report"}
        versions={"reportTemplateVersion":"fixture-version"}
        self.manifest={"scope":scope,"versions":versions}
        self.observed={"scope":scope,"versions":versions,"inputSha256":INPUT,"candidateSha":CANDIDATE,
                       "runId":"fixture-run","reportSha256":REPORT,"metrics":[
          {"kind":"report","objectId":"fixture-report","field":"buildFee","unit":"元","comparison":"DISPLAY_TEXT",
           "precision":2,"rounding":"fixture:reviewed","value":"32.05"}]}
        self.mapping={"schemaVersion":m.SCHEMA,"scope":scope,"versions":versions,"inputSha256":INPUT,"candidateSha":CANDIDATE,
                      "runId":"fixture-run","reportSha256":REPORT,"mappingReviewRef":"fixture:review",
                      "metrics":[{"objectId":"fixture-report","field":"buildFee","sheet":"Sheet1","cell":"B2","cellType":"TEXT",
                      "unit":"元","comparison":"DISPLAY_TEXT","precision":2,"rounding":"fixture:reviewed",
                      "anchors":[{"cell":"A1","text":"施工取费明细"}]}]}
    def verify(self,raw=None):
        return m.verify_mapping(self.mapping,self.manifest,self.observed,REPORT,CANDIDATE,m.Workbook(raw or make_xlsx()))
    def test_literal_display_and_numeric_difference(self):
        self.assertEqual(self.verify()["reportCellMatches"],1)
        self.observed["metrics"][0]["value"]="32.06"
        self.assertEqual(self.verify()["reportCellDifferences"],1)
    def test_numeric_exact_not_inferred_display(self):
        raw=make_xlsx('<c r="B2"><v>32.050</v></c>')
        self.mapping["metrics"][0]["cellType"]="NUMERIC"
        with self.assertRaisesRegex(g.Blocked,"REPORT_DISPLAY_TEXT_REQUIRED"):
            self.verify(raw)
        self.mapping["metrics"][0]["comparison"]="EXACT_DECIMAL"
        self.observed["metrics"][0]["comparison"]="EXACT_DECIMAL"
        self.assertEqual(self.verify(raw)["reportCellMatches"],1)
    def test_shared_and_rich_string(self):
        raw=make_xlsx('<c r="B2" t="s"><v>0</v></c>',shared="<si><r><t>32.</t></r><r><t>05</t></r></si>")
        self.assertEqual(self.verify(raw)["reportCellMatches"],1)
    def test_formula_and_anchor_fail_closed(self):
        with self.assertRaisesRegex(g.Blocked,"REPORT_CELL_TYPE_OR_FORMULA"):
            self.verify(make_xlsx('<c r="B2" t="n"><f>SUM(A2)</f><v>32.05</v></c>'))
        with self.assertRaisesRegex(g.Blocked,"REPORT_ANCHOR_MISMATCH"):
            self.verify(make_xlsx(title="wrong"))
    def test_reference_workbook_and_external_relationship_rejected(self):
        with self.assertRaisesRegex(g.Blocked,"REFERENCE_WORKBOOK_NOT_G05_REPORT"):
            self.verify(make_xlsx(title="WCP 普通取费参考明细 — 非正式出具"))
        with self.assertRaisesRegex(g.Blocked,"REPORT_EXTERNAL_RELATIONSHIP"):
            self.verify(make_xlsx(external=True))
    def test_scope_pin_and_metadata(self):
        self.mapping["candidateSha"]="f"*40
        with self.assertRaisesRegex(g.Blocked,"REPORT_MAPPING_IDENTITY"):
            self.verify()
        self.mapping["candidateSha"]=CANDIDATE
        self.mapping["metrics"][0]["unit"]="万元"
        with self.assertRaisesRegex(g.Blocked,"REPORT_MAPPING_METADATA"):
            self.verify()
    def test_duplicate_target_and_unsupported_coordinate(self):
        self.observed["metrics"].append({**self.observed["metrics"][0],"field":"vat"})
        self.mapping["metrics"].append({**self.mapping["metrics"][0],"field":"vat"})
        with self.assertRaisesRegex(g.Blocked,"REPORT_CELL_REUSE"):
            self.verify()
        self.assertFalse(m.cell_ref("XFE1"))
        self.assertFalse(m.cell_ref("A1048577"))
        self.assertTrue(m.cell_ref("XFD1048576"))
    def test_duplicate_or_nested_payload_rejected(self):
        cells=[
          '<c r="B2"><v>32.05</v><v>99</v></c>',
          '<c r="B2" t="inlineStr"><is><t>32.05</t></is><is><t>99</t></is></c>',
          '<c r="B2" t="inlineStr"><is><t>32.05</t></is><v>99</v></c>',
          '<c r="B2"><v>32.05<t>99</t></v></c>',
          '<c r="B2" t="inlineStr"><is><t>32.05<t>99</t></t></is></c>',
          '<c r="B2" t="inlineStr"><is>99<t>32.05</t></is></c>',
        ]
        for cell in cells:
            with self.subTest(cell=cell),self.assertRaisesRegex(g.Blocked,"REPORT_CELL_PAYLOAD_AMBIGUOUS"):
                self.verify(make_xlsx(cell))
    def test_row_coordinates_and_sheet_structure(self):
        sheet="xl/worksheets/sheet1.xml"
        raw=make_xlsx()
        for old,new,code in [
            (b'<row r="2">',b'<row r="3">',"REPORT_CELL_ID"),
            (b'<row r="2">',b'<row r="1">',"REPORT_ROW_ID"),
            (b'</sheetData>',b'</sheetData><sheetData/>',"REPORT_SHEET_STRUCTURE"),
        ]:
            with self.subTest(code=code),self.assertRaisesRegex(g.Blocked,code):
                self.verify(rewrite_part(raw,sheet,lambda b:b.replace(old,new)))
    def test_xml_encoding_and_entity_guard(self):
        sheet="xl/worksheets/sheet1.xml"
        raw=make_xlsx()
        self.assertEqual(self.verify(rewrite_part(raw,sheet,lambda b:b'\xef\xbb\xbf'+b))["reportCellMatches"],1)
        prefix='<!DOCTYPE worksheet [<!ENTITY hidden "99">]>'
        with self.assertRaisesRegex(g.Blocked,"REPORT_XML_ENCODING"):
            self.verify(rewrite_part(raw,sheet,lambda b:(prefix+b.decode()).encode("utf-16")))
        with self.assertRaisesRegex(g.Blocked,"REPORT_XML_UNSAFE"):
            self.verify(rewrite_part(raw,sheet,lambda b:prefix.encode()+b))
        with self.assertRaisesRegex(g.Blocked,"REPORT_XML_ENCODING"):
            self.verify(rewrite_part(raw,sheet,lambda b:b'<?xml version="1.0" encoding="UTF-16"?>'+b))
    def test_sheet_and_root_relationship_ambiguity(self):
        raw=make_xlsx()
        with self.assertRaisesRegex(g.Blocked,"REPORT_SHEET_STRUCTURE"):
            self.verify(rewrite_part(raw,"xl/workbook.xml",lambda b:b.replace(b"</sheets>",b"</sheets><sheets/>")))
        with self.assertRaisesRegex(g.Blocked,"REPORT_SHEET_ID"):
            self.verify(rewrite_part(raw,"xl/workbook.xml",lambda b:b.replace(b"</sheets>",b'<sheet name="sheet1" sheetId="2" r:id="r1"/></sheets>')))
        with self.assertRaisesRegex(g.Blocked,"REPORT_RELATIONSHIP_ID"):
            self.verify(rewrite_part(raw,"_rels/.rels",lambda b:b.replace(b"</Relationships>",b'<Relationship Id="r1" Type="bad" Target="other.xml"/></Relationships>')))
    def test_mapped_result_cannot_be_another_metric_anchor(self):
        self.observed["metrics"].append({**self.observed["metrics"][0],"field":"vat"})
        self.mapping["metrics"].append({**self.mapping["metrics"][0],"field":"vat","cell":"A1",
                                         "anchors":[{"cell":"B2","text":"32.05"}]})
        with self.assertRaisesRegex(g.Blocked,"REPORT_ANCHOR_ID"):
            self.verify()
    def test_complete_bundle_and_actual_report_difference(self):
        # Reuse the existing author-only complete intake fixture. Run the
        # actual outer readback and compare, not just verify_mapping().
        spec=importlib.util.spec_from_file_location("intake_fixture",pathlib.Path(__file__).with_name("test-g05-intake.py"))
        fixture_module=importlib.util.module_from_spec(spec)
        spec.loader.exec_module(fixture_module)
        fixture=fixture_module.G05Test("test_complete_is_only_mechanical")
        fixture.setUp()
        self.addCleanup(fixture.tearDown)
        mapping_path=fixture.root/"report-map.json"
        actual_metric=next(row for row in fixture.observed["metrics"] if row["kind"]=="report")
        def args_for(value):
            fixture.report_path.write_bytes(make_xlsx('<c r="B2" t="inlineStr"><is><t>'+value+'</t></is></c>'))
            report_sha=g.hash_file(fixture.report_path)
            fixture.observed["reportSha256"]=report_sha
            fixture.write_json(fixture.observed_path,fixture.observed)
            mapping={key:fixture.observed[key] for key in ("scope","versions","inputSha256","candidateSha","runId","reportSha256")}
            mapping.update(schemaVersion=m.SCHEMA,mappingReviewRef="TEST-only",
                           metrics=[{**{key:actual_metric[key] for key in ("objectId","field","unit","comparison","precision","rounding")},
                                     "sheet":"Sheet1","cell":"B2","cellType":"TEXT","anchors":[{"cell":"A1","text":"施工取费明细"}]}])
            fixture.write_json(mapping_path,mapping)
            return SimpleNamespace(bundle=fixture.root,observed=fixture.observed_path,report=fixture.report_path,
                                   reopened=fixture.reopened_path,mapping=mapping_path,candidate=fixture_module.CANDIDATE,
                                   mapping_sha256=g.hash_file(mapping_path),observed_sha256=g.hash_file(fixture.observed_path),
                                   report_sha256=report_sha)
        args=args_for("0.00")
        result=m.run(args)
        self.assertEqual(result["status"],"MECHANICAL_MATCH_WITH_XLSX_READBACK_ONLY")
        self.assertEqual(result["g05Acceptance"],"BLOCKED")
        self.assertFalse(result["industryAcceptance"])
        args=args_for("0.01")
        result=m.run(args)
        self.assertEqual(result["comparison"]["status"],"MECHANICAL_MATCH_ONLY")
        self.assertEqual(result["status"],"DIFFERENCE")
        self.assertEqual(result["reportCellDifferences"],1)
        args.mapping_sha256="0"*64
        with self.assertRaisesRegex(g.Blocked,"REPORT_PIN_MISMATCH"):
            m.run(args)
if __name__=="__main__":
    unittest.main()
