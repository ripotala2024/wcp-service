"""Author-created workbook readback mechanics, not actual G05 output."""
import copy
import importlib.util
import io
import pathlib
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
if __name__=="__main__":
    unittest.main()
