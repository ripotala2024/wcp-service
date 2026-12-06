// Explicitly authorized fixed source scenario; never runs in ordinary CI.
// Requires the disposable host's prior actual V007 and V011 import probes.
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {importPinned} from '../tools/reference-import.mjs';
import {importPinnedRateReference} from '../tools/coastal-rate-reference-store.mjs';
import {readScenario,validateScenario} from '../tools/authorized-source-rate-scenario.mjs';
import {captureEvidence,readHttpResponse,readDisposableArchive,publishEvidence,checkoutRevision} from '../tools/source-reference-evidence.mjs';
import {requestReferenceReport,checkReferenceReport} from './ordinary-reference-report-helper.mjs';

const root='/api/v1/standards/REF-COASTAL-BUDGET-01/',tenant='91001',base='http://127.0.0.1:18081';
let stage='ARGUMENTS',count=0;
const mark=s=>{count++;console.log('WCP-AUTHORIZED-SOURCE-RATE-RUN',s,'PASS');};
async function req(path,token,tenantId=tenant,method='GET',body){
  const headers={'Content-Type':'application/json','X-Version':'v3'};
  if(token)headers['X-Access-Token']=token;if(tenantId)headers['X-Tenant-Id']=tenantId;
  const r=await fetch(base+path,{headers,method,body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(30000)});
  return readHttpResponse(r);
}
async function login(user){
  const key=randomUUID().replaceAll('-','');const c=await req('/jeecg-boot/sys/randomImage/'+key,null,null);
  assert.equal(c.status,200);assert.equal(c.json.success,true);
  const prefix=createHash('md5').update(key+process.env.WCP_SIGNATURE_SECRET).digest('hex');
  const keys=execFileSync('docker',['exec','wcp-mvp-redis','redis-cli','--scan','--pattern',prefix+'*'],{encoding:'utf8',timeout:10000}).trim().split('\n');
  assert.equal(keys.length,1);const captcha=keys[0].slice(prefix.length);assert.match(captcha,/^[a-z0-9]{4}$/);
  const l=await req('/jeecg-boot/sys/login',null,null,'POST',{username:user,password:process.env.WCP_PROBE_PASSWORD,captcha,checkKey:key});
  assert.equal(l.status,200);assert.equal(l.json.success,true);assert.ok(l.json.result.token);return l.json.result.token;
}
function sql(statement){
  return execFileSync('docker',['exec','-i','-e','MYSQL_PWD','wcp-mvp-mysql','mysql','-uroot','--batch','--skip-column-names','--default-character-set=utf8mb4','jeecg-boot'],
    {input:statement,encoding:'utf8',stdio:['pipe','pipe','pipe'],timeout:10000}).trim();
}
const counts=()=>sql("SELECT CONCAT((SELECT COUNT(*) FROM wcp_section),':',(SELECT COUNT(*) FROM wcp_section_item),':',(SELECT COUNT(*) FROM wcp_calc_run),':',(SELECT COUNT(*) FROM wcp_section_current_result),':',(SELECT COUNT(*) FROM wcp_rate_reference_snapshot));");
const runs=()=>Number(sql("SELECT COUNT(*) FROM wcp_ordinary_reference_run;"));
function flags(v){assert.equal(v.adoptionAllowed,false);assert.equal(v.calculationAllowed,false);assert.equal(v.issueAllowed,false);}
function ok(x){assert.equal(x.status,200);assert.equal(x.cache,'no-store');assert.ok(x.json.requestId);flags(x.json.data);return x.json.data;}
try{
  const args=process.argv.slice(2);
  assert.equal(args.length,2);assert.equal(process.env.WCP_VERIFY_PINNED_REFERENCE,'1');
  // No synthetic report, no automatic selection and no user-configurable host.
  const quota=importPinned(args[0]),rate=importPinnedRateReference(args[0]),manifest=readScenario(args[1]);
  const prepared=validateScenario(manifest.value,quota,rate);
  assert.equal(quota.status,'REFERENCE_ONLY');assert.equal(rate.evidenceKind,'REFERENCE_ONLY');
  mark('AUTHORIZED_SCENARIO_EXACT_SOURCE_PINS');
  stage='LOGIN';
  const [a,b,view]=await Promise.all(['wcp_mvp_a','wcp_mvp_b','wcp_mvp_view'].map(login));
  const before=counts(),initial=runs();
  const src=ok(await req(root+'ordinary-reference/REFERENCE_ONLY',a));
  assert.equal(src.quota.payloadSha256,prepared.quotaSha);assert.equal(src.quota.evidenceKind,'REFERENCE_ONLY');
  assert.equal(src.quota.sourceRevision,manifest.value.sourceRevision);assert.equal(src.quota.id,quota.quota.code);
  assert.match(src.viewSha256,/^[0-9a-f]{64}$/);
  for(let i=0;i<quota.resources.length;i++)for(const f of ['resourceCode','consumptionPerBasis','basePrice','consumptionSource','resourceSource','typeSource'])
    assert.deepEqual(src.quota.resources[i][f],quota.resources[i][f]);
  const scenario={...prepared.common,expectedPayloadSha256:prepared.quotaSha,expectedViewSha256:src.viewSha256,
    expectedRatePayloadSha256:prepared.rateSha,rates:prepared.feeRates};
  stage='CANDIDATES';
  const bound=root+'ordinary-rate-reference/REFERENCE_ONLY/';
  const c=ok(await req(bound+'candidates',a,tenant,'POST',scenario));
  assert.equal(c.sourcePayloadSha256,prepared.rateSha);assert.equal(c.evidenceKind,'REFERENCE_ONLY');
  assert.equal(c.catalogIdentity.sourcePayloadSha256,prepared.rateSha);
  const decisions=prepared.selections.map(s=>{
    const f=c.fees.find(f=>f.feeCode===s.feeCode);assert.equal(f.state,'APPLIED');
    assert.deepEqual(f.requested,s.requested);assert.match(f.candidates.candidateSha256,/^[0-9a-f]{64}$/);
    const match=[...f.candidates.exact,...f.candidates.potentialWildcard].find(m=>m.sourceId===s.sourceId);
    assert.ok(match);assert.equal(match.percentage,s.cell.percentage);assert.deepEqual(match.key,s.cell.key);
    if(s.choice==='UNIQUE_EXACT')assert.equal(f.candidates.status,'EXACT_REFERENCE');
    return {feeCode:s.feeCode,sourceId:s.sourceId,choice:s.choice,reviewRef:s.reviewRef,candidateSha256:f.candidates.candidateSha256};
  });
  mark('ACTUAL_SOURCE_CELL_TO_HOST_CANDIDATE');
  stage='CALCULATION';
  const body={scenario,expectedPlanSha256:c.planSha256,expectedCatalogSha256:c.catalogSha256,selections:decisions};
  const p=ok(await req(bound+'preview',a,tenant,'POST',body));flags(p.trace);
  assert.equal(p.rateEvidence.length,prepared.selections.length);
  for(const s of prepared.selections){
    const e=p.rateEvidence.find(e=>e.slotId==='rate_'+s.feeCode);assert.equal(e.selected.sourceId,s.sourceId);
    assert.deepEqual(e.selected.key,s.cell.key);assert.equal(e.selected.percentage,s.cell.percentage);
    assert.equal(e.reviewRef,s.reviewRef);
    const fee=p.trace.fees.find(f=>f.feeCode===s.feeCode);
    assert.ok(fee.dependencies.some(d=>d.id===e.slotId&&d.evidenceSha256===e.evidenceSha256&&d.decimal===e.selected.ratio));
  }
  const manual={...prepared.common,expectedPayloadSha256:prepared.quotaSha,expectedViewSha256:src.viewSha256,rates:prepared.manualRates};
  const direct=ok(await req(root+'ordinary-reference/REFERENCE_ONLY/fee-preview',a,tenant,'POST',manual));
  assert.deepEqual(p.result,direct); // independent implemented kernels, NOT independent industry expectation
  assert.equal(runs(),initial);mark('ACTUAL_SOURCE_TO_DUAL_KERNEL_REFERENCE');
  stage='ARCHIVE';
  const ar=root+'ordinary-reference-runs',path=ar+'/create-source/REFERENCE_ONLY';
  const command={commandId:randomUUID(),request:body,expectedInputSha256:p.trace.inputSha256,expectedRateProofSha256:p.rateProofSha256};
  assert.equal((await req(path,view,tenant,'POST',command)).status,403);
  const created=await req(path,a,tenant,'POST',command),saved=ok(created),id=saved.run.id;assert.match(id,/^[0-9a-f-]{36}$/);
  assert.equal(saved.rateOrigin,'FIXED_SOURCE_SELECTION_ONLY');assert.equal(saved.run.evidenceKind,'REFERENCE_ONLY');
  assert.deepEqual(saved.preview,p.result);assert.deepEqual(saved.trace,p.trace);
  assert.deepEqual(saved.sourceEvidence.rates,p.rateEvidence);
  assert.equal(saved.sourceEvidence.sourcePayloadSha256,prepared.rateSha);
  assert.equal(sql("SELECT COUNT(*) FROM wcp_ordinary_reference_run WHERE id='"+id+"' AND rate_payload_sha256='"+prepared.rateSha+
    "' AND SHA2(rate_payload_bytes,256)=rate_payload_sha256 AND SHA2(rate_catalog_bytes,256)=rate_catalog_sha256 AND SHA2(rate_proof_bytes,256)=rate_proof_sha256 AND SHA2(receipt_bytes,256)=receipt_sha256;"),'1');
  assert.deepEqual(ok(await req(path,a,tenant,'POST',command)),saved);
  const reopened=await req(ar+'/'+id,a),replayed=await req(ar+'/'+id+'/replay',a,tenant,'POST');
  assert.deepEqual(ok(reopened),saved);assert.deepEqual(ok(replayed),{...saved,replayed:true});
  assert.equal((await req(ar+'/'+id,b,'91002')).status,403);
  assert.equal((await req(ar+'/'+id,view)).status,403);
  assert.equal(runs(),initial+1);assert.equal(counts(),before);
  mark('ACTUAL_SOURCE_ARCHIVE_REOPEN_REPLAY_AND_ISOLATION');
  stage='REFERENCE_REPORT';
  const referenceReport=await requestReferenceReport(id,a,tenant);
  checkReferenceReport(referenceReport,saved);
  assert.equal((await requestReferenceReport(id,b,'91002')).status,403);
  assert.deepEqual((await requestReferenceReport(id,a,tenant)).raw,referenceReport.raw);
  mark('ACTUAL_REFERENCE_REPORT_ROWS_AND_SCOPE');
  stage='EVIDENCE_CAPTURE';
  if(process.env.WCP_AUTHORIZED_RATE_EVIDENCE_DIR){
    const candidateSha=checkoutRevision();
    const bundle=captureEvidence({kind:'REFERENCE_ONLY',candidateSha,authorizedScenario:manifest.raw,
      created,reopened,replayed,artifacts:readDisposableArchive(id),referenceReport});
    const retained=publishEvidence(process.env.WCP_AUTHORIZED_RATE_EVIDENCE_DIR,bundle,candidateSha);
    console.log('WCP-AUTHORIZED-SOURCE-RATE-RUN EVIDENCE_SHA256',retained.sha256);
    mark('EXACT_PRIVATE_EVIDENCE_RETAINED_BEFORE_DISPOSAL');
  }else console.log('WCP-AUTHORIZED-SOURCE-RATE-RUN EVIDENCE_CAPTURE NOT_RUN (explicit private output required)');
  console.log('WCP-AUTHORIZED-SOURCE-RATE-RUN TOTAL',count,'assertions (reference only, not G05)');
  // Safe aggregate fingerprint only; no raw scenario or source rows logged.
  console.log('WCP-AUTHORIZED-SOURCE-RATE-RUN SCENARIO_SHA256',manifest.sha256);
}catch(e){
  const line=String(e.stack??'').match(/authorized-source-rate-run-smoke\.mjs:(\d+):(\d+)/);
  console.error('WCP-AUTHORIZED-SOURCE-RATE-RUN BLOCKED stage='+stage+' line='+(line?.[1]??'unknown'));
  process.exitCode=1;
}
