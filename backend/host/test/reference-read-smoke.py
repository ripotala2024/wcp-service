import os,json,hashlib,subprocess,urllib.request,urllib.error,re,uuid,concurrent.futures
from fixture_lease import acquire_fixture,release_fixture
BASE="http://127.0.0.1:18081"
PATH="/api/v1/projects"
count=0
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


a=login("wcp_mvp_a"); b=login("wcp_mvp_b"); viewer=login("wcp_mvp_view")
ref="/api/v1/standards/REF-COASTAL-BUDGET-01/quotas"
detail_path=ref+"/TEST-REF-001"
st,body=call(ref,token=a,tenant=91001)
mark("REFERENCE_LIST",st==200 and len(body["data"])==1 and body["data"][0]["id"]=="TEST-REF-001",st)
detail=success("REFERENCE_DETAIL",call(detail_path,token=a,tenant=91001))
mark("REFERENCE_READ_ONLY",detail["evidenceKind"]=="SYNTHETIC_TEST" and detail["adoptionAllowed"] is False and detail["calculationAllowed"] is False and detail["sourceRepository"]=="synthetic-test" and detail["sourceRevision"]=="fixture-v1")
mark("REFERENCE_PROVENANCE",detail["sourceRef"]=={"file":"fixture","sourceId":"Q1"} and len(detail["payloadSha256"])==64 and detail["basis"]=="100" and detail["unit"]=="m²")
mark("REFERENCE_ORDINARY_RESOURCES",[(v["resourceCode"],v["consumptionPerBasis"],v["basePrice"],v["consumptionSource"]["sourceId"]) for v in detail["resources"]]==[("TEST-A","1","2","CA"),("TEST-B","1","3","CB")])
mark("REFERENCE_EXCLUDED_BASE",len(detail["excludedRows"])==1 and detail["excludedRows"][0]["reason"]=="BASE_PRICE_PSEUDO_ROW" and detail["excludedRows"][0]["reportedSubtotal"]=="5.00")
st,body=call(ref+"?q=missing",token=a,tenant=91001)
mark("REFERENCE_SEARCH_EMPTY",st==200 and body["data"]==[],st)
mark("REFERENCE_VIEWER_READ",success("REFERENCE_VIEWER_DETAIL",call(detail_path,token=viewer,tenant=91001))==detail)
deny("REFERENCE_OTHER_TENANT_LIST",call(ref,token=b,tenant=91002),(422,))
deny("REFERENCE_OTHER_TENANT_DETAIL",call(detail_path,token=b,tenant=91002),(422,))
deny("REFERENCE_WRONG_TENANT_SELECTION",call(detail_path,token=a,tenant=91002),(401,403))
deny("REFERENCE_NO_TOKEN",call(detail_path,tenant=91001),(401,403))
deny("REFERENCE_WRITE_DENIED",call(detail_path,"POST",{},a,91001),(403,))
deny("REFERENCE_QUERY_TAMPER",call(detail_path+"?tenantId=91002",token=a,tenant=91001),(400,))
st,body=call(PATH,token=a,tenant=91001)
assert st==200
project=next(p for p in body["data"] if p["name"]=="Synthetic A project")
deny("REFERENCE_CREATE_SECTION_DENIED",call(PATH+"/"+project["id"]+"/sections","POST",{"commandId":"ref-after-import","name":"Synthetic reference blocked","configurationId":"REF-COASTAL-BUDGET-01"},a,91001),(422,))
st,body=call(PATH+"/"+project["id"]+"/sections",token=a,tenant=91001)
assert st==200
section=next(s for s in body["data"] if s["inputRevision"]=="12")
sp="/api/v1/sections/"+section["id"]
fixture_lease=acquire_fixture(call,sp,a,91001)
deny("REFERENCE_CANNOT_ADOPT_IN_SYNTHETIC",call("/api/v1/sections/"+section["id"]+"/items","POST",{"commandId":"ref-adopt-blocked","expectedRevision":"12","quotaId":"TEST-REF-001"},a,91001,fixture_lease),(422,))
mark("REFERENCE_REOPEN_IMMUTABLE",success("REFERENCE_READ_AGAIN",call(detail_path,token=a,tenant=91001))==detail)
print("WCP-REFERENCE TOTAL",count,"assertions",flush=True)
release_fixture(call,sp,a,91001,fixture_lease)
