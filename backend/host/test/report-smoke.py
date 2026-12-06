import os,json,hashlib,subprocess,urllib.request,urllib.error,re,uuid,concurrent.futures
BASE="http://127.0.0.1:18081"
PATH="/api/v1/projects"
count=0
def call(path, method="GET", body=None, token=None, tenant=None):
    h={"Content-Type":"application/json","X-Version":"v3"}
    if token: h["X-Access-Token"]=token
    if tenant is not None: h["X-Tenant-Id"]=str(tenant)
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
def create(token,tenant,cmd,name,extra=None):
    return call(PATH,"POST",{"commandId":cmd,"name":name,**(extra or {})},token,tenant)
def success(label,response):
    st,b=response
    mark(label,st==200 and isinstance(b.get("data"),dict) and bool(b.get("requestId")),st)
    return b["data"]
def deny(label,response,statuses):
    st,b=response
    mark(label,st in statuses,st)
def ids(token,tenant):
    st,b=call(PATH,token=token,tenant=tenant)
    mark("LIST_"+str(tenant),st==200 and isinstance(b.get("data"),list),st)
    return {p["id"] for p in b["data"]}



import io,zipfile,xml.etree.ElementTree as ET
def verify_download_headers(res,raw,kind,fields,filename,mime):
    scope=hashlib.sha256(("\n".join(["WCP-SYNTHETIC-DOWNLOAD-1",kind,*fields,""])).encode("utf-8")).hexdigest()
    return (res.status==200 and res.headers.get_content_type()==mime and res.headers["Cache-Control"]=="no-store"
        and res.headers["Content-Disposition"]=='attachment; filename="'+filename+'"'
        and res.headers["X-Content-Type-Options"]=="nosniff"
        and res.headers["X-WCP-Download-Version"]=="WCP-SYNTHETIC-DOWNLOAD-1"
        and res.headers["X-WCP-Download-Scope-Sha256"]==scope
        and res.headers["X-WCP-Download-Sha256"]==hashlib.sha256(raw).hexdigest()
        and res.headers["Content-Length"]==str(len(raw)) and raw[:4]==b"PK\x03\x04")

a=login("wcp_mvp_a"); b=login("wcp_mvp_b"); other=login("wcp_mvp_other")
st,body=call(PATH,token=a,tenant=91001);assert st==200
project=next(p for p in body["data"] if p["name"]=="Synthetic browser project")
st,body=call(PATH+"/"+project["id"]+"/sections",token=a,tenant=91001);assert st==200
section=next(s for s in body["data"] if s["name"]=="Synthetic browser coastal section")
st,body=call("/api/v1/sections/"+section["id"]+"/calculations",token=a,tenant=91001);assert st==200
views=body["data"];cur=next(v for v in views if v["current"])["run"]
old=next(v["run"] for v in views if not v["current"] and v["run"]["status"]=="SUCCESS")
failed=next(v["run"] for v in views if v["run"]["status"]=="FAILED")
path="/api/v1/calculations/"+cur["runId"]+"/report"
report=success("REPORT_CURRENT",call(path,token=a,tenant=91001))
mark("REPORT_FROZEN_TRACE",report==success("REPORT_TRACE",call("/api/v1/calculations/"+cur["runId"]+"/trace",token=a,tenant=91001)) and report["run"]["total"]=="1425.60")
for row in [old,failed]:
    for suffix in ["/report","/report.xlsx"]:
        deny("REPORT_NONCURRENT_REJECTED",call("/api/v1/calculations/"+row["runId"]+suffix,token=a,tenant=91001),(422,))
for suffix in ["",".xlsx"]:
    deny("REPORT_OTHER_TENANT",call(path+suffix,token=b,tenant=91002),(403,))
    deny("REPORT_SAME_TENANT_UNGRANTED",call(path+suffix,token=other,tenant=91001),(403,))
    deny("REPORT_EDGE_WRITE_DENIED",call(path+suffix,"POST",{},a,91001),(403,))
    deny("REPORT_NO_TOKEN",call(path+suffix,tenant=91001),(401,403))
    deny("REPORT_TAMPER_QUERY",call(path+suffix+"?tenantId=91002",token=a,tenant=91001),(400,))
for suffix in [".csv",".xlsx/extra","/extra"]:
    deny("REPORT_EDGE_UNKNOWN_ROUTE_DENIED",call(path+suffix,token=a,tenant=91001),(403,))
req=urllib.request.Request(BASE+path+".xlsx",headers={"X-Version":"v3","X-Access-Token":a,"X-Tenant-Id":"91001"})
with urllib.request.urlopen(req,timeout=30) as res:
    raw=res.read()
    mark("REPORT_XLSX_HEADERS",verify_download_headers(res,raw,"SECTION_XLSX",[cur["sectionId"],cur["runId"],cur["inputRevision"]],
        "wcp-synthetic-"+cur["runId"]+".xlsx","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))
with zipfile.ZipFile(io.BytesIO(raw)) as z:
    assert z.testzip() is None
    mark("REPORT_XLSX_PACKAGE",set(z.namelist())=={"[Content_Types].xml","_rels/.rels","xl/workbook.xml","xl/_rels/workbook.xml.rels","xl/worksheets/sheet1.xml"})
    for name in z.namelist():ET.fromstring(z.read(name))
    ns={"s":"http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
    root=ET.fromstring(z.read("xl/worksheets/sheet1.xml"))
    rows=[[c.findtext("s:is/s:t",default="",namespaces=ns) for c in row.findall("s:c",ns)] for row in root.findall(".//s:row",ns)]
    mark("REPORT_EXACT_SUMMARY",["直接费",cur["direct"],"取费",cur["fee"],"合计","1425.60"] in rows and ["运行ID",cur["runId"]] in rows and ["输入修订","14"] in rows)
    mark("REPORT_NO_FORMULAS_OR_NUMERIC_COERCION",not root.findall(".//s:f",ns) and all(c.get("t")=="inlineStr" for c in root.findall(".//s:c",ns)))
    for item in report["items"]:assert [item[k] for k in ("itemId","quotaId","sourceRef","unit","basis","quantity","factor","direct")] in rows
    for resource in report["resources"]:assert [resource[k] for k in ("instanceId","itemId","sourceId","lineId","sourceRef","unit","consumptionPerBasis","basePrice","adoptedPrice","amountQuantity","amount")] in rows
    mark("REPORT_ALL_FROZEN_ROWS",True)
print("WCP-REPORT TOTAL",count,"assertions",flush=True)
