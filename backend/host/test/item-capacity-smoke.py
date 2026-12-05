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




a=login("wcp_mvp_a")
st,body=call(PATH,token=a,tenant=91001);assert st==200
project=next(p for p in body["data"] if p["name"]=="Synthetic browser project")
section=success("CAPACITY_SECTION",call(PATH+"/"+project["id"]+"/sections","POST",{"name":"Synthetic capacity boundary section","commandId":"capacity-create","configurationId":"SYNTH-COASTAL-BUDGET-01"},a,91001))
sp="/api/v1/sections/"+section["id"]
fixture_lease=acquire_fixture(call,sp,a,91001)
assert section["inputRevision"]=="0"
def adopt(command,revision):
    return call(sp+"/items","POST",{"commandId":command,"expectedRevision":str(revision),"quotaId":"SYNTH-ARITH-001"},a,91001,fixture_lease)
first=None
for revision in range(99):
    st,body=adopt("capacity-"+str(revision),revision)
    assert st==200 and body["data"]["inputRevision"]==str(revision+1)
    if revision==0:first=body["data"]
mark("CAPACITY_99_ADOPTED",True)
# Two independent HTTP connections race for the last slot at the same revision.
with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
    futures={name:pool.submit(adopt,name,99) for name in ("capacity-race-a","capacity-race-b")}
    outcomes={name:f.result() for name,f in futures.items()}
assert sorted(st for st,_ in outcomes.values())==[200,409]
winner=next(name for name,(st,_) in outcomes.items() if st==200)
loser=next(name for name,(st,_) in outcomes.items() if st==409)
last=outcomes[winner][1]["data"]
mark("CAPACITY_CONCURRENT_LAST_SLOT",last["inputRevision"]=="100" and outcomes[loser][1]["error"]["code"]=="REVISION_CONFLICT")
st,body=adopt(loser,100)
mark("CAPACITY_101_REJECTED",st==422 and body["error"]["code"]=="CALCULATION_LIMIT",st)
st,body=adopt("capacity-overflow",100)
mark("CAPACITY_NEW_OVERFLOW_REJECTED",st==422 and body["error"]["code"]=="CALCULATION_LIMIT",st)
st,body=adopt(winner,99)
mark("CAPACITY_LAST_REPLAY",st==200 and body["data"]==last,st)
st,body=adopt("capacity-0",0)
mark("CAPACITY_OLD_REPLAY",st==200 and body["data"]==first,st)
st,body=call(sp+"/items",token=a,tenant=91001)
mark("CAPACITY_ALL_100_VISIBLE",st==200 and len(body["data"])==100 and len({i["id"] for i in body["data"]})==100,st)
assert first["itemId"] in {i["id"] for i in body["data"]} and last["itemId"] in {i["id"] for i in body["data"]}
st,body=call(sp+"/inputs",token=a,tenant=91001)
mark("CAPACITY_ALL_300_RESOURCES",st==200 and len(body["data"]["resources"])==300 and body["data"]["inputRevision"]=="100",st)
st,body=call(sp,token=a,tenant=91001)
mark("CAPACITY_REVISION_UNCHANGED",st==200 and body["data"]["inputRevision"]=="100",st)
print("WCP-CAPACITY TOTAL",count,"assertions",flush=True)
release_fixture(call,sp,a,91001,fixture_lease)
