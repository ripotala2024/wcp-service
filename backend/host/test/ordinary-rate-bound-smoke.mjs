// Author-only fixture extends V011 temporarily; restores exact original bytes.
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {report as original} from './rate-reference-fixture.mjs';
import {requestReferenceReport,checkReferenceReport} from './ordinary-reference-report-helper.mjs';
import {captureEvidence,readHttpResponse,readDisposableArchive,publishEvidence,verifyEvidenceFile,checkoutRevision} from '../tools/source-reference-evidence.mjs';
import {mkdtempSync,realpathSync,chmodSync,rmSync,statSync,readFileSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const sha=x=>createHash('sha256').update(x).digest('hex');
const root='/api/v1/standards/REF-COASTAL-BUDGET-01/',bound=root+'ordinary-rate-reference/SYNTHETIC_TEST/';
let stage='LOGIN',count=0;
const mark=s=>{count++;console.log('WCP-ORDINARY-RATE-BOUND',s,'PASS');};
async function req(path,token,tenant='91001',method='GET',body){
  const headers={'Content-Type':'application/json','X-Version':'v3'};
  if(token)headers['X-Access-Token']=token;if(tenant)headers['X-Tenant-Id']=tenant;
  const r=await fetch('http://127.0.0.1:18081'+path,{headers,method,body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(30000)});
  return readHttpResponse(r);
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
const counts=()=>sql("SELECT CONCAT((SELECT COUNT(*) FROM wcp_section),':',(SELECT COUNT(*) FROM wcp_section_item),':',(SELECT COUNT(*) FROM wcp_calc_run),':',(SELECT COUNT(*) FROM wcp_section_current_result));");
const runs=()=>Number(sql('SELECT COUNT(*) FROM wcp_ordinary_reference_run;'));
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
  const [a,view,b,other]=await Promise.all(['wcp_mvp_a','wcp_mvp_view','wcp_mvp_b','wcp_mvp_other'].map(login));
  const initialRuns=runs();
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
  assert.equal(counts(),before);assert.equal(runs(),initialRuns);mark('READ_ONLY_NO_ENGINE_OR_ARCHIVE_WRITE');
  stage='BROWSER';
  await import('./ordinary-rate-bound-browser-smoke.mjs');
  const archiveBaseline=runs();assert.equal(archiveBaseline,initialRuns+1);
  stage='SOURCE_ARCHIVE';
  const archiveRoot=root+'ordinary-reference-runs',createPath=archiveRoot+'/create-source/SYNTHETIC_TEST';
  const command={commandId:randomUUID(),request:body,expectedInputSha256:p.trace.inputSha256,expectedRateProofSha256:p.rateProofSha256};
  const save=(v=command,token=a,tenant='91001')=>req(createPath,token,tenant,'POST',v);
  const get=(id,token=a,tenant='91001',method='GET')=>req(archiveRoot+(id?'/'+id:''),token,tenant,method);
  assert.equal((await save(command,view)).status,403);
  assert.equal((await save({...command,expectedRateProofSha256:'f'.repeat(64)})).status,409);
  assert.equal((await save({...command,expectedInputSha256:'f'.repeat(64)})).status,409);
  assert.equal((await save({...command,request:{...body,selections:decisions.slice(1)}})).status,400);
  assert.equal(runs(),archiveBaseline);
  mark('ARCHIVE_REQUIRES_PREVIEW_PINS_AND_WRITE_PERMISSION');
  const archived=ok(await save()),id=archived.run.id;
  assert.match(id,/^[0-9a-f-]{36}$/);
  assert.equal(archived.rateOrigin,'FIXED_SOURCE_SELECTION_ONLY');
  assert.equal(archived.run.rateOrigin,archived.rateOrigin);
  assert.deepEqual(archived.preview,p.result);assert.deepEqual(archived.trace,p.trace);
  assert.equal(archived.sourceEvidence.sourcePayloadSha256,p.sourcePayloadSha256);
  assert.equal(archived.sourceEvidence.catalogSha256,p.catalogSha256);
  assert.equal(archived.sourceEvidence.rateProofSha256,p.rateProofSha256);
  assert.deepEqual(archived.sourceEvidence.rates,p.rateEvidence);
  assert.equal(sql("SELECT COUNT(*) FROM wcp_ordinary_reference_run WHERE id='"+id+"' AND SHA2(rate_payload_bytes,256)=rate_payload_sha256 AND SHA2(rate_catalog_bytes,256)=rate_catalog_sha256 AND SHA2(rate_proof_bytes,256)=rate_proof_sha256 AND SHA2(receipt_bytes,256)=receipt_sha256;"),'1');
  assert.equal(runs(),archiveBaseline+1);
  assert.deepEqual(ok(await save()),archived);
  const pair={...command,commandId:randomUUID()};
  const concurrent=await Promise.all([save(pair),save(pair)]);assert.deepEqual(ok(concurrent[0]),ok(concurrent[1]));
  assert.equal(runs(),archiveBaseline+2);
  assert.equal((await save({...command,expectedInputSha256:'f'.repeat(64)})).status,409);
  assert.equal((await req(archiveRoot+'/create/SYNTHETIC_TEST',a,'91001','POST',{commandId:command.commandId,scenario:manual})).status,409);
  mark('SOURCE_ARCHIVE_EXACT_BYTES_AND_CROSS_ORIGIN_IDEMPOTENCE');
  stage='SOURCE_REPORT';
  const frozenReport=await requestReferenceReport(id,a);
  checkReferenceReport(frozenReport,archived);
  assert.deepEqual((await requestReferenceReport(id,a)).raw,frozenReport.raw);
  assert.equal((await requestReferenceReport(id,other)).status,403);
  assert.equal((await requestReferenceReport(id,view)).status,403);
  assert.equal((await requestReferenceReport(id,b,'91002')).status,403);
  mark('SOURCE_REFERENCE_REPORT_ALL_ROWS_AND_SCOPE');
  stage='SOURCE_HISTORY';
  assert.deepEqual(ok(await get(id)),archived);
  assert.deepEqual(ok(await get(id+'/replay',a,'91001','POST')),{...archived,replayed:true});
  assert.equal((await get(id,other)).status,403);assert.equal((await get(id,view)).status,403);
  assert.equal((await get(id,b,'91002')).status,403);
  const summaries=ok(await get('')).runs;
  assert.ok(summaries.some(x=>x.id===id&&x.rateOrigin==='FIXED_SOURCE_SELECTION_ONLY'));
  assert.ok(summaries.some(x=>x.rateOrigin==='EXPLICIT_SCENARIO_PERCENTAGE_ONLY'));
  // The new archived result is tied to its original raw V011 bytes even if
  // both live sources change later.
  setReport(JSON.stringify(next));
  sql("UPDATE wcp_reference_snapshot SET payload=JSON_SET(payload,'$.resources[0].basePrice','2.1') WHERE tenant_id=91001 AND quota_code='TEST-REF-001';");
  try{
    assert.equal((await save({...command,commandId:randomUUID()})).status,409);
    assert.deepEqual(ok(await save()),archived);
    assert.deepEqual(ok(await get(id)),archived);
    assert.deepEqual(ok(await get(id+'/replay',a,'91001','POST')),{...archived,replayed:true});
    assert.deepEqual((await requestReferenceReport(id,a)).raw,frozenReport.raw);
  }finally{
    setReport(fixtureText);
    sql("UPDATE wcp_reference_snapshot SET payload=JSON_SET(payload,'$.resources[0].basePrice','2') WHERE tenant_id=91001 AND quota_code='TEST-REF-001';");
  }
  mark('SOURCE_HISTORY_REBINDS_FROZEN_V011_NOT_LIVE_SOURCES');
  stage='SOURCE_ARCHIVE_CORRUPTION';
  for(const col of ['rate_payload_bytes','rate_catalog_bytes','rate_proof_bytes']){
    const hex=sql("SELECT HEX("+col+") FROM wcp_ordinary_reference_run WHERE id='"+id+"';");
    assert.match(hex,/^[0-9A-F]+$/);
    sql("UPDATE wcp_ordinary_reference_run SET "+col+"=X'00' WHERE id='"+id+"';");
    try{assert.equal((await get(id)).status,422);assert.equal((await requestReferenceReport(id,a)).status,422);assert.equal((await save()).status,422);}
    finally{sql("UPDATE wcp_ordinary_reference_run SET "+col+"=UNHEX('"+hex+"') WHERE id='"+id+"';");}
  }
  assert.deepEqual(ok(await get(id)),archived);
  assert.equal(counts(),before);assert.equal(runs(),archiveBaseline+2);
  mark('SOURCE_ARCHIVE_CORRUPTION_AND_NO_OFFICIAL_WRITES');
  stage='SOURCE_FULL_SIZE_CATALOG';
  // Construct 1428 authored cells, equal only in row count to the fixed real
  // coastal source. Extra rows deliberately cannot match the original key.
  const large=structuredClone(fixture);
  while(large.cells.length<1428){
    const n=large.cells.length;
    large.cells.push({sourceId:'padding-'+n,key:{standardId:large.standardId,feeCode:'Aqwm',...key('Aqwm'),
      feeRateName:'synthetic-padding-'+n},percentage:'0.00'});
  }
  const largeText=JSON.stringify(large),largeScenario={...scenario,expectedRatePayloadSha256:sha(largeText)};
  setReport(largeText);
  const lc=ok(await candidates(largeScenario));
  const largeDecisions=lc.fees.filter(f=>f.state==='APPLIED').map(f=>({feeCode:f.feeCode,sourceId:'ord-'+f.feeCode,
    choice:f.feeCode==='Aqwm'?'REVIEWED_CANDIDATE':'UNIQUE_EXACT',reviewRef:'fixture:large',
    candidateSha256:f.candidates.candidateSha256}));
  const largeBody={scenario:largeScenario,expectedPlanSha256:lc.planSha256,expectedCatalogSha256:lc.catalogSha256,selections:largeDecisions};
  const lp=ok(await preview(largeBody));
  assert.equal(lp.result.fee.total,p.result.fee.total);
  assert.notEqual(lp.catalogSha256,p.catalogSha256);
  const lcCommand={commandId:randomUUID(),request:largeBody,expectedInputSha256:lp.trace.inputSha256,expectedRateProofSha256:lp.rateProofSha256};
  const created=await save(lcCommand),full=ok(created),fullId=full.run.id;
  assert.match(fullId,/^[0-9a-f-]{36}$/);
  assert.equal(sql("SELECT COUNT(*) FROM wcp_ordinary_reference_run WHERE id='"+fullId+
    "' AND JSON_LENGTH(CONVERT(rate_payload_bytes USING utf8mb4),'$.cells')=1428 AND OCTET_LENGTH(rate_payload_bytes)>100000 AND SHA2(rate_payload_bytes,256)=rate_payload_sha256 AND SHA2(rate_catalog_bytes,256)=rate_catalog_sha256;"),'1');
  assert.equal((await preview(body)).status,409);
  assert.deepEqual(ok(await get(id)),archived);
  // Make the current V011 row unreadable, then verify no hidden live read or
  // automatic fallback is required to reopen either retained record.
  sql("UPDATE wcp_rate_reference_snapshot SET payload_sha256='"+'f'.repeat(64)+"'"+where+";");
  try{
    assert.equal((await candidates(largeScenario)).status,422);
    const reopened=await get(fullId),replayed=await get(fullId+'/replay',a,'91001','POST');
    assert.deepEqual(ok(reopened),full);assert.deepEqual(ok(replayed),{...full,replayed:true});
    assert.deepEqual(ok(await save(lcCommand)),full);
    const fullReport=await requestReferenceReport(fullId,a);
    checkReferenceReport(fullReport,full);
    assert.deepEqual((await requestReferenceReport(id,a)).raw,frozenReport.raw);
    const dir=realpathSync(mkdtempSync(join(tmpdir(),'wcp-source-evidence-')));chmodSync(dir,0o700);
    try{
      const candidateSha=checkoutRevision(),bundle=captureEvidence({kind:'SYNTHETIC_TEST',candidateSha,authorizedScenario:null,
        created,reopened,replayed,artifacts:readDisposableArchive(fullId),referenceReport:fullReport});
      assert.equal(bundle.schemaVersion,'WCP-SOURCE-REFERENCE-EVIDENCE-2');
      const legacy=captureEvidence({kind:'SYNTHETIC_TEST',candidateSha,authorizedScenario:null,created,reopened,replayed,artifacts:bundle.artifacts});
      assert.equal(legacy.schemaVersion,'WCP-SOURCE-REFERENCE-EVIDENCE-1');
      assert.equal(legacy.referenceReport,undefined);
      const retained=publishEvidence(dir,bundle,candidateSha),path=join(dir,retained.sha256+'.json');
      assert.equal(retained.disposition,'STORED');
      assert.equal(statSync(path).mode&0o777,0o400);
      const inode=statSync(path).ino,bytes=readFileSync(path);
      assert.equal(sha(bytes),retained.sha256);
      assert.equal(publishEvidence(dir,bundle,candidateSha).disposition,'ALREADY_PRESENT');
      assert.equal(statSync(path).ino,inode);
      assert.equal(verifyEvidenceFile(path,retained.sha256,candidateSha).status,'REFERENCE_EVIDENCE_VALID_ONLY');
      const offline=JSON.parse(execFileSync('node',['backend/host/tools/source-reference-evidence.mjs','verify',path,retained.sha256,candidateSha],
        {encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:30000,env:{PATH:process.env.PATH}}));
      assert.equal(offline.status,'REFERENCE_EVIDENCE_VALID_ONLY');assert.equal(offline.evidenceKind,'SYNTHETIC_TEST');
      assert.equal(offline.referenceReportCaptured,true);assert.ok(offline.referenceReportRows>0);
      const wrongReport=structuredClone(bundle);wrongReport.referenceReport.receiptSha256='f'.repeat(64);
      assert.throws(()=>publishEvidence(dir,wrongReport,candidateSha),/EVIDENCE_REFERENCE_REPORT_IDENTITY/);
      assert.throws(()=>verifyEvidenceFile(path,'f'.repeat(64),candidateSha),/EVIDENCE_PACKAGE_DIGEST/);
      assert.throws(()=>verifyEvidenceFile(path,retained.sha256,'f'.repeat(40)),/EVIDENCE_FORMAT/);
      assert.throws(()=>captureEvidence({kind:'SYNTHETIC_TEST',candidateSha,authorizedScenario:null,created,reopened:created,replayed,
        artifacts:bundle.artifacts}),/EVIDENCE_RESPONSE_REUSE/);
      const wrong=structuredClone(bundle);wrong.artifacts.rateProof.sha256='f'.repeat(64);
      assert.throws(()=>publishEvidence(dir,wrong,candidateSha),/EVIDENCE_ARTIFACT_DIGEST/);
      chmodSync(path,0o600);writeFileSync(path,Buffer.from('tampered'));chmodSync(path,0o400);
      assert.throws(()=>publishEvidence(dir,bundle,candidateSha),/EVIDENCE_EXISTING_CONFLICT/);
      assert.equal(readFileSync(path,'utf8'),'tampered');
    }finally{rmSync(dir,{recursive:true,force:true});}
    mark('PRIVATE_EVIDENCE_NATIVE_ARCHIVE_AND_DISTINCT_HTTP_READBACK');
  }finally{setReport(fixtureText);}
  assert.equal(runs(),archiveBaseline+3);assert.equal(counts(),before);
  mark('SOURCE_1428_AUTHORED_CELLS_FULL_ARCHIVE_AND_UNAVAILABLE_LIVE_REPLAY');
  console.log('WCP-ORDINARY-RATE-BOUND TOTAL',count,'assertions');
}catch(e){
  const line=String(e.stack??'').match(/ordinary-rate-bound-smoke\.mjs:(\d+):(\d+)/);
  console.error('WCP-ORDINARY-RATE-BOUND BLOCKED stage='+stage+' line='+(line?.[1]??'unknown')+' '+(e.name??'Error'));process.exitCode=1;
}finally{if(changed)setReport(originalText);}
