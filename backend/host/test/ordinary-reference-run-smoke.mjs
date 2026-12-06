// Actual disposable MySQL + JEECG + QLExpress reference-only archive.
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {requestReferenceReport,checkReferenceReport} from './ordinary-reference-report-helper.mjs';
let stage='LOGIN',count=0;
const mark=s=>{count++;console.log('WCP-ORDINARY-REFERENCE-RUN',s,'PASS');};
const base='http://127.0.0.1:18081',root='/api/v1/standards/REF-COASTAL-BUDGET-01/ordinary-reference-runs';
const source='/api/v1/standards/REF-COASTAL-BUDGET-01/ordinary-reference/SYNTHETIC_TEST';
async function req(path,token,tenant,method='GET',body,raw=false){
  const headers={'Content-Type':'application/json','X-Version':'v3'};
  if(token)headers['X-Access-Token']=token;if(tenant)headers['X-Tenant-Id']=tenant;
  const r=await fetch(base+path,{headers,method,body:body===undefined?undefined:raw?body:JSON.stringify(body),signal:AbortSignal.timeout(30000)});
  let json={};try{json=await r.json();}catch{}return {status:r.status,json,cache:r.headers.get('cache-control')};
}
async function login(user){
  const key=randomUUID().replaceAll('-','');
  const c=await req('/jeecg-boot/sys/randomImage/'+key);assert.equal(c.status,200);assert.equal(c.json.success,true);
  const prefix=createHash('md5').update(key+process.env.WCP_SIGNATURE_SECRET).digest('hex');
  const keys=execFileSync('docker',['exec','wcp-mvp-redis','redis-cli','--scan','--pattern',prefix+'*'],{encoding:'utf8',timeout:10000}).trim().split('\n');
  assert.equal(keys.length,1);const captcha=keys[0].slice(prefix.length);assert.match(captcha,/^[a-z0-9]{4}$/);
  const l=await req('/jeecg-boot/sys/login',null,null,'POST',{username:user,password:process.env.WCP_PROBE_PASSWORD,captcha,checkKey:key});
  assert.equal(l.status,200);assert.equal(l.json.success,true);assert.ok(l.json.result.token);return l.json.result.token;
}
function sql(s){return execFileSync('docker',['exec','-i','-e','MYSQL_PWD','wcp-mvp-mysql','mysql','-uroot','--batch','--skip-column-names','--default-character-set=utf8mb4','jeecg-boot'],
  {input:s,encoding:'utf8',stdio:['pipe','pipe','pipe'],timeout:10000}).trim();}
const counts=()=>sql("SELECT CONCAT((SELECT COUNT(*) FROM wcp_section),':',(SELECT COUNT(*) FROM wcp_section_item),':',(SELECT COUNT(*) FROM wcp_input_save_receipt),':',(SELECT COUNT(*) FROM wcp_calc_run),':',(SELECT COUNT(*) FROM wcp_section_current_result),':',(SELECT COUNT(*) FROM wcp_rate_reference_snapshot));");
const runs=()=>Number(sql("SELECT COUNT(*) FROM wcp_ordinary_reference_run;"));
const flags=x=>{assert.equal(x.adoptionAllowed,false);assert.equal(x.calculationAllowed,false);assert.equal(x.issueAllowed,false);};
const codes=['Aqwm','Lssg','Dyjye','Cldy','Sgfz','Sgjtc','Whgctc','Qygl','Lr','ShbxZfgjj','Sj'];
const applied={Aqwm:'10',Qygl:'10',Lr:'10',ShbxZfgjj:'2',Sj:'9'};
try{
  const [a,other,view,b]=await Promise.all(['wcp_mvp_a','wcp_mvp_other','wcp_mvp_view','wcp_mvp_b'].map(login));
  const tenant='91001',before=counts(),initial=runs();
  const response=await req(source,a,tenant);assert.equal(response.status,200);const src=response.json.data;
  const scenario={expectedPayloadSha256:src.quota.payloadSha256,expectedViewSha256:src.viewSha256,quantity:'250',
    marketPrices:src.quota.resources.map((v,i)=>({sourceId:v.consumptionSource.sourceId,price:['4','6'][i]})),
    amountScale:2,rateCoefficient:'1',rates:codes.map(feeCode=>({feeCode,state:Object.hasOwn(applied,feeCode)?'APPLIED':'NOT_COUNTED',percentage:applied[feeCode]??null})),
    otherRegulatoryAmount:'0.005',specialTaxAmount:'0',equipmentAmount:'0'};
  const path=root+'/create/SYNTHETIC_TEST',commandId=randomUUID(),body={commandId,scenario};
  async function create(x=body,token=a){return req(path,token,tenant,'POST',x);}
  async function get(p,token=a,t=tenant,method='GET'){return req(root+p,token,t,method);}
  const ok=x=>{assert.equal(x.status,200,'unexpected HTTP status: '+x.status+' '+x.json.error?.code);assert.equal(x.cache,'no-store');assert.ok(x.json.requestId);flags(x.json.data);return x.json.data;};
  stage='INVALID';
  assert.equal((await create(body,view)).status,403);
  assert.equal((await create({...body,tenantId:91002})).status,400);
  assert.equal((await create({...body,scenario:{...scenario,specialTaxAmount:'1'}})).status,400);
  assert.equal((await create({...body,scenario:{...scenario,expectedViewSha256:'f'.repeat(64)}})).status,409);
  assert.equal((await req(path,a,tenant,'POST','{"commandId":"a","commandId":"b","scenario":{}}',true)).status,400);
  assert.equal(runs(),initial);mark('INVALID_NO_WRITE_AND_VIEWER_DENIED');
  stage='CREATE';
  const archived=ok(await create());const id=archived.run.id;
  assert.match(id,/^[0-9a-f-]{36}$/);
  assert.equal(archived.mode,'ORDINARY_REFERENCE_ARCHIVE_ONLY');
  assert.equal(archived.rateOrigin,'EXPLICIT_SCENARIO_PERCENTAGE_ONLY');
  assert.equal(archived.preview.fee.total,'32.05');
  assert.equal(archived.trace.fees.length,16);flags(archived.trace);
  assert.equal(archived.trace.fees.find(f=>f.feeCode==='REFERENCE_BUILD_FEE').amount,'32.05');
  assert.equal(archived.trace.fees.find(f=>f.feeCode==='Qygl').amount,'1.38');
  assert.match(archived.run.executorRevision,/^[0-9a-f]{40}$/);
  assert.equal(runs(),initial+1);
  assert.equal(sql("SELECT COUNT(*) FROM wcp_ordinary_reference_run WHERE id='"+id+"' AND SHA2(scenario_bytes,256)=scenario_sha256 AND SHA2(plan_bytes,256)=plan_artifact_sha256 AND SHA2(input_bytes,256)=input_artifact_sha256 AND SHA2(receipt_bytes,256)=receipt_sha256;"),'1');
  mark('NATIVE_HOST_DUAL_KERNEL_DB_EXACT_BYTES');
  stage='REFERENCE_REPORT';
  const oldReport=await requestReferenceReport(id,a,tenant);
  checkReferenceReport(oldReport,archived);
  assert.deepEqual((await requestReferenceReport(id,a,tenant)).raw,oldReport.raw);
  assert.equal((await requestReferenceReport(id,other,tenant)).status,403);
  assert.equal((await requestReferenceReport(id,view,tenant)).status,403);
  assert.equal((await requestReferenceReport(id,b,'91002')).status,403);
  assert.ok([401,403].includes((await requestReferenceReport(id,null,tenant)).status));
  assert.equal((await requestReferenceReport(id,a,tenant,'?tenantId=91002')).status,400);
  assert.equal((await requestReferenceReport(id,a,tenant,'','POST')).status,403);
  assert.equal((await requestReferenceReport(id,a,tenant,'/extra')).status,403);
  mark('MANUAL_REFERENCE_REPORT_ALL_ROWS_AND_SCOPE');
  stage='RETRY';
  assert.deepEqual(ok(await create()),archived);
  assert.equal((await create({...body,scenario:{...scenario,quantity:'251'}})).status,409);
  assert.equal(runs(),initial+1);
  const parallel={commandId:randomUUID(),scenario};
  const pair=await Promise.all([create(parallel),create(parallel)]);
  const p=pair.map(ok);assert.deepEqual(p[0],p[1]);assert.equal(runs(),initial+2);
  mark('SCOPED_IDEMPOTENCE_AND_CONCURRENT_WINNER');
  stage='AUTH';
  assert.equal((await get('/'+id,other)).status,403);
  assert.equal((await get('/'+id,view)).status,403);
  assert.equal((await get('/'+id,b,'91002')).status,403);
  assert.ok([401,403].includes((await get('/'+id,a,'91002')).status));
  assert.ok([401,403].includes((await get('/'+id,null,tenant)).status));
  assert.equal((await get('/'+id+'?tenantId=91002')).status,400);
  assert.equal(ok(await get('',other)).runs.length,0);
  assert.equal(ok(await get('',view)).runs.length,0);
  assert.equal(ok(await get('',b,'91002')).runs.length,0);
  assert.ok(ok(await get('')).runs.some(x=>x.id===id));
  mark('OWNER_TENANT_AND_HISTORY_ISOLATION');
  stage='REOPEN';
  assert.deepEqual(ok(await get('/'+id)),archived);
  assert.deepEqual(ok(await get('/'+id+'/replay',a,tenant,'POST')),{...archived,replayed:true});
  const newer=ok(await create({commandId:randomUUID(),scenario:{...scenario,marketPrices:scenario.marketPrices.map((p,i)=>i===0?{...p,price:'5'}:p)}}));
  assert.equal(newer.preview.fee.total,'34.77');
  assert.notEqual(newer.run.scenarioSha256,archived.run.scenarioSha256);
  assert.equal(newer.run.planSha256,archived.run.planSha256);
  assert.deepEqual(ok(await get('/'+id)),archived);
  const newReport=await requestReferenceReport(newer.run.id,a,tenant);
  checkReferenceReport(newReport,newer);assert.notDeepEqual(newReport.raw,oldReport.raw);
  assert.deepEqual((await requestReferenceReport(id,a,tenant)).raw,oldReport.raw);
  mark('NEW_SCENARIO_PRESERVES_HISTORY');
  stage='SOURCE_CHANGED';
  sql("UPDATE wcp_reference_snapshot SET payload=JSON_SET(payload,'$.resources[0].basePrice','2.1') WHERE tenant_id=91001 AND quota_code='TEST-REF-001';");
  try{
    assert.equal((await create({commandId:randomUUID(),scenario})).status,409);
    assert.deepEqual(ok(await create()),archived);
    assert.deepEqual(ok(await get('/'+id+'/replay',a,tenant,'POST')),{...archived,replayed:true});
    assert.deepEqual((await requestReferenceReport(id,a,tenant)).raw,oldReport.raw);
  }finally{sql("UPDATE wcp_reference_snapshot SET payload=JSON_SET(payload,'$.resources[0].basePrice','2') WHERE tenant_id=91001 AND quota_code='TEST-REF-001';");}
  mark('HISTORICAL_REPLAY_DOES_NOT_READ_LIVE_QUOTA');
  stage='TAMPER';
  const receipt=sql("SELECT HEX(receipt_bytes) FROM wcp_ordinary_reference_run WHERE id='"+id+"';");
  assert.match(receipt,/^[0-9A-F]+$/);
  sql("UPDATE wcp_ordinary_reference_run SET receipt_bytes=X'00' WHERE id='"+id+"';");
  try{
    assert.equal((await get('/'+id)).status,422);
    assert.equal((await requestReferenceReport(id,a,tenant)).status,422);
    assert.equal((await create()).status,422);
  }finally{sql("UPDATE wcp_ordinary_reference_run SET receipt_bytes=UNHEX('"+receipt+"') WHERE id='"+id+"';");}
  assert.deepEqual(ok(await get('/'+id)),archived);mark('ARCHIVE_CORRUPTION_BLOCKED');
  assert.equal(counts(),before);assert.equal(runs(),initial+3);mark('NO_PROJECT_ADOPTION_OR_CURRENT_RESULT_WRITES');
  console.log('WCP-ORDINARY-REFERENCE-RUN TOTAL',count,'assertions');
}catch(e){
  const line=String(e.stack??'').match(/ordinary-reference-run-smoke\.mjs:(\d+):(\d+)/);
  console.error('WCP-ORDINARY-REFERENCE-RUN BLOCKED stage='+stage+' line='+(line?.[1]??'unknown')+' '+(e.name??'Error'));process.exitCode=1;
}
