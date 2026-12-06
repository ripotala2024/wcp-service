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


import contextlib,select,time
# Test-only lock holder in the runner-owned disposable database. No application
# hooks, sleeps in application transactions, or artificial async engine.
MYSQL=["docker","exec","-i","-e","MYSQL_PWD","wcp-mvp-mysql","mysql","-uroot","--batch","--skip-column-names","--unbuffered","jeecg-boot"]
def sql(statement):
    return subprocess.check_output(MYSQL,input=statement,text=True,timeout=4,stderr=subprocess.DEVNULL).strip()
assert subprocess.check_output(["docker","inspect","--format",'{{index .Config.Labels "wcp.disposable"}}',"wcp-mvp-mysql"],text=True,timeout=4).strip()=="true"
@contextlib.contextmanager
def held(statement):
    p=subprocess.Popen(MYSQL,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True,bufsize=1)
    try:
        p.stdin.write("START TRANSACTION; "+statement+"; SELECT CONCAT('LOCK_HELD:',CONNECTION_ID());\n")
        p.stdin.flush()
        if not select.select([p.stdout],[],[],6)[0]: raise AssertionError("LOCK_HOLDER_TIMEOUT")
        line=p.stdout.readline().strip()
        if not re.fullmatch(r"LOCK_HELD:[0-9]+",line): raise AssertionError("LOCK_HOLDER_FAILED")
        yield line.split(":")[1]
    finally:
        # Close the client even when a probe fails; the server rolls back its
        # transaction. Normal path sends ROLLBACK explicitly before EOF.
        try:
            if p.poll() is None:
                p.stdin.write("ROLLBACK;\n");p.stdin.flush()
        except (BrokenPipeError,OSError): pass
        finally:
            try: p.stdin.close()
            except OSError: pass
            try: p.wait(timeout=5)
            except subprocess.TimeoutExpired:
                p.kill();p.wait(timeout=5)
            p.stdout.close()

def waiting_for_connection(connection,table):
    assert connection.isdigit() and table in ("wcp_section_current_result","wcp_section_item")
    return sql("""
SELECT DISTINCT w.REQUESTING_ENGINE_TRANSACTION_ID
FROM performance_schema.data_lock_waits w
JOIN performance_schema.threads t ON t.THREAD_ID=w.BLOCKING_THREAD_ID
JOIN performance_schema.data_locks d ON d.ENGINE=w.ENGINE AND d.ENGINE_LOCK_ID=w.REQUESTING_ENGINE_LOCK_ID
WHERE t.PROCESSLIST_ID="""+connection+" AND d.OBJECT_SCHEMA='jeecg-boot' AND d.OBJECT_NAME='"+table+"';")
def waiting_for_transaction(transaction):
    assert transaction.isdigit()
    return sql("""
SELECT DISTINCT d.OBJECT_NAME
FROM performance_schema.data_lock_waits w
JOIN performance_schema.data_locks d ON d.ENGINE=w.ENGINE AND d.ENGINE_LOCK_ID=w.REQUESTING_ENGINE_LOCK_ID
WHERE w.BLOCKING_ENGINE_TRANSACTION_ID="""+transaction+" AND d.OBJECT_SCHEMA='jeecg-boot' AND d.OBJECT_NAME IN ('wcp_section','wcp_project_grant');")
def observe(probe,future,label,validator):
    deadline=time.monotonic()+8
    while time.monotonic()<deadline:
        observed=probe()
        if validator(observed):
            mark(label,not future.done())
            return observed
        if future.done(): raise AssertionError(label+"_COMPLETED_WITHOUT_OBSERVED_WAIT")
        time.sleep(.15)
    raise AssertionError(label+"_WAIT_NOT_OBSERVED")

a=login("wcp_mvp_a")
st,body=call(PATH,token=a,tenant=91001)
assert st==200
project=next(p for p in body["data"] if p["name"]=="Synthetic browser project")
st,body=call(PATH+"/"+project["id"]+"/sections",token=a,tenant=91001)
assert st==200
section=next(s for s in body["data"] if s["name"]=="Synthetic browser coastal section")
sid=str(uuid.UUID(section["id"]));sp="/api/v1/sections/"+sid;cp=sp+"/calculations"
fixture_lease=acquire_fixture(call,sp,a,91001)
assert section["inputRevision"]=="12" and section["calculationState"]=="VALID"
st,body=call(sp+"/items",token=a,tenant=91001)
assert st==200 and len(body["data"])==1
item=str(uuid.UUID(body["data"][0]["id"]))
def calculate(cmd,rev):return call(cp,"POST",{"commandId":cmd,"expectedRevision":rev},a,91001,fixture_lease)
def save(cmd,rev,value):
    return call(sp+"/inputs","PATCH",{"commandId":cmd,"expectedRevision":rev,"changes":[{"type":"SET_QUANTITY","itemId":item,"unit":"m3","value":value}]},a,91001,fixture_lease)
def trace(run):return success("LOCK_TRACE",call("/api/v1/calculations/"+run["runId"]+"/trace",token=a,tenant=91001))
def view(run):return success("LOCK_VIEW",call("/api/v1/calculations/"+run["runId"],token=a,tenant=91001))
def current_state(revision,state):
    s=success("LOCK_SECTION_STATE",call(sp,token=a,tenant=91001))
    mark("LOCK_REVISION_STATE",s["inputRevision"]==revision and s["calculationState"]==state)
def check_run(run,revision,total):
    mark("LOCK_RESULT",run["status"]=="SUCCESS" and run["inputRevision"]==revision and run["total"]==total)
# A calculates first and holds the section lock, but is actually blocked on
# publishing the existing result pointer. B's save must wait for A's transaction.
with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
    with held("SELECT run_id INTO @locked FROM wcp_section_current_result WHERE tenant_id=91001 AND section_id='"+sid+"' FOR UPDATE") as lock:
        old_future=pool.submit(calculate,"lock-calc-first","12")
        calc_tx=observe(lambda:waiting_for_connection(lock,"wcp_section_current_result"),old_future,"CALC_PUBLICATION_LOCK_WAIT",str.isdigit)
        save_future=pool.submit(save,"lock-save-second","12","800")
        observe(lambda:waiting_for_transaction(calc_tx),save_future,"SAVE_WAITING_FOR_CALC_TRANSACTION",lambda v: bool(v) and set(v.splitlines()).issubset({"wcp_section","wcp_project_grant"}))
    old=success("LOCK_CALC_FIRST_COMMITTED",old_future.result(timeout=30))
    saved=success("LOCK_SAVE_SECOND_COMMITTED",save_future.result(timeout=30))
check_run(old,"12","1108.80")
mark("LOCK_SAVE_ADVANCED",saved["inputRevision"]=="13")
current_state("13","STALE")
mark("LOCK_OLD_NOT_CURRENT",view(old)["current"] is False)
old_trace=trace(old)
new=success("LOCK_RECALC_13",calculate("lock-new-13","13"))
check_run(new,"13","1267.20")
mark("LOCK_NEW_CURRENT",view(new)["current"] is True)
# A save locks the section and blocks on the item row. B's calculation with the
# old revision must wait for A, then fail 409 instead of publishing an old run.
with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
    with held("SELECT id INTO @locked FROM wcp_section_item WHERE id='"+item+"' FOR UPDATE") as lock:
        save_future=pool.submit(save,"lock-save-first","13","900")
        save_tx=observe(lambda:waiting_for_connection(lock,"wcp_section_item"),save_future,"SAVE_ITEM_LOCK_WAIT",str.isdigit)
        stale_future=pool.submit(calculate,"lock-stale-calc","13")
        observe(lambda:waiting_for_transaction(save_tx),stale_future,"CALC_WAITING_FOR_SAVE_TRANSACTION",lambda v: bool(v) and set(v.splitlines()).issubset({"wcp_section","wcp_project_grant"}))
    saved=success("LOCK_SAVE_FIRST_COMMITTED",save_future.result(timeout=30))
    status,body=stale_future.result(timeout=30)
mark("LOCK_SAVE_FIRST_ADVANCED",saved["inputRevision"]=="14")
mark("LOCK_STALE_CALC_REJECTED",status==409 and body.get("error",{}).get("code")=="REVISION_CONFLICT",status)
current_state("14","STALE")
final=success("LOCK_RECALC_14",calculate("lock-new-14","14"))
check_run(final,"14","1425.60")
mark("LOCK_FINAL_CURRENT",view(final)["current"] is True)
mark("LOCK_OLD_TRACE_FROZEN",trace(old)==old_trace)
mark("LOCK_REPLAY_OLD_IDENTICAL",success("LOCK_REPLAY_OLD",calculate("lock-calc-first","12"))==old)
mark("LOCK_REPLAY_CANNOT_PUBLISH",view(final)["current"] is True and view(old)["current"] is False)
mark("LOCK_REJECTED_NO_RUN",sql("SELECT COUNT(*) FROM wcp_calc_run WHERE tenant_id=91001 AND section_id='"+sid+"' AND command_id='lock-stale-calc';")=="0")
print("WCP-LOCK-RACE TOTAL",count,"assertions",flush=True)
release_fixture(call,sp,a,91001,fixture_lease)
