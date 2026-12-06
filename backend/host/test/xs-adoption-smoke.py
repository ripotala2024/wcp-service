import os,json,hashlib,subprocess,urllib.request,urllib.error,re,uuid,concurrent.futures,io,zipfile,xml.etree.ElementTree as ET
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

# Dedicated project; does not change the prior summary/workbench fixture counts.
a=login("wcp_mvp_a")
other=login("wcp_mvp_other")
foreign=login("wcp_mvp_b")
viewer=login("wcp_mvp_view")
pid=str(uuid.UUID(ok("XS_ADOPT_PROJECT",call(PATH,"POST",{"commandId":"xs-adoption-project","name":"Synthetic XS adoption project"},a,91001))["id"]))
pp=PATH+"/"+pid
def create(name):
    return str(uuid.UUID(ok("XS_ADOPT_SECTION",call(pp+"/sections","POST",{"commandId":"xs-"+uuid.uuid4().hex,"name":name,"configurationId":"SYNTH-COASTAL-BUDGET-01"},a,91001))["id"]))
sid=create("Synthetic XS adoption section")
other_sid=create("Synthetic XS independent section")
sp="/api/v1/sections/"+sid
op="/api/v1/sections/"+other_sid
def section_counts():
    return sql("SELECT CONCAT((SELECT input_revision FROM wcp_section WHERE id='"+sid+"'),':',(SELECT COUNT(*) FROM wcp_input_save_receipt WHERE section_id='"+sid+"'),':',(SELECT COUNT(*) FROM wcp_calc_run WHERE section_id='"+sid+"'),':',(SELECT COUNT(*) FROM wcp_item_xs_input WHERE section_id='"+sid+"'),':',(SELECT COUNT(*) FROM wcp_calc_xs_item x JOIN wcp_calc_run r ON r.id=x.run_id WHERE r.section_id='"+sid+"'));")
lease=acquire_fixture(call,sp,a,91001)
other_lease=acquire_fixture(call,op,a,91001)
def adopt(path,proof,command,rev):
    return str(uuid.UUID(ok("XS_ADOPT_ITEM",call(path+"/items","POST",{"commandId":command,"expectedRevision":rev,"quotaId":"SYNTH-ARITH-001"},a,91001,proof))["itemId"]))
def read_inputs(token=a):
    return ok("XS_ADOPT_INPUTS",call(sp+"/inputs",token=token,tenant=91001))
def save(command,revision,changes,proof=lease,token=a,tenant=91001):
    return call(sp+"/inputs","PATCH",{"commandId":command,"expectedRevision":revision,"changes":changes},token,tenant,proof)
def calculate(command,revision):
    return ok("XS_ADOPT_CALCULATE",call(sp+"/calculations","POST",{"commandId":command,"expectedRevision":revision},a,91001,lease))
def trace(run):
    return ok("XS_ADOPT_TRACE",call("/api/v1/calculations/"+run["runId"]+"/trace",token=a,tenant=91001))
def xlsx(path):
    req=urllib.request.Request(BASE+path,headers={"X-Version":"v3","X-Access-Token":a,"X-Tenant-Id":"91001"})
    with urllib.request.urlopen(req,timeout=30) as res:
        mark("XS_ADOPT_XLSX_HEADERS",res.status==200 and res.headers.get_content_type()=="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" and res.headers["Cache-Control"]=="no-store")
        raw=res.read()
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        assert z.testzip() is None
        ns={"s":"http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
        root=ET.fromstring(z.read("xl/worksheets/sheet1.xml"))
        rows=[[c.findtext("s:is/s:t",default="",namespaces=ns) for c in row.findall("s:c",ns)] for row in root.findall(".//s:row",ns)]
        assert not root.findall(".//s:f",ns)
    return raw,rows
try:
    item1=adopt(sp,lease,"xs-item-one","0")
    item2=adopt(sp,lease,"xs-item-two","1")
    foreign_item=adopt(op,other_lease,"xs-other-item","0")
    baseline=read_inputs()
    changes=[{"type":"SET_QUANTITY","itemId":item1,"unit":"m3","value":"250"},{"type":"SET_QUANTITY","itemId":item2,"unit":"m3","value":"100"},
      *[{"type":"SET_PRICE","resourceInstanceId":row["id"],"value":row["basePrice"]} for row in baseline["resources"]],
      {"type":"SET_RATE","feeCode":"FEE-DEMO","state":"ENABLED","value":"0.1"}]
    initial=ok("XS_ADOPT_BASE_SAVE",save("xs-base","2",changes))
    plain=calculate("xs-base-run","3")
    mark("XS_ADOPT_BASELINE_EXACT",initial["inputRevision"]=="3" and plain["total"]=="539.00" and plain["engineVersion"]=="SYNTH-BIGDECIMAL-1" and trace(plain)["adjustments"]==[])
    saved_before=read_inputs()
    mark("XS_ADOPT_NO_DEFAULT_ADOPTION",saved_before["adjustments"]==[] and section_counts()=="3:1:1:0:0")
    factor={"quotaFactor":"1.5","laborFactor":"2","materialFactor":"0.5","machineFactor":"1"}
    enabled={"type":"SET_XS","itemId":item1,"state":"ENABLED",**factor}
    clear={"type":"SET_XS","itemId":item1,"state":"DISABLED",**{k:None for k in factor}}
    sql("INSERT INTO wcp_project_grant(tenant_id,project_id,user_id) VALUES(91001,'"+pid+"','wcp_mvp_view');")
    reject("XS_ADOPT_VIEWER_WRITE",save("xs-view","3",[enabled],token=viewer),403,"FORBIDDEN")
    reject("XS_ADOPT_UNGRANTED_WRITE",save("xs-other","3",[enabled],token=other),403,"FORBIDDEN")
    reject("XS_ADOPT_FOREIGN_WRITE",save("xs-foreign","3",[enabled],token=foreign,tenant=91002),403,"FORBIDDEN")
    reject("XS_ADOPT_PROOF_REQUIRED",save("xs-no-proof","3",[enabled],proof=None),409,"EDIT_LEASE_LOST")
    reject("XS_ADOPT_OLD_REVISION",save("xs-old-rev","2",[enabled]),409,"REVISION_CONFLICT")
    reject("XS_ADOPT_OTHER_SECTION_ITEM",save("xs-wrong-target","3",[{**enabled,"itemId":foreign_item}]),400,"INVALID_INPUT")
    reject("XS_ADOPT_DUPLICATE_TARGET",save("xs-dup","3",[enabled,clear]),400,"INVALID_INPUT")
    reject("XS_ADOPT_DISABLED_FACTORS",save("xs-bad-clear","3",[{**clear,"laborFactor":"1"}]),400,"INVALID_INPUT")
    for value in ("-1","1e2","1.000000001",None,1):
        reject("XS_ADOPT_BAD_FACTOR",save("xs-bad-factor","3",[{**enabled,"laborFactor":value}]),400,"INVALID_INPUT")
    reject("XS_ADOPT_CLIENT_AMOUNT_REJECTED",save("xs-bad-amount","3",[{**enabled,"amount":"0"}]),400,"INVALID_INPUT")
    mark("XS_ADOPT_REJECTED_WRITES_ATOMIC",section_counts()=="3:1:1:0:0" and read_inputs()==saved_before)
    adopted=ok("XS_ADOPT_SAVE",save("xs-adopt","3",[enabled]))
    mark("XS_ADOPT_STALE_WITHOUT_PRICE_RATE_CHANGE",adopted["inputRevision"]=="4" and adopted["calculationState"]=="STALE" and adopted["pricePlanVersionId"]==initial["pricePlanVersionId"] and adopted["ratePlanVersionId"]==initial["ratePlanVersionId"])
    mark("XS_ADOPT_CANONICAL_RECEIPT",ok("XS_ADOPT_REPLAY",save("xs-adopt","3",[{**enabled,"laborFactor":"2.00"}],proof=None))==adopted)
    reject("XS_ADOPT_RECEIPT_CONFLICT",save("xs-adopt","3",[{**enabled,"laborFactor":"3"}]),409,"COMMAND_CONFLICT")
    adopted_inputs=read_inputs()
    mark("XS_ADOPT_SAVED_ONLY_ONE_INSTANCE",adopted_inputs["adjustments"]==[{"itemId":item1,"adoptedRevision":"4","ruleVersion":"SYNTH-XS-REFERENCE-1","factors":factor}] and adopted_inputs["resources"]==saved_before["resources"])
    mark("XS_ADOPT_VIEWER_READ",read_inputs(viewer)==adopted_inputs)
    reject("XS_ADOPT_OLD_REPORT_REJECTED",call("/api/v1/calculations/"+plain["runId"]+"/report",token=a,tenant=91001),422,"CONFIGURATION_UNAVAILABLE")
    adjusted=calculate("xs-adjusted-run","4")
    mark("XS_ADOPT_CALC_EXACT",adjusted["total"]=="772.75" and adjusted["direct"]=="702.5" and adjusted["fee"]=="70.25" and adjusted["engineVersion"]=="SYNTH-BIGDECIMAL-XS-1" and adjusted["ruleVersion"]=="SYNTH-RULE-XS-1")
    frozen=trace(adjusted)
    ax=frozen["adjustments"]
    by_id={row["id"]:row for row in adopted_inputs["resources"]}
    mark("XS_ADOPT_FROZEN_SELECTION",len(ax)==1 and ax[0]["itemId"]==item1 and ax[0]["factors"]==factor and ax[0]["adoptedRevision"]=="4" and ax[0]["ruleVersion"]=="SYNTH-XS-REFERENCE-1")
    actual={by_id[row["instanceId"]]["kind"]:(row["originalConsumption"],row["multiplier"],row["effectiveConsumption"]) for row in ax[0]["resources"]}
    mark("XS_ADOPT_FROZEN_EXACT_LINES",actual=={"LABOR":("0.4","3","1.2"),"MATERIAL":("2","0.75","1.5"),"MACHINE":("0.2","1.5","0.3")})
    mark("XS_ADOPT_UNADJUSTED_INSTANCE",all(row["consumptionPerBasis"]==by_id[row["instanceId"]]["consumptionPerBasis"] for row in frozen["resources"] if row["itemId"]==item2))
    rpt="/api/v1/calculations/"+adjusted["runId"]+"/report"
    mark("XS_ADOPT_REPORT_SAME_TRACE",ok("XS_ADOPT_REPORT",call(rpt,token=a,tenant=91001))==frozen)
    _,rows=xlsx(rpt+".xlsx")
    mark("XS_ADOPT_REPORT_FROZEN_XS",["冻结换算子目ID","采用修订","换算规则","定额系数","人工系数","材料系数","船机系数"] in rows and [item1,"4","SYNTH-XS-REFERENCE-1","1.5","2","0.5","1"] in rows and all([item1,row["instanceId"],row["originalConsumption"],row["multiplier"],row["effectiveConsumption"]] in rows for row in ax[0]["resources"]))
    chosen=[{"sectionId":sid,"runId":adjusted["runId"]}]
    summary=ok("XS_ADOPT_SUMMARY",call(pp+"/summary-preview","POST",{"members":chosen},a,91001))
    mark("XS_ADOPT_SUMMARY_ACCEPTS_VERSION_PAIR",summary["selectedSectionTotal"]=="772.75" and summary["members"][0]["engineVersion"]=="SYNTH-BIGDECIMAL-XS-1")
    batch=ok("XS_ADOPT_FREEZE",call(pp+"/summary-batches","POST",{"commandId":"xs-frozen","members":chosen},a,91001))
    detail=pp+"/summary-batches/"+batch["header"]["batchId"]
    old_xlsx,_=xlsx(detail+"/report.xlsx")
    edited=ok("XS_ADOPT_MODIFY",save("xs-modify","4",[{**enabled,"laborFactor":"1"}]))
    changed=calculate("xs-modified-run","5")
    mark("XS_ADOPT_REPLACEMENT_NOT_CUMULATIVE",edited["inputRevision"]=="5" and changed["total"]=="607.75")
    mark("XS_ADOPT_FROZEN_TRACE_UNCHANGED",trace(adjusted)==frozen)
    mark("XS_ADOPT_PROJECT_HISTORY_UNCHANGED",ok("XS_ADOPT_FROZEN_DETAIL",call(detail,token=a,tenant=91001))==batch and xlsx(detail+"/report.xlsx")[0]==old_xlsx)
    removed=ok("XS_ADOPT_CANCEL",save("xs-remove","5",[clear]))
    restored=calculate("xs-restored-run","6")
    mark("XS_ADOPT_CANCEL_RESTORES_ORIGINAL",removed["inputRevision"]=="6" and restored["total"]=="539.00" and restored["engineVersion"]=="SYNTH-BIGDECIMAL-1" and read_inputs()["adjustments"]==[] and trace(restored)["adjustments"]==[])
    mark("XS_ADOPT_HISTORICAL_COMMAND_REPLAY_NO_REAPPLY",ok("XS_ADOPT_HISTORICAL_REPLAY",save("xs-adopt","3",[enabled],proof=None))==adopted and section_counts()=="6:4:4:0:2")
    mark("XS_ADOPT_FROZEN_RESOURCE_COUNT",sql("SELECT COUNT(*) FROM wcp_calc_xs_resource x JOIN wcp_calc_run r ON r.id=x.run_id WHERE r.section_id='"+sid+"';")=="6")
    mark("XS_ADOPT_PUBLISHED_CURRENT_EXACT",sql("SELECT run_id FROM wcp_section_current_result WHERE section_id='"+sid+"';")==restored["runId"])
    mark("XS_ADOPT_STANDARD_UNCHANGED",sql("SELECT GROUP_CONCAT(consumption ORDER BY line_no SEPARATOR ',') FROM wcp_quota_consumption WHERE profile_version_id='SYNTH-COASTAL-BUDGET-01' AND quota_id='SYNTH-ARITH-001';")=="0.40000000,2.00000000,0.20000000")
finally:
    release_fixture(call,op,a,91001,other_lease)
    release_fixture(call,sp,a,91001,lease)
print("WCP-XS-ADOPTION TOTAL",count,"assertions",flush=True)
