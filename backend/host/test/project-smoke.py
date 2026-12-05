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
a=login("wcp_mvp_a"); b=login("wcp_mvp_b"); viewer=login("wcp_mvp_view"); other=login("wcp_mvp_other")
deny("NO_TOKEN",call(PATH,tenant=91001),(401,403))
deny("BAD_TOKEN",call(PATH,token="not-a-token",tenant=91001),(401,403))
deny("MISSING_TENANT",call(PATH,token=a),(401,403))
deny("FOREIGN_TENANT",call(PATH,token=a,tenant=91002),(401,403))
deny("QUERY_TENANT",call(PATH+"?tenantId=91002",token=a,tenant=91001),(400,403))
deny("BODY_TENANT",create(a,91001,"tamper","synthetic",{"tenantId":"91002"}),(400,403))
deny("VIEWER_CREATE",create(viewer,91001,"blocked","synthetic"),(403,))
deny("INVALID_NAME",create(a,91001,"bad"," "),(400,))
first=success("CREATE_A",create(a,91001,"same","Synthetic A project"))
mark("A_SCOPE",first["tenantId"]=="91001" and first["stage"]=="BUDGET" and first["revision"]=="0")
replay=success("REPLAY_A",create(a,91001,"same","Synthetic A project"))
mark("SAME_ID",replay==first)
deny("COMMAND_CONFLICT",create(a,91001,"same","Different name"),(409,))
second=success("CREATE_B_SAME_KEY",create(b,91002,"same","Synthetic B project"))
mark("B_SCOPE",second["tenantId"]=="91002" and second["id"]!=first["id"])
with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
    replies=list(pool.map(lambda _: create(a,91001,"parallel","Parallel synthetic project"),range(2)))
x=success("PARALLEL_FIRST",replies[0]); y=success("PARALLEL_SECOND",replies[1])
mark("PARALLEL_SAME_ID",x==y)
mark("A_ONLY_OWN",ids(a,91001)=={first["id"],x["id"]})
mark("B_ONLY_OWN",ids(b,91002)=={second["id"]})
mark("SAME_TENANT_UNGRANTED",ids(other,91001)==set())
mark("VIEWER_UNGRANTED",ids(viewer,91001)==set())
for path in ["/jeecg-boot/sys/user/register","/jeecg-boot/jmreport/list","/jeecg-boot/actuator/env","/jeecg-boot/api/v1/projects"]:
    deny("EDGE_DENY_"+path,call(path,token=a,tenant=91001),(403,))
print("WCP-PROJECT TOTAL",count,"assertions",flush=True)
