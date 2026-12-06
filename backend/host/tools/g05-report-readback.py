#!/usr/bin/env python3
"""Independently extract reviewed G05 report metrics from actual XLSX cells.

Only a bounded literal numeric/text subset is supported. No formula evaluation,
display-format guessing, template renderer, or industry acceptance decision.
"""
import argparse
import hashlib
import importlib.util
import io
import json
import posixpath
import re
import sys
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path
from decimal import Decimal

_spec=importlib.util.spec_from_file_location("g05_intake",Path(__file__).with_name("g05-intake.py"))
g=importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(g)
SCHEMA="WCP-G05-XLSX-READBACK-MAP-1"
NS="{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
PR="{http://schemas.openxmlformats.org/package/2006/relationships}"
R="{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"
OFFICE_REL="http://schemas.openxmlformats.org/officeDocument/2006/relationships/"
MAX_XLSX=16*1024*1024
MAX_XML=8*1024*1024
MAX_UNPACKED=64*1024*1024
MAX_PARTS=256
CELL=re.compile(r"([A-Z]{1,3})([1-9][0-9]{0,6})\Z")
DEC=re.compile(r"(?:0|[1-9][0-9]{0,63})(?:\.[0-9]{1,48})?\Z")
REF_MARKERS=("WCP-ORDINARY-REFERENCE-XLSX-", "WCP 普通取费参考明细", "WCP 合成", "不可正式出具", "非正式出具")
def need(ok,code):
    g.require(ok,code)
def sha(b):
    return hashlib.sha256(b).hexdigest()
def read_bound(path,digest,limit):
    need(g.digest(digest),"REPORT_EXPECTED_DIGEST_REQUIRED")
    with g.verified_reader(path,limit) as (fd,size):
        raw=fd.read(limit+1)
        need(len(raw)==size,"REPORT_FILE_CHANGED")
    need(sha(raw)==digest,"REPORT_PIN_MISMATCH")
    return raw
def json_bytes(raw):
    try:
        return json.loads(raw.decode("utf-8"),object_pairs_hook=g.duplicate_free,
                          parse_constant=lambda _: (_ for _ in ()).throw(g.Blocked("INVALID_JSON_CONSTANT")))
    except (UnicodeError,ValueError,RecursionError):
        raise g.Blocked("REPORT_MAPPING_JSON")
def cell_ref(value):
    if not isinstance(value,str):
        return False
    m=CELL.fullmatch(value)
    if not m:
        return False
    col=0
    for ch in m[1]:
        col=col*26+ord(ch)-64
    return col<=16384 and int(m[2])<=1048576
def safe_target(value,base):
    need(isinstance(value,str) and value and not any(x in value for x in ("\\",":","?","#","%"))
         and not value.startswith("//"),"REPORT_RELATIONSHIP_TARGET")
    # Only ordinary normalized ZIP part paths; no traversal or external URI.
    if value.startswith("/"):
        path=value[1:]
    else:
        path=posixpath.join(base,value)
    need(all(p not in ("",".","..") for p in path.split("/")) and path.endswith(".xml"),
         "REPORT_RELATIONSHIP_TARGET")
    return path
def ensure_text(value):
    need(isinstance(value,str) and len(value)<=8192,"REPORT_CELL_TEXT_LIMIT")
    need(not any(m in value for m in REF_MARKERS),"REFERENCE_WORKBOOK_NOT_G05_REPORT")
    return value
def leaf_text(node):
    need(len(node)==0,"REPORT_CELL_PAYLOAD_AMBIGUOUS")
    return node.text or ""
def structured_children(node):
    children=list(node)
    need(not (node.text or "").strip() and all(not (x.tail or "").strip() for x in children),
         "REPORT_CELL_PAYLOAD_AMBIGUOUS")
    return children
def string_value(node):
    # Accept only a single literal t or an unambiguous sequence of rich runs.
    # Never discard nested payloads or mixed content to obtain a matching value.
    children=structured_children(node)
    if len(children)==1 and children[0].tag==NS+"t":
        return ensure_text(leaf_text(children[0]))
    need(children and all(x.tag==NS+"r" for x in children),"REPORT_STRING_UNSUPPORTED")
    out=[]
    for run in children:
        parts=structured_children(run)
        need([x.tag for x in parts] in ([NS+"t"],[NS+"rPr",NS+"t"]),"REPORT_STRING_UNSUPPORTED")
        out.append(leaf_text(parts[-1]))
    return ensure_text("".join(out))
class Workbook:
    def __init__(self,raw):
        need(0<len(raw)<=MAX_XLSX,"REPORT_XLSX_LIMIT")
        self.raw=raw
        self.sheets={}
        self.shared=[]
        self.load()
    def load(self):
        with zipfile.ZipFile(io.BytesIO(self.raw)) as z:
            infos=z.infolist()
            names=[i.filename for i in infos]
            need(0<len(infos)<=MAX_PARTS and len(set(names))==len(names)
                 and all(not n.startswith("/") and "\\" not in n and all(p not in (".","..") for p in n.split("/")) for n in names)
                 and all(not(i.flag_bits&1) and i.file_size<=MAX_XML for i in infos)
                 and sum(i.file_size for i in infos)<=MAX_UNPACKED,"REPORT_ZIP_LIMIT_OR_PATH")
            need(not any(re.search(r"(?:externalLinks|vbaProject|activeX|embeddings|connections|queryTables|customUI)",n,re.I) for n in names),
                 "REPORT_ACTIVE_CONTENT")
            def xml(path):
                need(path in names and not path.endswith("/"),"REPORT_PART_MISSING")
                b=z.read(path)
                need(len(b)==z.getinfo(path).file_size and len(b)<=MAX_XML,"REPORT_XML_UNSAFE")
                # Decode first: a byte search alone misses UTF-16/32 declarations
                # and would let an alternate encoding bypass the DTD guard.
                try:
                    decoded=b.decode("utf-8-sig")
                except UnicodeError:
                    raise g.Blocked("REPORT_XML_ENCODING")
                need("\x00" not in decoded,"REPORT_XML_ENCODING")
                decl=re.match(r"<\?xml\b[^?]*\bencoding\s*=\s*['\"]([^'\"]+)['\"]",decoded,re.I)
                need(decl is None or decl[1].lower()=="utf-8","REPORT_XML_ENCODING")
                need(not re.search(r"<!\s*(DOCTYPE|ENTITY)",decoded,re.I),"REPORT_XML_UNSAFE")
                return ET.fromstring(decoded)
            for name in names:
                if name.endswith(".rels"):
                    rel=xml(name)
                    need(rel.tag==PR+"Relationships" and all(x.tag==PR+"Relationship" and x.get("TargetMode") is None for x in rel),
                         "REPORT_EXTERNAL_RELATIONSHIP")
                    rel_ids=[x.get("Id") for x in rel]
                    need(all(g.text(x) for x in rel_ids) and len(set(rel_ids))==len(rel_ids),"REPORT_RELATIONSHIP_ID")
            root=xml("_rels/.rels")
            office=[r for r in root if r.get("Type")==OFFICE_REL+"officeDocument"]
            need(len(office)==1 and safe_target(office[0].get("Target"),"")=="xl/workbook.xml","REPORT_WORKBOOK_RELATIONSHIP")
            book=xml("xl/workbook.xml")
            need(book.tag==NS+"workbook","REPORT_WORKBOOK_NAMESPACE")
            rels=xml("xl/_rels/workbook.xml.rels")
            ids={}
            for r in rels:
                ident=r.get("Id")
                need(g.text(ident) and ident not in ids,"REPORT_RELATIONSHIP_ID")
                ids[ident]=r
            shared=[r for r in rels if r.get("Type")==OFFICE_REL+"sharedStrings"]
            need(len(shared)<=1,"REPORT_SHARED_STRINGS")
            if shared:
                ss=xml(safe_target(shared[0].get("Target"),"xl"))
                need(ss.tag==NS+"sst" and len(ss)<=200000,"REPORT_SHARED_STRINGS")
                self.shared=[string_value(s) for s in ss if s.tag==NS+"si"]
                need(len(self.shared)==len(ss),"REPORT_SHARED_STRINGS")
            seen_targets=set()
            sheet_lists=book.findall(NS+"sheets")
            need(len(sheet_lists)==1,"REPORT_SHEET_STRUCTURE")
            sheets=list(sheet_lists[0])
            need(1<=len(sheets)<=64 and all(s.tag==NS+"sheet" for s in sheets),"REPORT_SHEET_LIMIT")
            sheet_names=set()
            sheet_ids=set()
            for sh in sheets:
                name=sh.get("name")
                ident=sh.get("sheetId")
                need(g.text(name) and name.casefold() not in sheet_names
                     and isinstance(ident,str) and re.fullmatch(r"[1-9][0-9]{0,9}",ident)
                     and int(ident)<=4294967295 and ident not in sheet_ids,"REPORT_SHEET_ID")
                sheet_names.add(name.casefold())
                sheet_ids.add(ident)
                r=ids.get(sh.get(R+"id"))
                need(r is not None and r.get("Type")==OFFICE_REL+"worksheet","REPORT_WORKSHEET_RELATIONSHIP")
                target=safe_target(r.get("Target"),"xl")
                need(target.startswith("xl/worksheets/") and target not in seen_targets,"REPORT_WORKSHEET_TARGET")
                seen_targets.add(target)
                sheet=xml(target)
                need(sheet.tag==NS+"worksheet","REPORT_WORKSHEET_NAMESPACE")
                cells={}
                data=sheet.findall(NS+"sheetData")
                need(len(data)==1,"REPORT_SHEET_STRUCTURE")
                row_ids=set()
                for row in data[0]:
                    rid=row.get("r")
                    need(row.tag==NS+"row" and isinstance(rid,str) and re.fullmatch(r"[1-9][0-9]{0,6}",rid)
                         and int(rid)<=1048576 and rid not in row_ids,"REPORT_ROW_ID")
                    row_ids.add(rid)
                    for c in row:
                        # Row extension metadata is not a cell payload.
                        if c.tag==NS+"extLst":
                            continue
                        ident=c.get("r")
                        need(c.tag==NS+"c" and cell_ref(ident) and CELL.fullmatch(ident)[2]==rid
                             and ident not in cells and len(cells)<200000,"REPORT_CELL_ID")
                        # Scan all supported literal texts for reference-only markers.
                        value,kind=self.cell(c)
                        cells[ident]=(value,kind)
                self.sheets[name]=cells
    def cell(self,c):
        children=structured_children(c)
        formulas=[x for x in children if x.tag==NS+"f"]
        values=[x for x in children if x.tag==NS+"v"]
        inlines=[x for x in children if x.tag==NS+"is"]
        need(len(formulas)<=1 and len(values)<=1 and len(inlines)<=1
             and not (inlines and (formulas or values)),"REPORT_CELL_PAYLOAD_AMBIGUOUS")
        if formulas:
            return None,"FORMULA"
        if any(x.tag not in (NS+"v",NS+"is") for x in children):
            return None,"UNSUPPORTED"
        t=c.get("t","n")
        need(not inlines or t=="inlineStr","REPORT_CELL_PAYLOAD_AMBIGUOUS")
        v=leaf_text(values[0]) if values else None
        if t=="inlineStr":
            need(len(inlines)==1 and not values,"REPORT_INLINE_STRING")
            return string_value(inlines[0]),"TEXT"
        if t=="s":
            need(isinstance(v,str) and re.fullmatch(r"(?:0|[1-9][0-9]{0,6})",v) and int(v)<len(self.shared),"REPORT_SHARED_STRING_ID")
            return self.shared[int(v)],"TEXT"
        if t=="str":
            # A cached formula string without a formula is not treated as
            # independently rendered literal text.
            return None,"UNSUPPORTED"
        if t=="n":
            if v is None:
                return None,"EMPTY"
            return v,"NUMERIC" if DEC.fullmatch(v) else "UNSUPPORTED"
        return None,"UNSUPPORTED"
    def get(self,sheet,cell,kind):
        need(sheet in self.sheets and cell_ref(cell) and cell in self.sheets[sheet],"REPORT_CELL_MISSING")
        value,t=self.sheets[sheet][cell]
        need(t==kind and value is not None,"REPORT_CELL_TYPE_OR_FORMULA")
        return value
def verify_mapping(mapping,manifest,observed,report_sha,candidate,workbook):
    g.strict_fields(mapping,{"schemaVersion","scope","versions","inputSha256","candidateSha","runId","reportSha256",
                             "mappingReviewRef","metrics"},"REPORT_MAPPING_FIELDS")
    need(mapping["schemaVersion"]==SCHEMA and mapping["scope"]==manifest["scope"]==observed["scope"]
         and mapping["versions"]==manifest["versions"]==observed["versions"] and mapping["inputSha256"]==observed["inputSha256"]
         and mapping["candidateSha"]==candidate==observed["candidateSha"] and mapping["runId"]==observed["runId"]
         and mapping["reportSha256"]==report_sha==observed["reportSha256"] and g.text(mapping["mappingReviewRef"]),
         "REPORT_MAPPING_IDENTITY")
    rows={k:v for k,v in g.metric_map(observed["metrics"],False,set()).items() if k[0]=="report"}
    need(rows and isinstance(mapping["metrics"],list) and len(mapping["metrics"])==len(rows),"REPORT_METRIC_SCOPE")
    seen=set()
    coordinates=set()
    matched=0
    diff=0
    for m in mapping["metrics"]:
        g.strict_fields(m,{"objectId","field","sheet","cell","cellType","unit","comparison","precision","rounding","anchors"},
                        "REPORT_CELL_MAPPING_FIELDS")
        k=("report",m["objectId"],m["field"])
        need(k in rows and k not in seen and g.text(m["sheet"]) and cell_ref(m["cell"])
             and m["cellType"] in ("TEXT","NUMERIC"),"REPORT_CELL_MAPPING_ID")
        seen.add(k)
        coordinate=(m["sheet"],m["cell"])
        need(coordinate not in coordinates,"REPORT_CELL_REUSE")
        coordinates.add(coordinate)
    # Validate all targets first: another mapped result is not an
    # independent textual anchor, even if its literal text happens to match.
    for m in mapping["metrics"]:
        k=("report",m["objectId"],m["field"])
        metric=rows[k]
        need(all(m[field]==metric[field] for field in ("unit","comparison","precision","rounding")),"REPORT_MAPPING_METADATA")
        anchors=m["anchors"]
        need(isinstance(anchors,list) and 1<=len(anchors)<=16,"REPORT_ANCHORS_REQUIRED")
        anchor_cells=set()
        for a in anchors:
            g.strict_fields(a,{"cell","text"},"REPORT_ANCHOR_FIELDS")
            need(cell_ref(a["cell"]) and (m["sheet"],a["cell"]) not in coordinates
                 and a["cell"] not in anchor_cells and g.text(a["text"]),"REPORT_ANCHOR_ID")
            anchor_cells.add(a["cell"])
            need(workbook.get(m["sheet"],a["cell"],"TEXT")==a["text"],"REPORT_ANCHOR_MISMATCH")
        actual=workbook.get(m["sheet"],m["cell"],m["cellType"])
        need(DEC.fullmatch(actual),"REPORT_ACTUAL_DECIMAL")
        if metric["comparison"]=="DISPLAY_TEXT":
            # Excel number formatting is not equivalent to literal display
            # evidence. Only already-rendered text is supported here.
            need(m["cellType"]=="TEXT" and len(actual.partition(".")[2])==metric["precision"],"REPORT_DISPLAY_TEXT_REQUIRED")
            match=actual==metric["value"]
        else:
            match=Decimal(actual)==Decimal(metric["value"])
        matched+=int(match);diff+=int(not match)
    need(seen==set(rows),"REPORT_METRIC_SCOPE")
    return {"mappedReportMetrics":len(rows),"reportCellMatches":matched,"reportCellDifferences":diff}
def run(args):
    need(g.COMMIT.fullmatch(args.candidate),"CANDIDATE_SHA_REQUIRED")
    manifest,_,_=g.intake(args.bundle)
    sources=[args.bundle/"manifest.json"]+[args.bundle/ref["name"] for ref in manifest["files"].values()]
    paths=sources+[args.mapping,args.observed,args.report,args.reopened]
    need(len({g.file_identity(p) for p in paths})==len(paths),"REPORT_ARTIFACT_REUSE")
    mapping=json_bytes(read_bound(args.mapping,args.mapping_sha256,g.MAX_JSON))
    observed=json_bytes(read_bound(args.observed,args.observed_sha256,g.MAX_JSON))
    raw=read_bound(args.report,args.report_sha256,MAX_XLSX)
    workbook=Workbook(raw)
    result=verify_mapping(mapping,manifest,observed,args.report_sha256,args.candidate,workbook)
    comparison=g.compare(args.bundle,args.observed,args.candidate,args.report,args.reopened)
    # Pin the same observation/report bytes through both independent readers.
    need(g.hash_file(args.observed)==args.observed_sha256 and g.hash_file(args.report)==args.report_sha256,
         "REPORT_ARTIFACT_CHANGED_AFTER_COMPARE")
    same=comparison["status"]=="MECHANICAL_MATCH_ONLY" and not result["reportCellDifferences"]
    return {"status":"MECHANICAL_MATCH_WITH_XLSX_READBACK_ONLY" if same else "DIFFERENCE",
            **result,"comparison":comparison,"industryAcceptance":False,"g05Acceptance":"BLOCKED",
            "officialReportApprovalVerified":False,"officeVisualVerified":False}
def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("bundle",type=Path);p.add_argument("observed",type=Path);p.add_argument("report",type=Path)
    p.add_argument("reopened",type=Path);p.add_argument("mapping",type=Path)
    for n in ("candidate","mapping-sha256","observed-sha256","report-sha256"):
        p.add_argument("--"+n,required=True)
    args=p.parse_args()
    try:
        result=run(args)
        print(json.dumps(result,ensure_ascii=False))
        return 0 if result["status"]=="MECHANICAL_MATCH_WITH_XLSX_READBACK_ONLY" else 1
    except (g.Blocked, OSError, ValueError, KeyError, TypeError, AttributeError, RecursionError, zipfile.BadZipFile, ET.ParseError) as e:
        code=str(e) if isinstance(e,g.Blocked) and re.fullmatch(r"[A-Z_]+",str(e)) else "REPORT_READBACK_BLOCKED"
        print(json.dumps({"status":"BLOCKED","code":code,"g05Acceptance":"BLOCKED"}))
        return 1
if __name__=="__main__":
    raise SystemExit(main())
