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
# Only the disposable CI DB is mutated, after the original positive and negative tests.
def fixture_sql(statement):
    subprocess.run(["docker","exec","-i","-e","MYSQL_PWD","wcp-mvp-mysql","mysql","-uroot","jeecg-boot"],input=statement,text=True,check=True,stdout=subprocess.DEVNULL)
# Test revocation before replay: membership, operation permission and project grant are rechecked.
fixture_sql("DELETE FROM wcp_project_grant WHERE tenant_id=91001 AND user_id='wcp_mvp_a' AND project_id='"+str(uuid.UUID(first["id"]))+"';")
deny("REVOKED_GRANT_REPLAY",create(a,91001,"same","Synthetic A project"),(403,))
mark("REVOKED_PROJECT_HIDDEN",ids(a,91001)=={x["id"]})
fixture_sql("INSERT INTO wcp_project_grant(tenant_id,project_id,user_id) VALUES(91001,'"+str(uuid.UUID(first["id"]))+"','wcp_mvp_a');")
fixture_sql("DELETE FROM sys_role_permission WHERE role_id='wcp_mvp_role_a' AND permission_id='wcp_mvp_create';")
deny("REVOKED_ROLE_REPLAY",create(a,91001,"same","Synthetic A project"),(403,))
fixture_sql("INSERT INTO sys_role_permission(id,role_id,permission_id) VALUES('wcp_mvp_role_a_create','wcp_mvp_role_a','wcp_mvp_create');")
fixture_sql("UPDATE sys_user_tenant SET status='0' WHERE user_id='wcp_mvp_a' AND tenant_id=91001;")
deny("REVOKED_MEMBERSHIP_REPLAY",create(a,91001,"same","Synthetic A project"),(401,403))
fixture_sql("UPDATE sys_user_tenant SET status='1' WHERE user_id='wcp_mvp_a' AND tenant_id=91001;")
# Invalidate a real token's server-side session key, equivalent to cache session expiry.
# Never print or pass the token on a subprocess command line.
deleted=subprocess.check_output(["docker","exec","-i","wcp-mvp-redis","redis-cli","-x","DEL"],input="prefix_user_token:"+b,text=True).strip()
mark("SESSION_CACHE_REMOVED",deleted=="1")
deny("EXPIRED_SESSION",call(PATH,token=b,tenant=91002),(401,403))
print("WCP-PROJECT TOTAL",count,"assertions",flush=True)

# Same real host, existing projects and roles; preserve the original 45-test total above.
count=0
b=login("wcp_mvp_b")
config="SYNTH-COASTAL-BUDGET-01"
ref_config="REF-COASTAL-BUDGET-01"
catalog_path="/api/v1/standards/configurations"
st,body=call(catalog_path,token=a,tenant=91001)
mark("SECTION_CONFIG_LIST",st==200 and isinstance(body.get("data"),list),st)
configs={c["id"]:c for c in body["data"]}
mark("SECTION_CONFIG_VERSION_GUARD",set(configs)=={config,ref_config} and configs[config]["adoptionAllowed"] is True and configs[config]["calculationAllowed"] is False and configs[ref_config]["adoptionAllowed"] is False and configs[ref_config]["calculationAllowed"] is False)
deny("SECTION_CATALOG_NO_TOKEN",call(catalog_path,tenant=91001),(401,403))
deny("SECTION_CATALOG_WRITE_DENIED",call(catalog_path,"POST",{},a,91001),(403,))
def sections(project):
    return PATH+"/"+project["id"]+"/sections"
def section_path(section):
    return "/api/v1/sections/"+section["id"]
def create_section(project,token,tenant,cmd,name="Synthetic coastal draft",cfg=config,extra=None):
    return call(sections(project),"POST",{"commandId":cmd,"name":name,"configurationId":cfg,**(extra or {})},token,tenant)
deny("SECTION_REFERENCE_NOT_ADOPTABLE",create_section(first,a,91001,"ref",cfg=ref_config),(422,))
deny("SECTION_UNKNOWN_CONFIG",create_section(first,a,91001,"unknown",cfg="MISSING"),(422,))
deny("SECTION_VIEWER_CREATE",create_section(first,viewer,91001,"view"),(403,))
deny("SECTION_UNGRANTED_CREATE",create_section(first,other,91001,"other"),(403,))
deny("SECTION_FOREIGN_PROJECT",create_section(second,a,91001,"foreign"),(403,))
deny("SECTION_TAMPER_BODY",create_section(first,a,91001,"tamper",extra={"tenantId":"91002"}),(400,))
s=success("SECTION_CREATE_A",create_section(first,a,91001,"same"))
mark("SECTION_FIELDS",s["tenantId"]=="91001" and s["projectId"]==first["id"] and s["configurationId"]==config and s["professional"]=="COASTAL" and s["stage"]=="BUDGET" and s["inputRevision"]=="0" and s["calculationState"]=="NOT_CALCULATED" and s["pricePlanVersionId"]!=s["ratePlanVersionId"])
mark("SECTION_REPLAY_IDENTICAL",success("SECTION_REPLAY",create_section(first,a,91001,"same"))==s)
deny("SECTION_COMMAND_CONFLICT",create_section(first,a,91001,"same",name="Different name"),(409,))
deny("SECTION_CONFIG_COMMAND_CONFLICT",create_section(first,a,91001,"same",cfg=ref_config),(409,))
with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
    replies=list(pool.map(lambda _: create_section(first,a,91001,"parallel"),range(2)))
p=success("SECTION_PARALLEL_1",replies[0]); q=success("SECTION_PARALLEL_2",replies[1])
mark("SECTION_PARALLEL_SAME_ID",p==q and p["id"]!=s["id"] and p["pricePlanVersionId"]!=s["pricePlanVersionId"] and p["ratePlanVersionId"]!=s["ratePlanVersionId"])
t=success("SECTION_CREATE_B_SAME_KEY",create_section(second,b,91002,"same"))
mark("SECTION_B_SCOPE",t["tenantId"]=="91002" and t["id"]!=s["id"])
mark("SECTION_REOPEN",success("SECTION_READ",call(section_path(s),token=a,tenant=91001))==s)
st,body=call(sections(first),token=a,tenant=91001)
mark("SECTION_LIST",st==200 and {v["id"] for v in body["data"]}=={s["id"],p["id"]})
deny("SECTION_FOREIGN_READ",call(section_path(t),token=a,tenant=91001),(403,))
deny("SECTION_UNGRANTED_READ",call(section_path(s),token=other,tenant=91001),(403,))
deny("SECTION_UNGRANTED_LIST",call(sections(first),token=other,tenant=91001),(403,))
deny("SECTION_QUERY_TAMPER",call(section_path(s)+"?tenantId=91002",token=a,tenant=91001),(400,))
deny("SECTION_NO_TOKEN",call(section_path(s),tenant=91001),(401,403))
fixture_sql("DELETE FROM wcp_project_grant WHERE tenant_id=91001 AND user_id='wcp_mvp_a' AND project_id='"+str(uuid.UUID(first["id"]))+"';")
deny("SECTION_REVOKED_REPLAY",create_section(first,a,91001,"same"),(403,))
deny("SECTION_REVOKED_READ",call(section_path(s),token=a,tenant=91001),(403,))
fixture_sql("INSERT INTO wcp_project_grant(tenant_id,project_id,user_id) VALUES(91001,'"+str(uuid.UUID(first["id"]))+"','wcp_mvp_a');")
print("WCP-SECTION TOTAL",count,"assertions",flush=True)

count=0
quota_id="SYNTH-ARITH-001"
qp="/api/v1/standards/"+config+"/quotas"
st,body=call(qp,token=a,tenant=91001)
mark("QUOTA_LIST",st==200 and [v["id"] for v in body["data"]]==[quota_id],st)
st,body=call(qp+"?q=ARITH",token=a,tenant=91001)
mark("QUOTA_SEARCH",st==200 and [v["id"] for v in body["data"]]==[quota_id],st)
st,body=call(qp+"?q=missing",token=a,tenant=91001)
mark("QUOTA_SEARCH_EMPTY",st==200 and body["data"]==[],st)
detail=success("QUOTA_DETAIL",call(qp+"/"+quota_id,token=a,tenant=91001))
mark("QUOTA_BASIS_AND_VERSION",detail["basis"]=="100" and detail["unit"]=="m3" and detail["configurationId"]==config and detail["quotaVersion"]=="SYNTH-QUOTA-1" and detail["resourceVersion"]=="SYNTH-RESOURCE-1")
mark("QUOTA_RESOURCE_VALUES",[(v["resourceId"],v["consumptionPerBasis"],v["basePrice"]) for v in detail["resources"]]==[("DEMO-LABOR","0.4","100"),("DEMO-MATERIAL","2","30"),("DEMO-MACHINE","0.2","200")])
deny("QUOTA_REF_ONLY",call("/api/v1/standards/"+ref_config+"/quotas",token=a,tenant=91001),(422,))
deny("QUOTA_READ_NO_TOKEN",call(qp,tenant=91001),(401,403))
deny("QUOTA_WRITE_DENIED",call(qp,"POST",{},a,91001),(403,))
deny("QUOTA_QUERY_TAMPER",call(qp+"?tenantId=91002",token=a,tenant=91001),(400,))
ip=section_path(s)+"/items"
fixture_lease=acquire_fixture(call,section_path(s),a,91001)
def adopt(cmd,rev,quota=quota_id,token=a,tenant=91001,path=ip,extra=None):
    return call(path,"POST",{"commandId":cmd,"expectedRevision":rev,"quotaId":quota,**(extra or {})},token,tenant,fixture_lease if token==a and tenant==91001 else None)
deny("ITEM_MISSING_QUOTA",adopt("missing","0","MISSING"),(422,))
deny("ITEM_FOREIGN",adopt("foreign","0",path=section_path(t)+"/items"),(403,))
deny("ITEM_UNGRANTED",adopt("other","0",token=other),(403,))
deny("ITEM_VIEWER",adopt("view","0",token=viewer),(403,))
deny("ITEM_BODY_TAMPER",adopt("tamper","0",extra={"tenantId":"91002"}),(400,))
i1=success("ITEM_ADOPT_1",adopt("adopt-1","0"))
mark("ITEM_FIRST_REVISION",i1["inputRevision"]=="1" and i1["quotaId"]==quota_id and i1["configurationId"]==config)
i2=success("ITEM_ADOPT_2",adopt("adopt-2","1"))
mark("ITEM_INDEPENDENT",i2["itemId"]!=i1["itemId"] and i2["inputRevision"]=="2")
mark("ITEM_REPLAY_ORIGINAL",success("ITEM_REPLAY",adopt("adopt-1","0"))==i1)
deny("ITEM_COMMAND_CONFLICT",adopt("adopt-1","1"),(409,))
deny("ITEM_STALE_REVISION",adopt("stale","0"),(409,))
with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
    replies=list(pool.map(lambda _: adopt("adopt-parallel","2"),range(2)))
i3=success("ITEM_PARALLEL_1",replies[0]); i4=success("ITEM_PARALLEL_2",replies[1])
mark("ITEM_PARALLEL_SAME",i3==i4 and i3["inputRevision"]=="3")
st,body=call(ip,token=a,tenant=91001)
mark("ITEM_REOPEN_LIST",st==200 and [v["id"] for v in body["data"]]==[i1["itemId"],i2["itemId"],i3["itemId"]] and all(v.get("quantity") is None for v in body["data"]))
mark("ITEM_SECTION_REVISION",success("ITEM_SECTION_REOPEN",call(section_path(s),token=a,tenant=91001))["inputRevision"]=="3")
mark("ITEM_SECTION_CREATE_REPLAY_FROZEN",success("SECTION_REPLAY_AFTER_ADOPTION",create_section(first,a,91001,"same"))==s)
deny("ITEM_FOREIGN_READ",call(section_path(t)+"/items",token=a,tenant=91001),(403,))
deny("ITEM_UNGRANTED_READ",call(ip,token=other,tenant=91001),(403,))
fixture_sql("DELETE FROM wcp_project_grant WHERE tenant_id=91001 AND user_id='wcp_mvp_a' AND project_id='"+str(uuid.UUID(first["id"]))+"';")
deny("ITEM_REVOKED_REPLAY",adopt("adopt-1","0"),(403,))
deny("ITEM_REVOKED_READ",call(ip,token=a,tenant=91001),(403,))
fixture_sql("INSERT INTO wcp_project_grant(tenant_id,project_id,user_id) VALUES(91001,'"+str(uuid.UUID(first["id"]))+"','wcp_mvp_a');")
print("WCP-ITEM TOTAL",count,"assertions",flush=True)

count=0
inp=section_path(s)+"/inputs"
initial=success("INPUT_READ_INITIAL",call(inp,token=a,tenant=91001))
mark("INPUT_INDEPENDENT_RESOURCES",len(initial["resources"])==9 and len({v["id"] for v in initial["resources"]})==9 and all(v.get("adoptedPrice") is None for v in initial["resources"]))
mark("INPUT_INITIAL_MISSING",initial["fee"]["state"]=="MISSING" and initial["fee"].get("value") is None)
by_item=[v for v in initial["resources"] if v["itemId"]==i1["itemId"]]
material=next(v for v in by_item if v["resourceId"]=="DEMO-MATERIAL")
def quantity(item,value,unit="m3"):
    return {"type":"SET_QUANTITY","itemId":item,"value":value,"unit":unit}
def price(resource,value):
    return {"type":"SET_PRICE","resourceInstanceId":resource,"value":value}
def fee(state,value):
    return {"type":"SET_RATE","feeCode":"FEE-DEMO","state":state,"value":value}
def save(cmd,rev,changes,token=a,tenant=91001,path=inp):
    return call(path,"PATCH",{"commandId":cmd,"expectedRevision":rev,"changes":changes},token,tenant,fixture_lease if token==a and tenant==91001 else None)
batch=[quantity(i1["itemId"],"250"),quantity(i2["itemId"],"0"),*[price(v["id"],v["basePrice"]) for v in by_item],fee("ENABLED","0.10")]
deny("INPUT_STALE",save("stale","2",batch),(409,))
deny("INPUT_VIEWER",save("view","3",batch,token=viewer),(403,))
deny("INPUT_UNGRANTED",save("other","3",batch,token=other),(403,))
deny("INPUT_FOREIGN",save("foreign","3",batch,path=section_path(t)+"/inputs"),(403,))
deny("INPUT_WRONG_UNIT",save("unit","3",[quantity(i1["itemId"],"99","m2")]),(400,))
deny("INPUT_NUMERIC_NOT_STRING",save("float","3",[quantity(i1["itemId"],12.5)]),(400,))
deny("INPUT_EXCESS_SCALE",save("scale","3",[quantity(i1["itemId"],"0.123456789")]),(400,))
deny("INPUT_DUPLICATE_TARGET",save("dup","3",[quantity(i1["itemId"],"1"),quantity(i1["itemId"],"2")]),(400,))
deny("INPUT_ATOMIC_INVALID_TARGET",save("atomic","3",[quantity(i1["itemId"],"999"),price(str(uuid.uuid4()),"1")]),(400,))
mark("INPUT_REJECT_NO_EFFECT",success("INPUT_UNCHANGED",call(inp,token=a,tenant=91001))==initial)
one=success("INPUT_SAVE",save("save1","3",batch))
mark("INPUT_SAVE_REVISION",one["inputRevision"]=="4" and one["pricePlanVersionId"]!=initial["pricePlanVersionId"] and one["ratePlanVersionId"]!=initial["ratePlanVersionId"])
after=success("INPUT_REOPEN",call(inp,token=a,tenant=91001))
mark("INPUT_PRICE_AND_RATE",after["inputRevision"]=="4" and after["fee"]["state"]=="ENABLED" and after["fee"]["value"]=="0.1" and {v["resourceId"]:v["adoptedPrice"] for v in after["resources"] if v["itemId"]==i1["itemId"]}=={"DEMO-LABOR":"100","DEMO-MATERIAL":"30","DEMO-MACHINE":"200"})
st,body=call(ip,token=a,tenant=91001)
mark("INPUT_QUANTITY_DISTINCT",st==200 and [v.get("quantity") for v in body["data"]]==["250","0",None])
mark("INPUT_CANONICAL_REPLAY",success("INPUT_REPLAY",save("save1","3",list(reversed(batch))))==one)
deny("INPUT_COMMAND_CONFLICT",save("save1","3",[fee("ENABLED","0")]),(409,))
two=success("INPUT_CHANGE_PRICE_ZERO_RATE",save("save2","4",[price(material["id"],"32"),fee("ENABLED","0")]))
zero=success("INPUT_ZERO_READ",call(inp,token=a,tenant=91001))
mark("INPUT_ZERO_RATE_NOT_DISABLED",two["inputRevision"]=="5" and zero["fee"]["state"]=="ENABLED" and zero["fee"]["value"]=="0")
mark("INPUT_PRICE_COPY",next(v for v in zero["resources"] if v["id"]==material["id"])["adoptedPrice"]=="32" and next(v for v in zero["resources"] if v["id"]==material["id"])["basePrice"]=="30" and all(v.get("adoptedPrice") is not None for v in zero["resources"] if v["itemId"]==i1["itemId"]))
with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
    replies=list(pool.map(lambda _: save("save3","5",[fee("DISABLED",None)]),range(2)))
three=success("INPUT_PARALLEL_1",replies[0]); four=success("INPUT_PARALLEL_2",replies[1])
mark("INPUT_PARALLEL_SAME",three==four and three["inputRevision"]=="6" and three["pricePlanVersionId"]==two["pricePlanVersionId"])
last=success("INPUT_DISABLED_READ",call(inp,token=a,tenant=91001))
mark("INPUT_DISABLED_DISTINCT",last["fee"]["state"]=="DISABLED" and last["fee"].get("value") is None)
mark("INPUT_OLD_RECEIPT_FROZEN",success("INPUT_OLD_REPLAY",save("save1","3",batch))==one)
mark("INPUT_SECTION_POINTER",success("INPUT_SECTION_READ",call(section_path(s),token=a,tenant=91001))["ratePlanVersionId"]==three["ratePlanVersionId"])
mark("INPUT_CREATE_RECEIPT_FROZEN",success("INPUT_CREATE_REPLAY",create_section(first,a,91001,"same"))==s)
deny("INPUT_FOREIGN_READ",call(section_path(t)+"/inputs",token=a,tenant=91001),(403,))
deny("INPUT_UNGRANTED_READ",call(inp,token=other,tenant=91001),(403,))
fixture_sql("DELETE FROM wcp_project_grant WHERE tenant_id=91001 AND user_id='wcp_mvp_a' AND project_id='"+str(uuid.UUID(first["id"]))+"';")
deny("INPUT_REVOKED_REPLAY",save("save1","3",batch),(403,))
deny("INPUT_REVOKED_READ",call(inp,token=a,tenant=91001),(403,))
fixture_sql("INSERT INTO wcp_project_grant(tenant_id,project_id,user_id) VALUES(91001,'"+str(uuid.UUID(first["id"]))+"','wcp_mvp_a');")
print("WCP-INPUT TOTAL",count,"assertions",flush=True)
release_fixture(call,section_path(s),a,91001,fixture_lease)
