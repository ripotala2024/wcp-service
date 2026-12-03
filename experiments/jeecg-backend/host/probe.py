import os,sys,json,time,hashlib,subprocess,urllib.request,urllib.error,re,uuid
BASE="http://127.0.0.1:18081/jeecg-boot"
PASSWORD=os.environ["WCP_PROBE_PASSWORD"]
SECRET=os.environ["WCP_SIGNATURE_SECRET"]
# Pinned upstream CommonConstant.TENANT_ID; do not infer from older releases.
TENANT_HEADER="X-Tenant-Id"
count=0
def call(path,method="GET",payload=None,token=None,tenant=None,tenant_header=TENANT_HEADER):
    h={"Content-Type":"application/json","X-Version":"v3"}
    if token:h["X-Access-Token"]=token
    if tenant is not None:h[tenant_header]=str(tenant)
    req=urllib.request.Request(BASE+path,data=None if payload is None else json.dumps(payload).encode(),headers=h,method=method)
    try:
        with urllib.request.urlopen(req,timeout=30) as r:status=r.status;raw=r.read()
    except urllib.error.HTTPError as e:status=e.code;raw=e.read()
    try:body=json.loads(raw)
    except Exception:body={}
    return status,body

def describe(status,body):
    # Never print login payloads, tokens, headers, raw bodies or arbitrary errors.
    info={"http":status,"body_type":type(body).__name__}
    if isinstance(body,dict):
        info["keys"]=[k for k in ("code","success","result","message","amount","ok","error","status") if k in body]
        for k in ("code","status"):
            if isinstance(body.get(k),int):info[k]=body[k]
        if isinstance(body.get("success"),bool):info["success"]=body["success"]
        value=body.get("amount")
        if isinstance(value,str) and re.fullmatch(r"-?[0-9]{1,24}(\.[0-9]{1,12})?",value):info["amount"]=value
        message=str(body.get("message",body.get("error","")))
        markers=("WCP denied","FORBIDDEN","Unauthorized","Token","token","租户","权限","IllegalAccess","NullPointer","SQL","Exception")
        info["message_markers"]=[m for m in markers if m in message]
    return json.dumps(info,ensure_ascii=True,sort_keys=True)

def mark(name,ok,detail=""):
    global count
    if not ok:raise AssertionError(name+" "+str(detail))
    count+=1
    print("WCP-HOST",name,"PASS",detail,flush=True)
def captcha():
    key=uuid.uuid4().hex
    st,b=call("/sys/randomImage/"+key)
    if st!=200 or b.get("success")!=True:raise AssertionError("captcha endpoint failed: HTTP "+str(st)+" code "+str(b.get("code")))
    prefix=hashlib.md5((key+SECRET).encode()).hexdigest()
    # Read only the disposable fixture Redis instance: no production CAPTCHA bypass.
    r=subprocess.check_output(["docker","exec","wcp-host-redis","redis-cli","--scan","--pattern",prefix+"*"],text=True).splitlines()
    if len(r)!=1:raise AssertionError("expected exactly one fixture CAPTCHA key, got "+str(len(r)))
    code=r[0][len(prefix):]
    if not re.fullmatch(r"[a-z0-9]{4}",code):raise AssertionError("unexpected fixture code")
    return key,code
def login(user):
    key,code=captcha()
    st,b=call("/sys/login","POST",{"username":user,"password":PASSWORD,"captcha":code,"checkKey":key})
    ok=st==200 and b.get("success")==True and bool((b.get("result") or {}).get("token"))
    mark("LOGIN_"+user,ok,"HTTP "+str(st)+" code "+str(b.get("code")))
    return b["result"]["token"]
def allowed(name,path,token,tenant,amount=None):
    st,b=call(path,token=token,tenant=tenant)
    mark(name,st==200 and "amount" in b and (amount is None or b["amount"]==amount),describe(st,b))
def forbidden(name,path,token=None,tenant=None,payload=None,tenant_header=TENANT_HEADER):
    st,b=call(path,"POST" if payload is not None else "GET",payload,token,tenant,tenant_header)
    # Preserve explicit authorization-denial semantics. Generic 500 never passes.
    ok=st in (401,403) or (b.get("success")==False and b.get("code") in (401,403))
    mark(name,ok,describe(st,b))
mark("CAPTCHA_CHALLENGE",bool(captcha()))
a=login("wcp_probe_a");b=login("wcp_probe_b");hq=login("wcp_probe_hq")
allowed("A_READ_OWN","/wcp-probe/project/101",a,91001,"100.00000000")
allowed("B_READ_OWN","/wcp-probe/project/201",b,91002,"300.00000000")
forbidden("NO_TOKEN","/wcp-probe/project/101",None,91001)
forbidden("MISSING_TENANT","/wcp-probe/project/101",a,None)
forbidden("LEGACY_HEADER_NOT_CANONICAL","/wcp-probe/project/101",a,91001,tenant_header="tenant-id")
forbidden("FOREIGN_TENANT","/wcp-probe/project/201",a,91002)
forbidden("FOREIGN_PROJECT_ID","/wcp-probe/project/201",a,91001)
forbidden("UNGRANTED_SAME_TENANT","/wcp-probe/project/102",a,91001)
forbidden("BODY_TENANT_TAMPER","/wcp-probe/project/101",a,91001,{"tenantId":"91002","amount":"110"})
forbidden("VIEWER_CANNOT_WRITE","/wcp-probe/project/201",b,91002,{"amount":"500"})
allowed("DENIED_A_WRITE_NO_EFFECT","/wcp-probe/project/101",a,91001,"100.00000000")
allowed("DENIED_B_WRITE_NO_EFFECT","/wcp-probe/project/201",b,91002,"300.00000000")
st,res=call("/wcp-probe/project/101","POST",{"tenantId":"91001","amount":"123.456"},a,91001)
mark("AUTHENTICATED_WRITE",st==200 and res.get("ok")==True,describe(st,res))
allowed("PERSISTED_READ","/wcp-probe/project/101",a,91001,"123.45600000")
allowed("HQ_EXPLICIT_A","/wcp-probe/project/101",hq,91001)
allowed("HQ_EXPLICIT_B","/wcp-probe/project/201",hq,91002)
forbidden("HQ_NOT_UNIVERSAL","/wcp-probe/project/202",hq,91002)
forbidden("HQ_READ_ONLY","/wcp-probe/project/201",hq,91002,{"amount":"999"})
allowed("DENIED_HQ_WRITE_NO_EFFECT","/wcp-probe/project/201",b,91002,"300.00000000")
st,res=call("/wcp-probe/native-permission/101",token=a,tenant=91001)
print("WCP-HOST OBS NATIVE_SHIRO_EDIT_A",st,res.get("nativeEdit"),flush=True)
for p in ["/jmreport/list","/online/cgform/head/list","/airag/app/list","/jimubi/view","/sys/user/register","/openapi/call/example","/druid/index.html","/actuator/env"]:
    st,_=call(p,token=a,tenant=91001)
    mark("EDGE_DENY_"+p,st==403,"HTTP "+str(st))
print("WCP-HOST TOTAL",count,"positive and negative fixture assertions; not full production authorization",flush=True)
