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

# Separate phase after original V005 database assertions. Same real server and persisted fixture.
a=login("wcp_mvp_a"); b=login("wcp_mvp_b"); viewer=login("wcp_mvp_view"); other=login("wcp_mvp_other")
st,body=call(PATH,token=a,tenant=91001)
assert st==200
project=next(v for v in body["data"] if v["name"]=="Synthetic A project")
st,body=call(PATH+"/"+project["id"]+"/sections",token=a,tenant=91001)
assert st==200
section=next(v for v in body["data"] if v["inputRevision"]=="6")
sid=section["id"]; sp="/api/v1/sections/"+sid; cp=sp+"/calculations"
fixture_lease=acquire_fixture(call,sp,a,91001)
def calc(cmd,rev,token=a,tenant=91001):
    return call(cp,"POST",{"commandId":cmd,"expectedRevision":rev},token,tenant,fixture_lease if token==a and tenant==91001 else None)
def read(run,token=a,tenant=91001):
    return call("/api/v1/calculations/"+run["runId"],token=token,tenant=tenant)
def trace(run,token=a,tenant=91001):
    return call("/api/v1/calculations/"+run["runId"]+"/trace",token=token,tenant=tenant)
def failed(label,reply):
    st,body=reply
    mark(label,st==422 and body.get("error",{}).get("code")=="CALCULATION_FAILED" and body["data"]["status"]=="FAILED" and body["data"].get("total") is None,st)
    return body["data"]
def save(cmd,rev,changes):
    return success("CALC_SAVE_"+cmd,call(sp+"/inputs","PATCH",{"commandId":cmd,"expectedRevision":rev,"changes":changes},a,91001,fixture_lease))
def qty(item,value):
    return {"type":"SET_QUANTITY","itemId":item,"unit":"m3","value":value}
def price(instance,value):
    return {"type":"SET_PRICE","resourceInstanceId":instance,"value":value}
def fee(state,value):
    return {"type":"SET_RATE","feeCode":"FEE-DEMO","state":state,"value":value}
def check_total(label,run,total):
    mark(label,run["status"]=="SUCCESS" and run["total"]==total and run["engineVersion"]=="SYNTH-BIGDECIMAL-1" and re.fullmatch("[a-f0-9]{40}",run["buildId"]) is not None)
def fixture_sql(statement):
    subprocess.run(["docker","exec","-i","-e","MYSQL_PWD","wcp-mvp-mysql","mysql","-uroot","jeecg-boot"],input=statement,text=True,check=True,stdout=subprocess.DEVNULL)
deny("CALC_NO_TOKEN",call(cp,"POST",{"commandId":"no","expectedRevision":"6"},tenant=91001),(401,403))
deny("CALC_VIEWER",calc("view","6",viewer),(403,))
deny("CALC_UNGRANTED",calc("other","6",other),(403,))
deny("CALC_FOREIGN",calc("foreign","6",b,91002),(403,))
deny("CALC_STALE",calc("stale","5"),(409,))
f=failed("CALC_MISSING",calc("missing","6"))
ft=success("CALC_FAILURE_TRACE",trace(f))
mark("CALC_MISSING_DIAGNOSTICS",{"MISSING_QUANTITY","MISSING_PRICE"}.issubset({v["code"] for v in ft["issues"]}))
mark("CALC_FAILED_REPLAY",failed("CALC_FAILURE_REPLAY",calc("missing","6"))==f)
st,body=call(sp+"/items",token=a,tenant=91001)
assert st==200
i1,i2,i3=body["data"]
snapshot=success("CALC_INPUTS",call(sp+"/inputs",token=a,tenant=91001))
material=next(v for v in snapshot["resources"] if v["itemId"]==i1["id"] and v["resourceId"]=="DEMO-MATERIAL")
batch=[qty(i3["id"],"0"),*[price(v["id"],v["basePrice"]) for v in snapshot["resources"]],fee("ENABLED","0.10")]
rev=save("complete","6",batch)["inputRevision"]
mark("CALC_REV7",rev=="7")
with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
    replies=list(pool.map(lambda _: calc("base",rev),range(2)))
run=success("CALC_FIRST",replies[0]); again=success("CALC_PARALLEL",replies[1])
mark("CALC_PARALLEL_IDENTICAL",run==again)
check_total("CALC_385",run,"385.00")
mark("CALC_BASE_AMOUNTS",run["direct"]=="350" and run["fee"]=="35" and run["inputRevision"]=="7")
oldtrace=success("CALC_TRACE",trace(run))
mark("CALC_TRACE_FACTORS",next(v for v in oldtrace["items"] if v["itemId"]==i1["id"])["factor"]=="2.5")
mark("CALC_TRACE_RESOURCE",next(v for v in oldtrace["resources"] if v["instanceId"]==material["id"])["amount"]=="150")
mark("CALC_CURRENT",success("CALC_VIEW",read(run))["current"] is True)
rev=save("price32",rev,[price(material["id"],"32")])["inputRevision"]
mark("CALC_STALE_AFTER_SAVE",success("CALC_OLD_VIEW",read(run))["calculationState"]=="STALE")
changed=success("CALC_CHANGED",calc("price32",rev)); check_total("CALC_396",changed,"396.00")
mark("CALC_HISTORY_FROZEN",success("CALC_OLD_TRACE",trace(run))==oldtrace)
mark("CALC_OLD_REPLAY",success("CALC_REPLAY_OLD",calc("base","7"))==run)
deny("CALC_COMMAND_CONFLICT",calc("base",rev),(409,))
rev=save("quantity500",rev,[qty(i1["id"],"500"),price(material["id"],"30")])["inputRevision"]
larger=success("CALC_LARGER",calc("quantity500",rev)); check_total("CALC_770",larger,"770.00")
rev=save("zero",rev,[fee("ENABLED","0")])["inputRevision"]
zero=success("CALC_ZERO",calc("zero",rev)); check_total("CALC_ZERO_TOTAL",zero,"700.00")
mark("CALC_ZERO_STATE",zero["feeState"]=="ENABLED" and zero["rate"]=="0")
rev=save("disabled",rev,[fee("DISABLED",None)])["inputRevision"]
disabled=success("CALC_DISABLED",calc("disabled",rev)); check_total("CALC_DISABLED_TOTAL",disabled,"700.00")
mark("CALC_DISABLED_STATE",disabled["feeState"]=="DISABLED" and disabled.get("rate") is None)
# Old replies can arrive at a client after a newer run. The synchronous server
# serializes capture/publication; replay must never publish the old result.
mark("CALC_OLD_FAILED_REPLAY_AFTER_SUCCESS",failed("CALC_REPLAY_OLD_FAILED",calc("missing","6"))==f)
mark("CALC_OLD_SUCCESS_REPLAY_AFTER_SUCCESS",success("CALC_REPLAY_OLD_SUCCESS",calc("base","7"))==run)
deny("CALC_LATE_FRESH_OLD_REVISION",calc("late-old-revision","7"),(409,))
mark("CALC_CURRENT_UNCHANGED_BY_OLD_REPLAY",success("CALC_CURRENT_AFTER_REPLAY",read(disabled))["current"] is True)
st,body=call(cp,token=a,tenant=91001)
mark("CALC_HISTORY_CURRENT_FIRST",st==200 and len(body["data"])==6 and body["data"][0]["run"]["runId"]==disabled["runId"] and body["data"][0]["current"] is True and sum(v["current"] for v in body["data"])==1,st)
rev=save("missingrate",rev,[fee("MISSING",None)])["inputRevision"]
last=failed("CALC_MISSING_RATE",calc("missingrate",rev))
mark("CALC_FAILED_NOT_CURRENT",success("CALC_FAILED_VIEW",read(last))["current"] is False)
mark("CALC_OLD_SUCCESS_RETAINED",success("CALC_DISABLED_VIEW",read(disabled))["calculationState"]=="FAILED" and success("CALC_DISABLED_TRACE",trace(disabled))["run"]["total"]=="700.00")
mark("CALC_FAILED_INPUT_RETAINED",success("CALC_FINAL_INPUTS",call(sp+"/inputs",token=a,tenant=91001))["fee"]["state"]=="MISSING")
mark("CALC_OLD_SUCCESS_REPLAY_AFTER_FAILURE",success("CALC_REPLAY_SUCCESS_AFTER_FAILURE",calc("base","7"))==run)
mark("CALC_FAILED_STATE_UNCHANGED_BY_OLD_REPLAY",success("CALC_FAILURE_STATE_AFTER_REPLAY",read(disabled))["calculationState"]=="FAILED")
st,body=call(cp,token=a,tenant=91001)
mark("CALC_HISTORY_FAILED_NO_CURRENT",st==200 and len(body["data"])==7 and not any(v["current"] for v in body["data"]),st)
session=success("SESSION_VERIFIED_IDENTITY",call("/api/v1/session",token=a,tenant=91001))
mark("SESSION_SCOPE_EXACT",session=={"userId":"wcp_mvp_a","tenantId":"91001"})
deny("SESSION_NO_TOKEN",call("/api/v1/session",tenant=91001),(401,403))
deny("SESSION_FOREIGN_TENANT",call("/api/v1/session",token=a,tenant=91002),(401,403))
deny("SESSION_QUERY_TAMPER",call("/api/v1/session?userId=wcp_mvp_b",token=a,tenant=91001),(400,))
deny("CALC_HISTORY_FOREIGN",call(cp,token=b,tenant=91002),(403,))
deny("CALC_HISTORY_UNGRANTED",call(cp,token=other,tenant=91001),(403,))
deny("CALC_FOREIGN_READ",read(run,b,91002),(403,))
deny("CALC_UNGRANTED_TRACE",trace(run,other,91001),(403,))
fixture_sql("DELETE FROM wcp_project_grant WHERE tenant_id=91001 AND user_id='wcp_mvp_a' AND project_id='"+str(uuid.UUID(project["id"]))+"';")
deny("CALC_REVOKED_REPLAY",calc("base","7"),(403,))
deny("CALC_REVOKED_TRACE",trace(run),(403,))
deny("CALC_HISTORY_REVOKED",call(cp,token=a,tenant=91001),(403,))
fixture_sql("INSERT INTO wcp_project_grant(tenant_id,project_id,user_id) VALUES(91001,'"+str(uuid.UUID(project["id"]))+"','wcp_mvp_a');")
print("WCP-CALC TOTAL",count,"assertions",flush=True)
release_fixture(call,sp,a,91001,fixture_lease)
