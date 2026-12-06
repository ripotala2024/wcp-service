import os,json,hashlib,subprocess,urllib.request,urllib.error,re,uuid,concurrent.futures,io,zipfile,xml.etree.ElementTree as ET
BASE="http://127.0.0.1:18081"
PATH="/api/v1/projects"
count=0
def verify_download_headers(res,raw,kind,fields,filename,mime):
    scope=hashlib.sha256(("\n".join(["WCP-SYNTHETIC-DOWNLOAD-1",kind,*fields,""])).encode("utf-8")).hexdigest()
    return (res.status==200 and res.headers.get_content_type()==mime and res.headers["Cache-Control"]=="no-store"
        and res.headers["Content-Disposition"]=='attachment; filename="'+filename+'"'
        and res.headers["X-Content-Type-Options"]=="nosniff"
        and res.headers["X-WCP-Download-Version"]=="WCP-SYNTHETIC-DOWNLOAD-1"
        and res.headers["X-WCP-Download-Scope-Sha256"]==scope
        and res.headers["X-WCP-Download-Sha256"]==hashlib.sha256(raw).hexdigest()
        and res.headers["Content-Length"]==str(len(raw)) and raw[:4]==b"PK\x03\x04")

def call(path, method="GET", body=None, token=None, tenant=None, proof=None):
    h={"Content-Type":"application/json","X-Version":"v3"}
    if token: h["X-Access-Token"]=token
    if tenant is not None: h["X-Tenant-Id"]=str(tenant)
    if proof is not None:
        h["X-WCP-Lease-Id"]=proof["leaseId"]
        h["X-WCP-Lease-Fence"]=proof["fence"]
    req=urllib.request.Request(BASE+path,data=None if body is None else json.dumps(body).encode(),headers=h,method=method)
    try:
        with urllib.request.urlopen(req,timeout=30) as r: status,raw=r.status,r.read()
    except urllib.error.HTTPError as e: status,raw=e.code,e.read()
    try: data=json.loads(raw)
    except ValueError: data={}
    return status,data
def mark(label,ok,actual=""):
    global count
    if not ok: raise AssertionError(label+" "+str(actual))
    count+=1
    print("WCP-PROJECT",label,"PASS",actual,flush=True)
def login(user):
    key=uuid.uuid4().hex
    st,b=call("/jeecg-boot/sys/randomImage/"+key)
    mark("CAPTCHA_"+user,st==200 and b.get("success") is True,st)
    prefix=hashlib.md5((key+os.environ["WCP_SIGNATURE_SECRET"]).encode()).hexdigest()
    keys=subprocess.check_output(["docker","exec","wcp-mvp-redis","redis-cli","--scan","--pattern",prefix+"*"],text=True).splitlines()
    assert len(keys)==1
    code=keys[0][len(prefix):]
    assert re.fullmatch("[a-z0-9]{4}",code)
    st,b=call("/jeecg-boot/sys/login","POST",{"username":user,"password":os.environ["WCP_PROBE_PASSWORD"],"captcha":code,"checkKey":key})
    mark("LOGIN_"+user,st==200 and b.get("success") is True and bool((b.get("result") or {}).get("token")),st)
    return b["result"]["token"]

# Isolated synthetic project, after prior fixtures and their DB assertions.
from fixture_lease import acquire_fixture,release_fixture
assert subprocess.check_output(["docker","inspect","--format",'{{index .Config.Labels "wcp.disposable"}}',"wcp-mvp-mysql"],text=True).strip()=="true"
def sql(statement):
    return subprocess.check_output(["docker","exec","-i","-e","MYSQL_PWD","wcp-mvp-mysql","mysql","-uroot","--batch","--skip-column-names","jeecg-boot"],input=statement,text=True,timeout=10,stderr=subprocess.DEVNULL).strip()
def ok(label,response):
    st,b=response
    mark(label,st==200 and isinstance(b.get("data"),dict),st)
    return b["data"]
def reject(label,response,status,code=None):
    st,b=response
    mark(label,st==status and (code is None or b.get("error",{}).get("code")==code),st)
    assert "data" not in b
a=login("wcp_mvp_a")
other=login("wcp_mvp_other")
viewer=login("wcp_mvp_view")
foreign=login("wcp_mvp_b")
project=ok("SUMMARY_PROJECT",call(PATH,"POST",{"commandId":"summary-project","name":"Synthetic explicit summary project"},a,91001))
pid=str(uuid.UUID(project["id"]))
pp=PATH+"/"+pid
endpoint=pp+"/summary-preview"
def create(name):
    data=ok("SUMMARY_CREATE_SECTION",call(pp+"/sections","POST",{"commandId":"summary-"+name,"name":"Synthetic summary "+name,"configurationId":"SYNTH-COASTAL-BUDGET-01"},a,91001))
    return str(uuid.UUID(data["id"]))
def prepare(sid,quantity):
    sp="/api/v1/sections/"+sid
    lease=acquire_fixture(call,sp,a,91001)
    try:
        adopted=ok("SUMMARY_ADOPT",call(sp+"/items","POST",{"commandId":"summary-adopt","expectedRevision":"0","quotaId":"SYNTH-ARITH-001"},a,91001,lease))
        inputs=ok("SUMMARY_INPUTS",call(sp+"/inputs",token=a,tenant=91001))
        changes=[{"type":"SET_QUANTITY","itemId":adopted["itemId"],"unit":"m3","value":quantity},
          *[{"type":"SET_PRICE","resourceInstanceId":r["id"],"value":r["basePrice"]} for r in inputs["resources"]],
          {"type":"SET_RATE","feeCode":"FEE-DEMO","state":"ENABLED","value":"0.1"}]
        saved=ok("SUMMARY_SAVE",call(sp+"/inputs","PATCH",{"commandId":"summary-save","expectedRevision":"1","changes":changes},a,91001,lease))
        run=ok("SUMMARY_CALCULATE",call(sp+"/calculations","POST",{"commandId":"summary-calculate","expectedRevision":saved["inputRevision"]},a,91001,lease))
        return adopted["itemId"],run
    finally:release_fixture(call,sp,a,91001,lease)
s1,s2,s3=create("A"),create("B"),create("Pending")
item1,r1=prepare(s1,"250")
item2,r2=prepare(s2,"500")
mark("SUMMARY_FROZEN_SOURCE_AMOUNTS",r1["total"]=="385.00" and r2["total"]=="770.00")
def candidates(token=a,tenant=91001,path=endpoint):
    return call(path,token=token,tenant=tenant)
def member(section,run):
    return {"sectionId":section,"runId":run["runId"]}
def preview(members,token=a,tenant=91001,path=endpoint):
    return call(path,"POST",{"members":members},token,tenant)
m1,m2=member(s1,r1),member(s2,r2)
def db_counts():
    return sql("SELECT CONCAT((SELECT COUNT(*) FROM wcp_calc_run r JOIN wcp_section s ON s.id=r.section_id WHERE s.project_id='"+pid+"'),':',(SELECT COUNT(*) FROM wcp_input_save_receipt r JOIN wcp_section s ON s.id=r.section_id WHERE s.project_id='"+pid+"'),':',(SELECT SUM(input_revision) FROM wcp_section WHERE project_id='"+pid+"'));")
before=db_counts()
data=ok("SUMMARY_CANDIDATES",candidates())
rows={r["sectionId"]:r for r in data["sections"]}
mark("SUMMARY_NO_IMPLICIT_TOTAL",data["issueAllowed"] is False and data["mode"]=="SYNTHETIC_PREVIEW_ONLY" and set(rows)=={s1,s2,s3} and "selectedSectionTotal" not in data)
mark("SUMMARY_VALID_AND_PENDING_DISTINCT",rows[s1]["runId"]==r1["runId"] and rows[s2]["runId"]==r2["runId"] and rows[s3]["availability"]=="NOT_CALCULATED" and rows[s3]["total"] is None and rows[s3]["runId"] is None)
one=ok("SUMMARY_EXPLICIT_ONE",preview([m1]))
mark("SUMMARY_ONE_ONLY",one["selectedCount"]==1 and one["unselectedCount"]==2 and one["selectedSectionTotal"]=="385.00" and [x["runId"] for x in one["members"]]==[r1["runId"]])
both=ok("SUMMARY_EXPLICIT_TWO",preview([m2,m1]))
mark("SUMMARY_TWO_EXACT_ORDER",both["selectedSectionTotal"]=="1155.00" and both["selectedCount"]==2 and both["unselectedCount"]==1 and [x["runId"] for x in both["members"]]==[r2["runId"],r1["runId"]] and both["issueAllowed"] is False)
reject("SUMMARY_EMPTY_REJECTED",preview([]),400,"INVALID_INPUT")
reject("SUMMARY_DUPLICATE_REJECTED",preview([m1,m1]),400,"INVALID_INPUT")
oversize=[m1]*101
assert len(json.dumps({"members":oversize}).encode())>8192
reject("SUMMARY_TOO_MANY_REJECTED",preview(oversize),400,"INVALID_INPUT")
# Exercise the same spill path with distinct UUIDs so duplicates cannot mask
# the size boundary. Exactly 100 reaches scope validation; 101 does not.
boundary=[m1]+[{"sectionId":str(uuid.uuid4()),"runId":str(uuid.uuid4())} for _ in range(100)]
assert len(json.dumps({"members":boundary[:100]}).encode())>8192
reject("SUMMARY_MAX_DISTINCT_SCOPE_REACHES_AUTHORIZATION",preview(boundary[:100]),403,"FORBIDDEN")
reject("SUMMARY_TOO_MANY_DISTINCT_REJECTED",preview(boundary),400,"INVALID_INPUT")
reject("SUMMARY_TOO_MANY_REPEAT_REJECTED",preview(oversize),400,"INVALID_INPUT")
reject("SUMMARY_CLIENT_AMOUNT_REJECTED",preview([{**m1,"total":"0.00"}]),400,"INVALID_INPUT")
reject("SUMMARY_PENDING_BLOCKS_WHOLE_PREVIEW",preview([m1,{"sectionId":s3,"runId":str(uuid.uuid4())}]),422,"CONFIGURATION_UNAVAILABLE")
reject("SUMMARY_OTHER_SECTION_RUN_REJECTED",preview([{"sectionId":s1,"runId":r2["runId"]}]),409,"REVISION_CONFLICT")
reject("SUMMARY_UNGRANTED",candidates(other),403,"FORBIDDEN")
reject("SUMMARY_FOREIGN",candidates(foreign,91002),403,"FORBIDDEN")
reject("SUMMARY_UNGRANTED_POST",preview([m1],other),403,"FORBIDDEN")
reject("SUMMARY_QUERY_TAMPER",candidates(path=endpoint+"?tenantId=91002"),400,"INVALID_INPUT")
reject("SUMMARY_EDGE_PATCH_REJECTED",call(endpoint,"PATCH",{},a,91001),403)
st,_=call(endpoint,tenant=91001)
mark("SUMMARY_NO_TOKEN",st in (401,403),st)
st,payload=call(PATH,token=a,tenant=91001);assert st==200
foreign_project=next(p for p in payload["data"] if p["name"]=="Synthetic A project")
st,payload=call(PATH+"/"+foreign_project["id"]+"/sections",token=a,tenant=91001);assert st==200
foreign_section=next(iter(payload["data"]))["id"]
reject("SUMMARY_OTHER_PROJECT_MEMBER_REJECTED",preview([{"sectionId":foreign_section,"runId":r1["runId"]}]),403,"FORBIDDEN")
sql("INSERT INTO wcp_project_grant(tenant_id,project_id,user_id) VALUES(91001,'"+pid+"','wcp_mvp_view');")
mark("SUMMARY_AUTHORIZED_VIEWER_READ_ONLY",ok("SUMMARY_VIEWER_PREVIEW",preview([m1,m2],viewer))["selectedSectionTotal"]=="1155.00")
xs_path="/api/v1/sections/"+s1+"/items/"+item1+"/xs-preview"
xs_body={"expectedRevision":r1["inputRevision"],"quotaFactor":"1.5","laborFactor":"2","materialFactor":"0.5","machineFactor":"1"}
def xs(body=xs_body,token=a,tenant=91001,path=xs_path):
    return call(path,"POST",body,token,tenant)
xs_before=ok("XS_PERSISTED_BASELINE",call("/api/v1/sections/"+s1+"/inputs",token=a,tenant=91001))
x=ok("XS_READ_ONLY_PREVIEW",xs())
xr={v["kind"]:v for v in x["resources"]}
mark("XS_SCOPE_AND_VERSION",x["mode"]=="SYNTHETIC_XS_PREVIEW_ONLY" and x["issueAllowed"] is False and x["sectionId"]==s1 and x["itemId"]==item1 and x["inputRevision"]==r1["inputRevision"] and x["pricePlanVersionId"]==r1["pricePlanVersionId"] and x["ratePlanVersionId"]==r1["ratePlanVersionId"] and x["ruleVersion"]=="SYNTH-XS-REFERENCE-1" and "total" not in x)
mark("XS_EXACT_ROLE_MULTIPLIERS",[(xr[k]["originalConsumption"],xr[k]["multiplier"],xr[k]["previewConsumption"]) for k in ("LABOR","MATERIAL","MACHINE")]==[("0.4","3","1.2"),("2","0.75","1.5"),("0.2","1.5","0.3")])
mark("XS_PRICES_UNCHANGED",{r["instanceId"]:r["adoptedPrice"] for r in x["resources"]}=={r["id"]:r["adoptedPrice"] for r in xs_before["resources"]})
x2=ok("XS_CHANGED_FACTOR",xs({**xs_body,"laborFactor":"1"}))
mark("XS_REPLAY_FROM_ORIGINAL",next(r for r in x2["resources"] if r["kind"]=="LABOR")["previewConsumption"]=="0.6")
x0=ok("XS_ZERO_FACTOR",xs({**xs_body,"quotaFactor":"0"}))
mark("XS_ZERO_DISTINCT",all(r["previewConsumption"]=="0" for r in x0["resources"]))
mark("XS_VIEWER_READ_ONLY",ok("XS_VIEWER",xs(token=viewer))==x)
reject("XS_WRONG_ITEM",xs(path="/api/v1/sections/"+s1+"/items/"+item2+"/xs-preview"),403,"FORBIDDEN")
reject("XS_UNGRANTED",xs(token=other),403,"FORBIDDEN")
reject("XS_FOREIGN",xs(token=foreign,tenant=91002),403,"FORBIDDEN")
reject("XS_STALE_REVISION",xs({**xs_body,"expectedRevision":"0"}),409,"REVISION_CONFLICT")
for bad in ("-1","1e2","1.000000001",None,1):
    reject("XS_INVALID_FACTOR",xs({**xs_body,"laborFactor":bad}),400,"INVALID_INPUT")
reject("XS_EXTRA_CLIENT_RESOURCE",xs({**xs_body,"resources":[]}),400,"INVALID_INPUT")
reject("XS_QUERY_TAMPER",xs(path=xs_path+"?tenantId=91002"),400,"INVALID_INPUT")
reject("XS_EDGE_GET_REJECTED",call(xs_path,token=a,tenant=91001),403)
mark("XS_INPUT_AND_CURRENT_RUN_UNCHANGED",ok("XS_READBACK",call("/api/v1/sections/"+s1+"/inputs",token=a,tenant=91001))==xs_before and db_counts()==before and ok("XS_SUMMARY_READBACK",preview([m1]))["selectedSectionTotal"]=="385.00")
mark("SUMMARY_PREVIEW_HAS_NO_DB_SIDE_EFFECT",db_counts()==before)
section_zip=pp+"/section-reports.zip"
summary_zip=pp+"/summary-reports.zip"
def download_archive(path,body,token=a,tenant=91001):
    req=urllib.request.Request(BASE+path,data=json.dumps(body).encode(),method="POST",headers={"Content-Type":"application/json","X-Version":"v3","X-Access-Token":token,"X-Tenant-Id":str(tenant)})
    with urllib.request.urlopen(req,timeout=30) as res:
        content=res.read()
        if "members" in body:
            fields=[pid]+[v for m in body["members"] for v in (m["sectionId"],m["runId"])]
            kind,filename="SECTION_ZIP","wcp-section-reports-synthetic.zip"
        else:
            fields=[pid]+body["batchIds"]
            kind,filename="FROZEN_ZIP","wcp-frozen-summary-reports-synthetic.zip"
        mark("REPORT_ARCHIVE_HEADERS",verify_download_headers(res,content,kind,fields,filename,"application/zip"))
    with zipfile.ZipFile(io.BytesIO(content)) as outer:
        assert outer.testzip() is None
        files={n:outer.read(n) for n in outer.namelist()}
        assert len(files)==len(outer.namelist())
        for name,content in files.items():
            assert re.fullmatch(r"[0-9]{2}-wcp-(?:project-)?synthetic-[0-9a-f-]{36}[.]xlsx",name)
            with zipfile.ZipFile(io.BytesIO(content)) as inner:
                assert inner.testzip() is None
                for n in inner.namelist():ET.fromstring(inner.read(n))
    return files
def download_unit(run):
    req=urllib.request.Request(BASE+"/api/v1/calculations/"+run+"/report.xlsx",headers={"X-Version":"v3","X-Access-Token":a,"X-Tenant-Id":"91001"})
    with urllib.request.urlopen(req,timeout=30) as res:
        assert res.status==200
        return res.read()
unit_files=download_archive(section_zip,{"members":[m2,m1]})
unit_names=["01-wcp-synthetic-"+r2["runId"]+".xlsx","02-wcp-synthetic-"+r1["runId"]+".xlsx"]
mark("REPORT_SECTION_ARCHIVE_ORDER_AND_EXACT_BYTES",list(unit_files)==unit_names and list(unit_files.values())==[download_unit(r2["runId"]),download_unit(r1["runId"])])
mark("REPORT_SECTION_ARCHIVE_VIEWER",download_archive(section_zip,{"members":[m2,m1]},viewer)==unit_files)
reject("REPORT_SECTION_ARCHIVE_EMPTY",call(section_zip,"POST",{"members":[]},a,91001),400,"INVALID_INPUT")
reject("REPORT_SECTION_ARCHIVE_DUPLICATE",call(section_zip,"POST",{"members":[m1,m1]},a,91001),400,"INVALID_INPUT")
reject("REPORT_SECTION_ARCHIVE_LIMIT",call(section_zip,"POST",{"members":[m1]*21},a,91001),422,"CALCULATION_LIMIT")
reject("REPORT_SECTION_ARCHIVE_PENDING",call(section_zip,"POST",{"members":[m1,{"sectionId":s3,"runId":str(uuid.uuid4())}]},a,91001),422,"CONFIGURATION_UNAVAILABLE")
reject("REPORT_SECTION_ARCHIVE_UNGRANTED",call(section_zip,"POST",{"members":[m1]},other,91001),403,"FORBIDDEN")
reject("REPORT_SECTION_ARCHIVE_FOREIGN",call(section_zip,"POST",{"members":[m1]},foreign,91002),403,"FORBIDDEN")
reject("REPORT_SECTION_ARCHIVE_QUERY",call(section_zip+"?tenantId=91002","POST",{"members":[m1]},a,91001),400,"INVALID_INPUT")
reject("REPORT_SECTION_ARCHIVE_GET",call(section_zip,token=a,tenant=91001),403)
mark("REPORT_SECTION_ARCHIVE_NO_WRITES",db_counts()==before)
batch_endpoint=pp+"/summary-batches"
def freeze(command,members,token=a,tenant=91001,path=batch_endpoint):
    return call(path,"POST",{"commandId":command,"members":members},token,tenant)
def batch_counts():
    return sql("SELECT CONCAT((SELECT COUNT(*) FROM wcp_project_calc_run WHERE project_id='"+pid+"'),':',(SELECT COUNT(*) FROM wcp_project_run_member WHERE project_id='"+pid+"'));")
mark("BATCH_EMPTY_BEFORE_FREEZE",batch_counts()=="0:0")
reject("BATCH_VIEWER_WRITE_REJECTED",freeze("viewer-batch",[m1],viewer),403,"FORBIDDEN")
reject("BATCH_UNGRANTED_WRITE_REJECTED",freeze("other-batch",[m1],other),403,"FORBIDDEN")
reject("BATCH_FOREIGN_WRITE_REJECTED",freeze("foreign-batch",[m1],foreign,91002),403,"FORBIDDEN")
reject("BATCH_EMPTY_REJECTED",freeze("empty-batch",[]),400,"INVALID_INPUT")
reject("BATCH_DUPLICATE_REJECTED",freeze("duplicate-batch",[m1,m1]),400,"INVALID_INPUT")
reject("BATCH_PENDING_REJECTED",freeze("pending-batch",[m1,{"sectionId":s3,"runId":str(uuid.uuid4())}]),422,"CONFIGURATION_UNAVAILABLE")
reject("BATCH_CROSS_PROJECT_REJECTED",freeze("other-project-batch",[{"sectionId":foreign_section,"runId":r1["runId"]}]),403,"FORBIDDEN")
reject("BATCH_CLIENT_AMOUNT_REJECTED",freeze("client-batch",[{**m1,"total":"0.00"}]),400,"INVALID_INPUT")
mark("BATCH_INVALID_WRITES_ATOMIC",batch_counts()=="0:0")
with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
    futures=[pool.submit(freeze,"freeze-two",[m2,m1]) for _ in range(2)]
    frozen1,frozen2=[ok("BATCH_CONCURRENT_FREEZE",f.result()) for f in futures]
mark("BATCH_CONCURRENT_IDEMPOTENCY",frozen1==frozen2 and batch_counts()=="1:2")
header=frozen1["header"]
bid=str(uuid.UUID(header["batchId"]))
detail=batch_endpoint+"/"+bid
mark("BATCH_FROZEN_HEADER",header["projectId"]==pid and header["mode"]=="SYNTHETIC_FROZEN_SCOPE" and header["issueAllowed"] is False and header["selectedCount"]==2 and header["unselectedCount"]==1 and header["selectedSectionTotal"]=="1155.00" and re.fullmatch("[0-9a-f]{64}",header["scopeHash"]))
mark("BATCH_FROZEN_MEMBERS",[(m["order"],m["sectionId"],m["runId"],m["total"]) for m in frozen1["members"]]==[(1,s2,r2["runId"],"770.00"),(2,s1,r1["runId"],"385.00")] and all(m["quotaVersion"]=="SYNTH-QUOTA-1" and m["resourceVersion"]=="SYNTH-RESOURCE-1" and re.fullmatch("[0-9a-f]{40}",m["buildId"]) for m in frozen1["members"]))
mark("BATCH_READ_EXACT",ok("BATCH_DETAIL",call(detail,token=a,tenant=91001))==frozen1)
mark("BATCH_VIEWER_READ_EXACT",ok("BATCH_VIEWER_DETAIL",call(detail,token=viewer,tenant=91001))==frozen1)
history=ok("BATCH_HISTORY",call(batch_endpoint,token=a,tenant=91001))
mark("BATCH_HISTORY_EXACT",history["projectId"]==pid and history["hasMore"] is False and history["batches"]==[header])
reject("BATCH_OTHER_READ_REJECTED",call(detail,token=other,tenant=91001),403,"FORBIDDEN")
reject("BATCH_FOREIGN_READ_REJECTED",call(detail,token=foreign,tenant=91002),403,"FORBIDDEN")
reject("BATCH_WRONG_PROJECT_READ_REJECTED",call(PATH+"/"+foreign_project["id"]+"/summary-batches/"+bid,token=a,tenant=91001),403,"FORBIDDEN")
reject("BATCH_REORDER_CONFLICT",freeze("freeze-two",[m1,m2]),409,"COMMAND_CONFLICT")
reject("BATCH_DELETE_REJECTED",call(detail,"DELETE",token=a,tenant=91001),403)
def download_frozen(token=a,tenant=91001):
    req=urllib.request.Request(BASE+detail+"/report.xlsx",headers={"X-Version":"v3","X-Access-Token":token,"X-Tenant-Id":str(tenant)})
    with urllib.request.urlopen(req,timeout=30) as res:
        raw=res.read()
        mark("BATCH_XLSX_HEADERS",verify_download_headers(res,raw,"FROZEN_XLSX",[pid,bid,frozen1["header"]["scopeHash"]],
            "wcp-project-synthetic-"+bid+".xlsx","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))
        return raw
raw=download_frozen()
with zipfile.ZipFile(io.BytesIO(raw)) as z:
    mark("BATCH_XLSX_PACKAGE",z.testzip() is None and set(z.namelist())=={"[Content_Types].xml","_rels/.rels","xl/workbook.xml","xl/_rels/workbook.xml.rels","xl/worksheets/sheet1.xml"})
    for name in z.namelist():ET.fromstring(z.read(name))
    ns={"s":"http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
    root=ET.fromstring(z.read("xl/worksheets/sheet1.xml"))
    rows=[[c.findtext("s:is/s:t",default="",namespaces=ns) for c in row.findall("s:c",ns)] for row in root.findall(".//s:row",ns)]
    mark("BATCH_XLSX_EXACT_HEADER",["批次ID",bid] in rows and ["项目ID",pid] in rows and ["范围哈希",header["scopeHash"]] in rows and ["所选工程费合计","1155.00"] in rows and ["纳入工程数","2","未纳入工程数","1"] in rows)
    keys=("sectionId","sectionName","runId","inputRevision","configurationId","pricePlanVersionId","ratePlanVersionId","quotaVersion","resourceVersion","ruleVersion","engineVersion","buildId","total")
    mark("BATCH_XLSX_EXACT_ORDERED_MEMBERS",rows[-2:]==[[str(m["order"]),*[m[k] for k in keys]] for m in frozen1["members"]])
    mark("BATCH_XLSX_NO_FORMULA_OR_COERCION",not root.findall(".//s:f",ns) and all(c.get("t")=="inlineStr" for c in root.findall(".//s:c",ns)))
mark("BATCH_XLSX_VIEWER_EXACT",download_frozen(viewer)==raw)
project_files=download_archive(summary_zip,{"batchIds":[bid]})
mark("REPORT_FROZEN_ARCHIVE_EXACT_BYTES",project_files=={"01-wcp-project-synthetic-"+bid+".xlsx":raw})
mark("REPORT_FROZEN_ARCHIVE_VIEWER",download_archive(summary_zip,{"batchIds":[bid]},viewer)==project_files)
reject("REPORT_FROZEN_ARCHIVE_EMPTY",call(summary_zip,"POST",{"batchIds":[]},a,91001),400,"INVALID_INPUT")
reject("REPORT_FROZEN_ARCHIVE_DUPLICATE",call(summary_zip,"POST",{"batchIds":[bid,bid]},a,91001),400,"INVALID_INPUT")
reject("REPORT_FROZEN_ARCHIVE_LIMIT",call(summary_zip,"POST",{"batchIds":[bid]*21},a,91001),422,"CALCULATION_LIMIT")
reject("REPORT_FROZEN_ARCHIVE_ALL_OR_NOTHING",call(summary_zip,"POST",{"batchIds":[bid,str(uuid.uuid4())]},a,91001),403,"FORBIDDEN")
reject("REPORT_FROZEN_ARCHIVE_UNGRANTED",call(summary_zip,"POST",{"batchIds":[bid]},other,91001),403,"FORBIDDEN")
reject("REPORT_FROZEN_ARCHIVE_FOREIGN",call(summary_zip,"POST",{"batchIds":[bid]},foreign,91002),403,"FORBIDDEN")
reject("REPORT_FROZEN_ARCHIVE_QUERY",call(summary_zip+"?tenantId=91002","POST",{"batchIds":[bid]},a,91001),400,"INVALID_INPUT")
reject("REPORT_FROZEN_ARCHIVE_GET",call(summary_zip,token=a,tenant=91001),403)
fee_path=detail+"/fee-reference-preview"
def leaf(id,amount=None,rate=None,children=None):
    return {"id":id,"manualAmount":amount,"aRate":rate,"children":children or []}
fee_body={"bNodes":[leaf("parent","999","0.5",[leaf("b1","100"),leaf("b2",rate="0.01")])],"reserveManual":None,"reserveRate":"0.03","inflation":"2","interest":"3","special":"4"}
def fee_preview(body=fee_body,token=a,tenant=91001,path=fee_path):
    return call(path,"POST",body,token,tenant)
fee_result=ok("FEE_REFERENCE_FROZEN_SCOPE",fee_preview())
fr=fee_result["result"]
mark("FEE_REFERENCE_EXACT_HEADER",fee_result["mode"]=="SYNTHETIC_FEE_REFERENCE_ONLY" and fee_result["issueAllowed"] is False and fee_result["batchId"]==bid and fee_result["projectId"]==pid and fee_result["scopeHash"]==header["scopeHash"] and fee_result["selectedCount"]==2 and fee_result["unselectedCount"]==1 and fr["issueAllowed"] is False)
mark("FEE_REFERENCE_EXACT_VALUES",fr["selectedA"]["display"]=="1155.00" and fr["b"]["exact"]=="111.55" and fr["reserve"]["exact"]=="37.9965" and fr["c"]["exact"]=="39.9965" and fr["referenceTotal"]=={"exact":"1313.5465","display":"1313.55"})
mark("FEE_REFERENCE_PARENT_NO_DOUBLE_COUNT",[(v["id"],v["mode"]) for v in fr["bLines"]]==[("b1","MANUAL"),("b2","A_RATE"),("parent","CHILD_SUM")])
override=ok("FEE_REFERENCE_EXPLICIT_ZERO_OVERRIDE",fee_preview({**fee_body,"reserveManual":"0"}))
mark("FEE_REFERENCE_ZERO_RESERVE",override["result"]["reserveMode"]=="MANUAL" and override["result"]["referenceTotal"]["display"]=="1275.55")
mark("FEE_REFERENCE_VIEWER_READ_ONLY",ok("FEE_REFERENCE_VIEWER",fee_preview(token=viewer))==fee_result)
reject("FEE_REFERENCE_UNGRANTED",fee_preview(token=other),403,"FORBIDDEN")
reject("FEE_REFERENCE_FOREIGN",fee_preview(token=foreign,tenant=91002),403,"FORBIDDEN")
reject("FEE_REFERENCE_WRONG_PROJECT",fee_preview(path=PATH+"/"+foreign_project["id"]+"/summary-batches/"+bid+"/fee-reference-preview"),403,"FORBIDDEN")
reject("FEE_REFERENCE_CLIENT_A_REJECTED",fee_preview({**fee_body,"a":"0"}),400,"INVALID_INPUT")
reject("FEE_REFERENCE_MISSING_INTEREST",fee_preview({**fee_body,"interest":None}),400,"INVALID_INPUT")
reject("FEE_REFERENCE_MISSING_RESERVE",fee_preview({**fee_body,"reserveRate":None}),400,"INVALID_INPUT")
reject("FEE_REFERENCE_DUPLICATE_NODE",fee_preview({**fee_body,"bNodes":[leaf("dup","1"),leaf("dup","2")]}),400,"INVALID_INPUT")
reject("FEE_REFERENCE_BAD_RATE",fee_preview({**fee_body,"reserveRate":"3"}),400,"INVALID_INPUT")
reject("FEE_REFERENCE_BAD_FORMULA",fee_preview({**fee_body,"bNodes":[{**leaf("x","1"),"formula":"A+B"}]}),400,"INVALID_INPUT")
deep=leaf("deep","1")
for n in range(8):
    deep=leaf("depth-"+str(n),children=[deep])
reject("FEE_REFERENCE_TREE_DEPTH",fee_preview({**fee_body,"bNodes":[deep]}),400,"INVALID_INPUT")
reject("FEE_REFERENCE_NODE_LIMIT",fee_preview({**fee_body,"bNodes":[leaf("n"+str(n),"1") for n in range(101)]}),400,"INVALID_INPUT")
reject("FEE_REFERENCE_EDGE_GET_REJECTED",call(fee_path,token=a,tenant=91001),403)
reject("FEE_REFERENCE_QUERY_TAMPER",fee_preview(path=fee_path+"?tenantId=91002"),400,"INVALID_INPUT")
mark("FEE_REFERENCE_ZERO_WRITES",db_counts()==before and batch_counts()=="1:2" and download_frozen()==raw)
for token,tenant in [(other,91001),(foreign,91002)]:
    reject("BATCH_XLSX_UNAUTHORIZED",call(detail+"/report.xlsx",token=token,tenant=tenant),403,"FORBIDDEN")
reject("BATCH_XLSX_WRONG_PROJECT",call(PATH+"/"+foreign_project["id"]+"/summary-batches/"+bid+"/report.xlsx",token=a,tenant=91001),403,"FORBIDDEN")
reject("BATCH_XLSX_QUERY_TAMPER",call(detail+"/report.xlsx?tenantId=91002",token=a,tenant=91001),400,"INVALID_INPUT")
reject("BATCH_XLSX_WRITE_REJECTED",call(detail+"/report.xlsx","POST",{},a,91001),403)
mark("BATCH_NO_SECTION_SIDE_EFFECT",db_counts()==before and batch_counts()=="1:2")
sql("DELETE FROM wcp_project_grant WHERE tenant_id=91001 AND project_id='"+pid+"' AND user_id='wcp_mvp_view';")
try:
    reject("BATCH_REVOKED_READ_REJECTED",call(detail,token=viewer,tenant=91001),403,"FORBIDDEN")
    reject("BATCH_REVOKED_XLSX_REJECTED",call(detail+"/report.xlsx",token=viewer,tenant=91001),403,"FORBIDDEN")
    reject("FEE_REFERENCE_REVOKED_READ",fee_preview(token=viewer),403,"FORBIDDEN")
    reject("REPORT_FROZEN_ARCHIVE_REVOKED",call(summary_zip,"POST",{"batchIds":[bid]},viewer,91001),403,"FORBIDDEN")
finally:
    sql("INSERT INTO wcp_project_grant(tenant_id,project_id,user_id) VALUES(91001,'"+pid+"','wcp_mvp_view');")
sp="/api/v1/sections/"+s1
lease=acquire_fixture(call,sp,a,91001)
try:
    rerun=ok("SUMMARY_RERUN_SAME_REVISION",call(sp+"/calculations","POST",{"commandId":"summary-rerun","expectedRevision":r1["inputRevision"]},a,91001,lease))
    assert rerun["runId"]!=r1["runId"] and rerun["total"]==r1["total"]
    reject("SUMMARY_OLD_CURRENT_POINTER_REJECTED",preview([m1,m2]),409,"REVISION_CONFLICT")
    reject("REPORT_SECTION_ARCHIVE_OLD_POINTER",call(section_zip,"POST",{"members":[m2,m1]},a,91001),409,"REVISION_CONFLICT")
    reject("BATCH_OLD_POINTER_NEW_COMMAND_REJECTED",freeze("old-run",[m2,m1]),409,"REVISION_CONFLICT")
    mark("BATCH_REPLAY_AFTER_RERUN",ok("BATCH_REPLAY",freeze("freeze-two",[m2,m1]))==frozen1)
    mark("BATCH_HISTORICAL_AFTER_RERUN",ok("BATCH_READ_AFTER_RERUN",call(detail,token=a,tenant=91001))==frozen1)
    current=member(s1,rerun)
    mark("SUMMARY_NEW_CURRENT_POINTER_ACCEPTED",ok("SUMMARY_REFRESHED_PREVIEW",preview([current,m2]))["selectedSectionTotal"]=="1155.00")
    changes=[{"type":"SET_QUANTITY","itemId":item1,"unit":"m3","value":"251"}]
    updated=ok("SUMMARY_INPUT_CHANGED",call(sp+"/inputs","PATCH",{"commandId":"summary-change","expectedRevision":rerun["inputRevision"],"changes":changes},a,91001,lease))
    stale={r["sectionId"]:r for r in ok("SUMMARY_STALE_CANDIDATES",candidates())["sections"]}[s1]
    mark("SUMMARY_STALE_AMOUNT_HIDDEN",stale["availability"]=="STALE" and stale["total"] is None and stale["runId"] is None)
    reject("SUMMARY_STALE_BLOCKS_WHOLE_PREVIEW",preview([current,m2]),422,"CONFIGURATION_UNAVAILABLE")
    reject("BATCH_STALE_NEW_COMMAND_REJECTED",freeze("stale-run",[current,m2]),422,"CONFIGURATION_UNAVAILABLE")
    mark("BATCH_REPLAY_WHILE_STALE",ok("BATCH_STALE_REPLAY",freeze("freeze-two",[m2,m1]))==frozen1)
    mark("BATCH_XLSX_HISTORICAL_WHILE_STALE",download_frozen()==raw)
    mark("FEE_REFERENCE_HISTORICAL_WHILE_STALE",ok("FEE_REFERENCE_STALE",fee_preview())==fee_result)
    reject("REPORT_SECTION_ARCHIVE_STALE_ATOMIC",call(section_zip,"POST",{"members":[m2,current]},a,91001),422,"CONFIGURATION_UNAVAILABLE")
    mark("REPORT_FROZEN_ARCHIVE_STALE_UNCHANGED",download_archive(summary_zip,{"batchIds":[bid]})==project_files)
    mark("SUMMARY_EXPLICIT_OTHER_SECTION_STILL_VALID",ok("SUMMARY_OTHER_ONLY",preview([m2]))["selectedSectionTotal"]=="770.00")
    restored=ok("SUMMARY_RESTORE_INPUT",call(sp+"/inputs","PATCH",{"commandId":"summary-restore","expectedRevision":updated["inputRevision"],"changes":[{**changes[0],"value":"250"}]},a,91001,lease))
    final=ok("SUMMARY_RECALCULATE",call(sp+"/calculations","POST",{"commandId":"summary-final","expectedRevision":restored["inputRevision"]},a,91001,lease))
    mark("SUMMARY_RECALCULATED_EXACT",ok("SUMMARY_RESTORED_PREVIEW",preview([member(s1,final),m2]))["selectedSectionTotal"]=="1155.00")
finally:release_fixture(call,sp,a,91001,lease)
mark("SUMMARY_EXACT_DB_COUNTS",db_counts()=="4:4:6")
mark("BATCH_EXACT_DB_COUNTS",batch_counts()=="1:2")
mark("BATCH_FINAL_HISTORY_IMMUTABLE",ok("BATCH_FINAL_DETAIL",call(detail,token=a,tenant=91001))==frozen1)
mark("BATCH_XLSX_AFTER_RECALCULATE",download_frozen()==raw)
mark("FEE_REFERENCE_AFTER_RECALCULATE",ok("FEE_REFERENCE_HISTORY",fee_preview())==fee_result)
mark("REPORT_FROZEN_ARCHIVE_FINAL_UNCHANGED",download_archive(summary_zip,{"batchIds":[bid]})==project_files and batch_counts()=="1:2")
print("WCP-PROJECT-SUMMARY TOTAL",count,"assertions",flush=True)
