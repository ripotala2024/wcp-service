// Author-only fixture extends V011 temporarily; restores exact original bytes.
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {report as original} from './rate-reference-fixture.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex');
const root='/api/v1/standards/REF-COASTAL-BUDGET-01/',bound=root+'ordinary-rate-reference/SYNTHETIC_TEST/';
let stage='LOGIN',count=0;
const mark=s=>{count++;console.log('WCP-ORDINARY-RATE-BOUND',s,'PASS');};
async function req(path,token,tenant='91001',method='GET',body){
  const headers={'Content-Type':'application/json','X-Version':'v3'};
  if(token)headers['X-Access-Token']=token;if(tenant)headers['X-Tenant-Id']=tenant;
  const r=await fetch('http://127.0.0.1:18081'+path,{headers,method,body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(30000)});
  let json={};try{json=await r.json();}catch{}return {status:r.status,json,cache:r.headers.get('cache-control')};
}
async function login(user){
  const key=randomUUID().replaceAll('-','');const c=await req('/jeecg-boot/sys/randomImage/'+key,null,null);
  assert.equal(c.status,200);assert.equal(c.json.success,true);
  const prefix=createHash('md5').update(key+process.env.WCP_SIGNATURE_SECRET).digest('hex');
  const keys=execFileSync('docker',['exec','wcp-mvp-redis','redis-cli','--scan','--pattern',prefix+'*'],{encoding:'utf8',timeout:10000}).trim().split('\n');
  assert.equal(keys.length,1);const captcha=keys[0].slice(prefix.length);assert.match(captcha,/^[a-z0-9]{4}$/);
  const l=await req('/jeecg-boot/sys/login',null,null,'POST',{username:user,password:process.env.WCP_PROBE_PASSWORD,captcha,checkKey:key});
  assert.equal(l.status,200);assert.equal(l.json.success,true);return l.json.result.token;
}
function sql(s){return execFileSync('docker',['exec','-i','-e','MYSQL_PWD','wcp-mvp-mysql','mysql','-uroot','--batch','--skip-column-names','--default-character-set=utf8mb4','jeecg-boot'],
  {input:s,encoding:'utf8',stdio:['pipe','pipe','pipe'],timeout:10000}).trim();}
const counts=()=>sql("SELECT CONCAT((SELECT COUNT(*) FROM wcp_section),':',(SELECT COUNT(*) FROM wcp_section_item),':',(SELECT COUNT(*) FROM wcp_calc_run),':',(SELECT COUNT(*) FROM wcp_section_current_result),':',(SELECT COUNT(*) FROM wcp_ordinary_reference_run));");
const codes=['Aqwm','Lssg','Dyjye','Cldy','Sgfz','Sgjtc','Whgctc','Qygl','Lr','ShbxZfgjj','Sj'];
const applied={Aqwm:'10',Qygl:'10',Lr:'10',ShbxZfgjj:'2',Sj:'9'};
const key=fee=>({rateProjectId:'ORD-'+fee,feeType:'TEST-CAT',feeRateName:'计',distanceBand:'band-A',regionCode:'north',otherCondition:''});
const fixture=structuredClone(original);
for(const [fee,percentage] of Object.entries({...applied,Whgctc:'0'})){
  fixture.projects.push({id:'ORD-'+fee,feeCode:fee,leaf:true});
  fixture.cells.push({sourceId:'ord-'+fee,key:{standardId:fixture.standardId,feeCode:fee,...key(fee)},percentage});
}
fixture.cells.push({sourceId:'ord-Aqwm-wild',key:{standardId:fixture.standardId,feeCode:'Aqwm',...key('Aqwm'),distanceBand:''},percentage:'8'});
const originalText=JSON.stringify(original),fixtureText=JSON.stringify(fixture);
const where=" WHERE tenant_id=91001 AND configuration_id='REF-COASTAL-BUDGET-01' AND evidence_kind='SYNTHETIC_TEST'";
function setReport(text){sql("UPDATE wcp_rate_reference_snapshot SET payload=CONVERT(UNHEX('"+Buffer.from(text,'utf8').toString('hex')+"') USING utf8mb4),payload_sha256='"+sha(text)+"'"+where+";");}
const flags=v=>{assert.equal(v.adoptionAllowed,false);assert.equal(v.calculationAllowed,false);assert.equal(v.issueAllowed,false);};
const ok=x=>{assert.equal(x.status,200);assert.equal(x.cache,'no-store');assert.ok(x.json.requestId);flags(x.json.data);return x.json.data;};
let changed=false;
try{
  const [a,view,b]=await Promise.all(['wcp_mvp_a','wcp_mvp_view','wcp_mvp_b'].map(login));
  const before=counts();
  assert.equal(sql("SELECT payload_sha256 FROM wcp_rate_reference_snapshot"+where+";"),sha(originalText));
  changed=true;setReport(fixtureText);
  const src=ok(await req(root+'ordinary-reference/SYNTHETIC_TEST',a));
  const scenario={expectedPayloadSha256:src.quota.payloadSha256,expectedViewSha256:src.viewSha256,expectedRatePayloadSha256:sha(fixtureText),
    quantity:'250',marketPrices:src.quota.resources.map((v,i)=>({sourceId:v.consumptionSource.sourceId,price:['4','6'][i]})),
    amountScale:2,rateCoefficient:'1',otherRegulatoryAmount:'0.005',specialTaxAmount:'0',equipmentAmount:'0',
    rates:codes.map(feeCode=>Object.hasOwn(applied,feeCode)?{feeCode,state:'APPLIED',key:key(feeCode)}:{feeCode,state:'NOT_COUNTED'})};
  const candidates=async(s=scenario,token=a,tenant='91001')=>req(bound+'candidates',token,tenant,'POST',s);
  const preview=async(body,token=a,tenant='91001')=>req(bound+'preview',token,tenant,'POST',body);
  stage='CANDIDATES';
  const c=ok(await candidates());
  assert.equal(c.mode,'ORDINARY_RATE_BOUND_REFERENCE_ONLY');
  assert.equal(c.sourcePayloadSha256,sha(fixtureText));
  assert.equal(c.catalogIdentity.repository,'synthetic-test');
  assert.equal(c.direct.fee,null);assert.equal(c.direct.direct.effectiveBaseExact,'12.5');
  assert.equal(c.fees.length,11);
  const aq=c.fees.find(f=>f.feeCode==='Aqwm'),off=c.fees.find(f=>f.feeCode==='Whgctc');
  assert.equal(aq.candidates.status,'EXACT_WITH_WILDCARD_POLICY_REQUIRED');
  assert.equal(aq.candidates.exact[0].percentage,'10');
  assert.equal(off.candidates,null);
  mark('ACTUAL_V011_AND_QUOTA_CANDIDATE_PLAN');
  const decisions=c.fees.filter(f=>f.state==='APPLIED').map(f=>({feeCode:f.feeCode,sourceId:'ord-'+f.feeCode,
    choice:f.feeCode==='Aqwm'?'REVIEWED_CANDIDATE':'UNIQUE_EXACT',reviewRef:'fixture:explicit',candidateSha256:f.candidates.candidateSha256}));
  const body={scenario,expectedPlanSha256:c.planSha256,expectedCatalogSha256:c.catalogSha256,selections:decisions};
  stage='PREVIEW';
  const p=ok(await preview(body));assert.equal(p.result.fee.total,'32.05');assert.equal(p.trace.fees.length,16);flags(p.trace);
  assert.equal(p.rateEvidence.length,5);
  const rate=p.rateEvidence.find(x=>x.requested.feeCode==='Aqwm');
  assert.equal(rate.selected.sourceId,'ord-Aqwm');assert.equal(rate.selected.ratio,'0.1');
  assert.ok(p.trace.fees.find(f=>f.feeCode==='Aqwm').dependencies.some(d=>d.role==='RATE_RATIO'&&d.evidenceSha256===rate.evidenceSha256));
  assert.match(p.rateProofSha256,/^[0-9a-f]{64}$/);
  const manual={...scenario,rates:codes.map(feeCode=>({feeCode,state:Object.hasOwn(applied,feeCode)?'APPLIED':'NOT_COUNTED',percentage:applied[feeCode]??null}))};
  delete manual.expectedRatePayloadSha256;
  const manualResult=ok(await req(root+'ordinary-reference/SYNTHETIC_TEST/fee-preview',a,'91001','POST',manual));
  assert.deepEqual(p.result,manualResult);
  mark('REAL_HOST_SOURCE_SELECTION_DUAL_KERNEL_TRACE');
  stage='DENIALS';
  assert.equal((await preview({...body,selections:decisions.map(d=>d.feeCode==='Aqwm'?{...d,choice:'UNIQUE_EXACT'}:d)})).status,400);
  assert.equal((await preview({...body,selections:decisions.map(d=>d.feeCode==='Aqwm'?{...d,sourceId:'ord-Sj'}:d)})).status,400);
  assert.equal((await preview({...body,selections:decisions.slice(1)})).status,400);
  assert.equal((await preview({...body,expectedPlanSha256:'f'.repeat(64)})).status,409);
  assert.equal((await preview({...body,selections:decisions.map((d,i)=>i?d:{...d,candidateSha256:'f'.repeat(64)})})).status,409);
  assert.equal((await candidates({...scenario,rates:scenario.rates.map((d,i)=>i?d:{...d,percentage:'1'})})).status,400);
  assert.equal((await candidates({...scenario,expectedRatePayloadSha256:'f'.repeat(64)})).status,409);
  const vc=ok(await candidates(scenario,view));
  assert.equal(vc.planSha256,c.planSha256);
  assert.notEqual(vc.fees.find(f=>f.feeCode==='Aqwm').candidates.candidateSha256,aq.candidates.candidateSha256);
  assert.equal((await preview(body,view)).status,409); // candidate pins bind caller
  assert.equal((await candidates(scenario,b,'91002')).status,422);
  assert.ok([401,403].includes((await candidates(scenario,a,'91002')).status));
  mark('STALE_SCOPE_AMBIGUITY_AND_RAW_RATE_OVERRIDE_DENIED');
  stage='ZERO';
  const zeroScenario={...scenario,rates:scenario.rates.map(d=>d.feeCode==='Whgctc'?{feeCode:d.feeCode,state:'APPLIED',key:key(d.feeCode)}:d)};
  const z=ok(await candidates(zeroScenario)),zd=z.fees.filter(f=>f.state==='APPLIED').map(f=>({feeCode:f.feeCode,sourceId:'ord-'+f.feeCode,
    choice:f.feeCode==='Aqwm'?'REVIEWED_CANDIDATE':'UNIQUE_EXACT',reviewRef:'fixture:explicit',candidateSha256:f.candidates.candidateSha256}));
  const zp=ok(await preview({scenario:zeroScenario,expectedPlanSha256:z.planSha256,expectedCatalogSha256:z.catalogSha256,selections:zd}));
  assert.equal(zp.result.fee.total,'32.05');assert.notEqual(z.planSha256,c.planSha256);
  assert.equal(zp.rateEvidence.find(x=>x.requested.feeCode==='Whgctc').selected.percentage,'0');
  assert.equal(zp.result.fee.steps.find(x=>x.feeCode==='Whgctc').rateState,'APPLIED');
  assert.equal(p.result.fee.steps.find(x=>x.feeCode==='Whgctc').rateState,'NOT_COUNTED');
  mark('EXPLICIT_SOURCE_ZERO_AND_NOT_COUNTED_DISTINCT');
  stage='VERSION_CHANGE';
  const next=structuredClone(fixture);next.cells.find(x=>x.sourceId==='ord-Aqwm').percentage='11';setReport(JSON.stringify(next));
  assert.equal((await preview(body)).status,409);
  setReport(fixtureText);
  const repeated=ok(await preview(body));
  assert.deepEqual(repeated,p);
  mark('CHANGED_RATE_SOURCE_REJECTS_OLD_CANDIDATES');
  stage='BROWSER';
  await import('./ordinary-rate-bound-browser-smoke.mjs');
  assert.equal(counts(),before);mark('READ_ONLY_NO_ENGINE_OR_ARCHIVE_WRITE');
  console.log('WCP-ORDINARY-RATE-BOUND TOTAL',count,'assertions');
}catch(e){
  const line=String(e.stack??'').match(/ordinary-rate-bound-smoke\.mjs:(\d+):(\d+)/);
  console.error('WCP-ORDINARY-RATE-BOUND BLOCKED stage='+stage+' line='+(line?.[1]??'unknown')+' '+(e.name??'Error'));process.exitCode=1;
}finally{if(changed)setReport(originalText);}
