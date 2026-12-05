import os,json,hashlib,subprocess,urllib.request,urllib.error,re,uuid,concurrent.futures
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

# Run only against the isolated synthetic host after the original DB checks.
assert subprocess.check_output(["docker","inspect","--format",'{{index .Config.Labels "wcp.disposable"}}',"wcp-mvp-mysql"],text=True).strip()=="true"
def sql(statement):
    return subprocess.check_output(["docker","exec","-i","-e","MYSQL_PWD","wcp-mvp-mysql","mysql","-uroot","--batch","--skip-column-names","jeecg-boot"],input=statement,text=True,timeout=10,stderr=subprocess.DEVNULL).strip()
def ok(label,response):
    st,b=response
    mark(label,st==200 and isinstance(b.get("data"),dict),st)
    return b["data"]
def reject(label,response,status,code):
    st,b=response
    mark(label,st==status and b.get("error",{}).get("code")==code,st)
def proof(lease):
    return {k:lease[k] for k in ("leaseId","fence")}
a=login("wcp_mvp_a")
other=login("wcp_mvp_other")
viewer=login("wcp_mvp_view")
foreign=login("wcp_mvp_b")
project=ok("LEASE_PROJECT",call(PATH,"POST",{"commandId":"lease-project","name":"Synthetic edit lease project"},a,91001))
pid=str(uuid.UUID(project["id"]))
def section(name):
    return ok("LEASE_SECTION_"+name,call(PATH+"/"+pid+"/sections","POST",{"commandId":"lease-"+name,"name":"Synthetic lease "+name,"configurationId":"SYNTH-COASTAL-BUDGET-01"},a,91001))
one=section("one")
two=section("two")
sid=str(uuid.UUID(one["id"]));sid2=str(uuid.UUID(two["id"]))
sp="/api/v1/sections/"+sid
tp="/api/v1/sections/"+sid2
def acquire(client,token=a,tenant=91001,path=sp):
    return call(path+"/edit-lease/acquire","POST",{"clientId":client},token,tenant)
def renew(lease,token=a):
    return call(sp+"/edit-lease/renew","POST",proof(lease),token,91001)
def release(lease,token=a,path=sp):
    return call(path+"/edit-lease/release","POST",proof(lease),token,91001)
def adopt(cmd,revision,lease=None,token=a):
    return call(sp+"/items","POST",{"commandId":cmd,"expectedRevision":revision,"quotaId":"SYNTH-ARITH-001"},token,91001,None if lease is None else proof(lease))
c1,c2,c3,c4=[str(uuid.uuid4()) for _ in range(4)]
reject("LEASE_MISSING_ADOPT",adopt("missing","0"),409,"EDIT_LEASE_LOST")
reject("LEASE_MISSING_SAVE",call(sp+"/inputs","PATCH",{"commandId":"missing-save","expectedRevision":"0","changes":[{"type":"SET_RATE","feeCode":"FEE-DEMO","state":"ENABLED","value":"0.1"}]},a,91001),409,"EDIT_LEASE_LOST")
reject("LEASE_MISSING_CALC",call(sp+"/calculations","POST",{"commandId":"missing-calc","expectedRevision":"0"},a,91001),409,"EDIT_LEASE_LOST")
reject("LEASE_OTHER_WITHOUT_GRANT",acquire(c2,other),403,"FORBIDDEN")
reject("LEASE_VIEWER_NO_WRITE_ROLE",acquire(c2,viewer),403,"FORBIDDEN")
reject("LEASE_CROSS_TENANT",acquire(c2,foreign,91002),403,"FORBIDDEN")
lease=ok("LEASE_ACQUIRE",acquire(c1))
same=ok("LEASE_ACQUIRE_REPLAY",acquire(c1))
mark("LEASE_SAME_CLIENT_IDENTICAL",same==lease)
reject("LEASE_SAME_ACCOUNT_OTHER_CLIENT",acquire(c2),409,"EDIT_LEASE_OCCUPIED")
parallel=ok("LEASE_OTHER_SECTION_PARALLEL",acquire(c3,path=tp))
mark("LEASE_SECTION_SCOPE",parallel["leaseId"]!=lease["leaseId"])
adopted=ok("LEASE_VALID_ADOPT",adopt("first","0",lease))
renewed=ok("LEASE_RENEW",renew(lease))
mark("LEASE_RENEW_SAME_FENCE",proof(renewed)==proof(lease) and renewed["expiresAt"]>=lease["expiresAt"])
# A second authorized writer is allowed to read, not to take the active lease.
sql("INSERT INTO wcp_project_grant(tenant_id,project_id,user_id) VALUES(91001,'"+pid+"','wcp_mvp_other');")
st,_=call(sp,token=other,tenant=91001)
mark("LEASE_AUTHORIZED_PEER_READ",st==200,st)
reject("LEASE_AUTHORIZED_PEER_OCCUPIED",acquire(c2,other),409,"EDIT_LEASE_OCCUPIED")
reject("LEASE_OTHER_USER_CANNOT_USE_PROOF",adopt("peer-stolen","1",lease,other),409,"EDIT_LEASE_LOST")
# Expire via the disposable DB clock rather than sleeping or modifying production TTL.
sql("UPDATE wcp_section_edit_lease SET expires_at=TIMESTAMPADD(SECOND,-1,UTC_TIMESTAMP(6)) WHERE tenant_id=91001 AND section_id='"+sid+"';")
reject("LEASE_EXPIRED_RENEW",renew(lease),409,"EDIT_LEASE_LOST")
takeover=ok("LEASE_EXPIRED_TAKEOVER",acquire(c2,other))
mark("LEASE_MONOTONIC_FENCE",int(takeover["fence"])==int(lease["fence"])+1 and takeover["leaseId"]!=lease["leaseId"])
reject("LEASE_STALE_NEW_ADOPT",adopt("stale","1",lease),409,"EDIT_LEASE_LOST")
reject("LEASE_STALE_NEW_SAVE",call(sp+"/inputs","PATCH",{"commandId":"stale-save","expectedRevision":"1","changes":[{"type":"SET_RATE","feeCode":"FEE-DEMO","state":"ENABLED","value":"0.1"}]},a,91001,proof(lease)),409,"EDIT_LEASE_LOST")
reject("LEASE_STALE_NEW_CALC",call(sp+"/calculations","POST",{"commandId":"stale-calc","expectedRevision":"1"},a,91001,proof(lease)),409,"EDIT_LEASE_LOST")
mark("LEASE_STALE_RELEASE_NO_EFFECT",ok("LEASE_STALE_RELEASE",release(lease))["released"] is False)
reject("LEASE_ACTIVE_PEER_UNCHANGED",acquire(c4),409,"EDIT_LEASE_OCCUPIED")
mark("LEASE_COMMITTED_COMMAND_REPLAY",ok("LEASE_REPLAY_NO_PROOF",adopt("first","0"))==adopted)
mark("LEASE_RELEASE",ok("LEASE_PEER_RELEASE",release(takeover,other))["released"] is True)
mark("LEASE_RELEASE_IDEMPOTENT",ok("LEASE_PEER_RELEASE_AGAIN",release(takeover,other))["released"] is False)
third=ok("LEASE_REACQUIRE",acquire(c4))
mark("LEASE_FENCE_NOT_RESET",int(third["fence"])==int(takeover["fence"])+1)
mark("LEASE_CROSS_SECTION_PROOF",ok("LEASE_WRONG_SECTION_RELEASE",release(third,path=tp))["released"] is False)
mark("LEASE_NO_REJECTED_WRITES",sql("SELECT CONCAT(input_revision,':',calculation_state) FROM wcp_section WHERE id='"+sid+"';")=="1:NOT_CALCULATED")
mark("LEASE_NO_REJECTED_RECEIPTS",sql("SELECT COUNT(*) FROM wcp_item_adopt_receipt WHERE section_id='"+sid+"';")=="1" and sql("SELECT COUNT(*) FROM wcp_input_save_receipt WHERE section_id='"+sid+"';")=="0" and sql("SELECT COUNT(*) FROM wcp_calc_run WHERE section_id='"+sid+"';")=="0")
assert ok("LEASE_FINAL_RELEASE",release(third))["released"] is True
assert ok("LEASE_PARALLEL_RELEASE",release(parallel,path=tp))["released"] is True
# Two real HTTP transactions racing for a released section may grant only one lease.
with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
    futures=[pool.submit(acquire,str(uuid.uuid4()),token) for token in (a,other)]
    outcomes=[future.result() for future in futures]
mark("LEASE_CONCURRENT_ACQUIRE_ONE_WINNER",sorted(st for st,_ in outcomes)==[200,409])
winner=next(i for i,(st,_) in enumerate(outcomes) if st==200)
loser=1-winner
mark("LEASE_CONCURRENT_DENIAL",outcomes[loser][1]["error"]["code"]=="EDIT_LEASE_OCCUPIED")
won=outcomes[winner][1]["data"]
mark("LEASE_CONCURRENT_NEXT_FENCE",int(won["fence"])==int(third["fence"])+1)
assert ok("LEASE_CONCURRENT_RELEASE",release(won,(a,other)[winner]))["released"] is True
print("WCP-SERVER-LEASE TOTAL",count,"assertions",flush=True)
