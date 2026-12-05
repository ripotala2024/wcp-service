// Exact source-to-storage-to-HTTP verification. The default CI runs only
// the authored synthetic fixture. An actual source directory is explicit opt-in.
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { importPinned } from '../tools/reference-import.mjs';
import { storePinned, storeSyntheticTest } from '../tools/reference-store.mjs';
import { report as synthetic } from './reference-fixture.mjs';

const args=process.argv.slice(2);
const actual=args.length===2&&args[0]==='--authorized-source'&&args[1]!=='';
const syntheticMode=args.length===1&&args[0]==='--synthetic';
let stage='ARGUMENTS',count=0;
const mark=(label)=>{count++;console.log('WCP-REFERENCE-ROUNDTRIP',label,'PASS');};
const base='http://127.0.0.1:18081',container='wcp-mvp-mysql';
async function request(path,token,tenant,method='GET',body,proof){
  const headers={'Content-Type':'application/json','X-Version':'v3'};
  if(token)headers['X-Access-Token']=token;
  if(tenant)headers['X-Tenant-Id']=tenant;
  if(proof){headers['X-WCP-Lease-Id']=proof.leaseId;headers['X-WCP-Lease-Fence']=proof.fence;}
  const res=await fetch(base+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(30000)});
  let payload={};try{payload=await res.json();}catch{}
  return {status:res.status,payload};
}
async function login(username){
  const key=randomUUID().replaceAll('-','');
  const c=await request('/jeecg-boot/sys/randomImage/'+key);
  assert.equal(c.status,200);assert.equal(c.payload.success,true);
  const prefix=createHash('md5').update(key+process.env.WCP_SIGNATURE_SECRET).digest('hex');
  const keys=execFileSync('docker',['exec','wcp-mvp-redis','redis-cli','--scan','--pattern',prefix+'*'],{encoding:'utf8',timeout:10000}).trim().split('\n');
  assert.equal(keys.length,1);
  const captcha=keys[0].slice(prefix.length);assert.match(captcha,/^[a-z0-9]{4}$/);
  const x=await request('/jeecg-boot/sys/login',null,null,'POST',{username,password:process.env.WCP_PROBE_PASSWORD,captcha,checkKey:key});
  assert.equal(x.status,200);assert.equal(x.payload.success,true);assert.ok(x.payload.result?.token);
  return x.payload.result.token;
}
async function data(path,token,tenant){
  const x=await request(path,token,tenant);
  assert.equal(x.status,200);assert.ok(x.payload.requestId);assert.ok(x.payload.data!==undefined);
  return x.payload.data;
}
async function deny(path,token,tenant,statuses,method='GET',body,proof){
  const x=await request(path,token,tenant,method,body,proof);assert.ok(statuses.includes(x.status));
}
function compareLine(actualLine,expected){
  for(const field of ['resourceLibrary','resourceCode','name','unit','typeCode','typeName','consumptionPerBasis','basePrice','reason','reportedSubtotal','resourceSource','consumptionSource','typeSource']){
    assert.deepEqual(actualLine[field]??null,expected[field]??null);
  }
}
try{
  assert.ok(actual||syntheticMode);
  stage='PINNED_SOURCE_OR_SYNTHETIC_FIXTURE';
  const report=actual?importPinned(args[1]):synthetic;
  const expectedKind=actual?'REFERENCE_ONLY':'SYNTHETIC_TEST';
  const code=actual?'10248':'TEST-REF-001';
  assert.equal(report.quota.code,code);
  const digest=createHash('sha256').update(JSON.stringify(report)).digest('hex');
  mark(actual?'FULL_PINNED_BLOBS_AND_MAPPING':'SYNTHETIC_EXPECTED_FIXTURE');
  stage='STORE_AND_REPLAY';
  const store=()=>actual?storePinned(container,'91001',args[1]):storeSyntheticTest(container,'91001',report);
  const saved=store();
  assert.equal(saved.evidenceKind,expectedKind);assert.equal(saved.payloadSha256,digest);assert.deepEqual(store(),saved);
  mark('IMMUTABLE_STORE_REPLAY');
  stage='LOGIN';
  const [a,b,viewer]=await Promise.all([login('wcp_mvp_a'),login('wcp_mvp_b'),login('wcp_mvp_view')]);
  mark('REAL_AUTHENTICATED_SESSIONS');
  const ref='/api/v1/standards/REF-COASTAL-BUDGET-01/quotas';
  const path=ref+'/'+code;
  stage='EXACT_SOURCE_TO_API';
  const d=await data(path,a,'91001');
  for(const field of ['name','chapter','library','reportedBasePrice','sourceRef'])assert.deepEqual(d[field],report.quota[field]);
  assert.equal(d.id,code);assert.equal(d.configurationId,'REF-COASTAL-BUDGET-01');
  assert.equal(d.unit,'m²');assert.equal(d.basis,'100');assert.equal(report.quota.unit,'100m²');
  assert.equal(d.evidenceKind,expectedKind);assert.equal(d.adoptionAllowed,false);assert.equal(d.calculationAllowed,false);
  assert.equal(d.sourceRepository,report.sourceRepository);assert.equal(d.sourceRevision,report.sourceRevision);assert.equal(d.payloadSha256,digest);
  assert.equal(d.resources.length,report.resources.length);assert.equal(d.excludedRows.length,report.excludedRows.length);
  d.resources.forEach((v,i)=>compareLine(v,report.resources[i]));
  d.excludedRows.forEach((v,i)=>compareLine(v,report.excludedRows[i]));
  mark('EXACT_SOURCE_TO_API_FIELDS');
  stage='SEARCH_AND_REOPEN';
  const list=await data(ref+'?q='+encodeURIComponent(code),a,'91001');
  assert.deepEqual(list.map(q=>q.id),[code]);
  assert.deepEqual(await data(path,a,'91001'),d);
  assert.deepEqual(await data(path,viewer,'91001'),d);
  mark('SEARCH_REOPEN_VIEWER');
  stage='DENIALS';
  await deny(path,b,'91002',[422]);await deny(ref,b,'91002',[422]);await deny(path,a,'91002',[401,403]);
  await deny(path,null,'91001',[401,403]);await deny(path,a,'91001',[403],'POST',{});
  await deny(path+'?tenantId=91002',a,'91001',[400]);mark('TENANT_AND_WRITE_DENIALS');
  stage='NO_ADOPTION';
  const project=(await data('/api/v1/projects',a,'91001')).find(p=>p.name==='Synthetic browser project');
  assert.ok(project);
  const sectionPath='/api/v1/projects/'+project.id+'/sections';
  const section=(await data(sectionPath,a,'91001')).find(s=>s.name==='Synthetic browser coastal section');
  assert.ok(section);assert.equal(section.inputRevision,'14');assert.equal(section.calculationState,'VALID');
  await deny(sectionPath,a,'91001',[422],'POST',{commandId:'roundtrip-ref-create-'+code,name:'Reference blocked',configurationId:'REF-COASTAL-BUDGET-01'});
  const sp='/api/v1/sections/'+section.id;
  const lease=await request(sp+'/edit-lease/acquire',a,'91001','POST',{clientId:randomUUID()});
  assert.equal(lease.status,200);
  const proof={leaseId:lease.payload.data.leaseId,fence:lease.payload.data.fence};
  try{
    await deny(sp+'/items',a,'91001',[422],'POST',{commandId:'roundtrip-ref-adopt-'+code,expectedRevision:section.inputRevision,quotaId:code},proof);
  }finally{
    const release=await request(sp+'/edit-lease/release',a,'91001','POST',proof);
    assert.equal(release.status,200);assert.equal(release.payload.data.released,true);
  }
  const unchanged=await data(sp,a,'91001');assert.equal(unchanged.inputRevision,section.inputRevision);assert.equal(unchanged.calculationState,section.calculationState);
  assert.deepEqual(await data(path,a,'91001'),d);
  mark('NO_ADOPTION_OR_REVISION_CHANGE');
  console.log('WCP-REFERENCE-ROUNDTRIP',expectedKind,'TOTAL',count,'assertions');
}catch{
  // Assertion values, source rows, paths, credentials and subprocess output
  // may contain private material. Only emit a fixed stage identifier.
  console.error('WCP-REFERENCE-ROUNDTRIP BLOCKED stage='+stage);
  process.exitCode=1;
}
