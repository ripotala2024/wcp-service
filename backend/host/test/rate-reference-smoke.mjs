// Exact source-to-storage-to-HTTP verification. The default CI runs only
// the authored synthetic fixture. An actual source directory is explicit opt-in.
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import {importPinnedRateReference,storePinnedRateReference,storeSyntheticRateReference} from '../tools/coastal-rate-reference-store.mjs';
import {report as synthetic,key as testKey} from './rate-reference-fixture.mjs';

const args=process.argv.slice(2);
const actual=args.length===2&&args[0]==='--authorized-source'&&args[1]!=='';
const syntheticMode=args.length===1&&args[0]==='--synthetic';
let stage='ARGUMENTS',count=0;
const mark=(label)=>{count++;console.log('WCP-RATE-REFERENCE',label,'PASS');};
const base='http://127.0.0.1:18081',container='wcp-mvp-mysql';
async function request(path,token,tenant,method='GET',body,proof){
  const headers={'Content-Type':'application/json','X-Version':'v3'};
  if(token)headers['X-Access-Token']=token;
  if(tenant)headers['X-Tenant-Id']=tenant;
  if(proof){headers['X-WCP-Lease-Id']=proof.leaseId;headers['X-WCP-Lease-Fence']=proof.fence;}
  const res=await fetch(base+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(30000)});
  let payload={};try{payload=await res.json();}catch{}
  return {status:res.status,payload,cache:res.headers.get('cache-control')};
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
const root='/api/v1/standards/REF-COASTAL-BUDGET-01/rate-reference/';
function sql(statement){
  return execFileSync('docker',['exec','-i','-e','MYSQL_PWD',container,'mysql','-uroot','--batch','--skip-column-names','--default-character-set=utf8mb4','jeecg-boot'],
    {input:statement,encoding:'utf8',stdio:['pipe','pipe','pipe'],timeout:10000}).trim();
}
function businessCounts(){
  return sql("SELECT CONCAT((SELECT COUNT(*) FROM wcp_section),':',(SELECT COUNT(*) FROM wcp_section_item),':',(SELECT COUNT(*) FROM wcp_input_save_receipt),':',(SELECT COUNT(*) FROM wcp_calc_run),':',(SELECT COUNT(*) FROM wcp_reference_snapshot));");
}
function body(sha,k){return {expectedPayloadSha256:sha,rateProjectId:k.rateProjectId,feeType:k.feeType,
  feeRateName:k.feeRateName,distanceBand:k.distanceBand,regionCode:k.regionCode,otherCondition:k.otherCondition};}
function ratio(s){
  const [a,b='']=s.split('.');
  const digits=(a+b).padStart(b.length+3,'0');
  const n=digits.length-b.length-2;
  const integer=digits.slice(0,n).replace(/^0+(?=\d)/,'');
  const fraction=digits.slice(n).replace(/0+$/,'');
  return fraction?integer+'.'+fraction:integer;
}
try{
  assert.ok(actual||syntheticMode);
  const kind=actual?'REFERENCE_ONLY':'SYNTHETIC_TEST',path=root+kind;
  const report=actual?importPinnedRateReference(args[1]):synthetic;
  const digest=createHash('sha256').update(JSON.stringify(report)).digest('hex');
  stage='STORE';
  const before=businessCounts();
  const store=()=>actual?storePinnedRateReference(container,'91001',args[1]):storeSyntheticRateReference(container,'91001',report);
  const stored=store();
  assert.equal(stored.payloadSha256,digest);assert.equal(stored.evidenceKind,kind);assert.equal(stored.cellCount,report.cells.length);
  assert.deepEqual(store(),stored);
  mark('IMMUTABLE_REFERENCE_STORE_REPLAY');
  if(!actual){
    const different=structuredClone(report);different.cells[0].percentage='9';
    assert.throws(()=>storeSyntheticRateReference(container,'91001',different));
    assert.equal(sql("SELECT COUNT(*) FROM wcp_rate_reference_snapshot WHERE tenant_id=91001 AND evidence_kind='SYNTHETIC_TEST' AND payload_sha256='"+digest+"' AND SHA2(payload,256)=payload_sha256;"),'1');
    mark('CONFLICT_NO_REPLACEMENT');
    assert.throws(()=>storeSyntheticRateReference(container,'91001',{...report,adoptionAllowed:true}));
    assert.throws(()=>storeSyntheticRateReference(container,'91001',{...report,sourceRepository:'ripotala2024/wcp-docs'}));
    assert.throws(()=>storeSyntheticRateReference(container,'91001',{...report,cells:[...report.cells,report.cells[0]]}));
    assert.throws(()=>sql("UPDATE wcp_rate_reference_snapshot SET payload=JSON_SET(payload,'$.issueAllowed',true) WHERE tenant_id=91001 AND evidence_kind='SYNTHETIC_TEST';"));
    mark('INVALID_PROVENANCE_FLAGS_AND_DUPLICATE_SOURCE_BLOCKED');
  }
  stage='LOGIN';
  const [a,b,viewer]=await Promise.all([login('wcp_mvp_a'),login('wcp_mvp_b'),login('wcp_mvp_view')]);
  mark('AUTHENTICATED_SESSIONS');
  const get=async(token=a,tenant='91001')=>{
    const res=await request(path,token,tenant);
    assert.equal(res.status,200);assert.equal(res.cache,'no-store');return res.payload.data;
  };
  const match=async(k,token=a,tenant='91001')=>{
    const res=await request(path+'/match',token,tenant,'POST',body(digest,k));
    assert.equal(res.status,200);assert.equal(res.cache,'no-store');
    assert.equal(res.payload.data.header.payloadSha256,digest);
    const result=res.payload.data.result;
    assert.equal(result.mode,'RATE_CANDIDATE_REFERENCE_ONLY');assert.equal(result.adoptionAllowed,false);
    assert.equal(result.calculationAllowed,false);assert.equal(result.issueAllowed,false);
    assert.deepEqual(result.requested,k);return result;
  };
  stage='CATALOG';
  const catalog=await get(),header=catalog.header;
  assert.equal(header.configurationId,'REF-COASTAL-BUDGET-01');assert.equal(header.evidenceKind,kind);
  assert.equal(header.sourceRepository,report.sourceRepository);assert.equal(header.sourceRevision,report.sourceRevision);
  assert.equal(header.payloadSha256,digest);assert.equal(header.adoptionAllowed,false);assert.equal(header.calculationAllowed,false);assert.equal(header.issueAllowed,false);
  assert.equal(catalog.cellCount,report.cells.length);assert.deepEqual(catalog.projects,report.projects);assert.deepEqual(catalog.categories,report.categories);
  const expectedKeys=[...new Map(report.cells.map(v=>[JSON.stringify(v.key),v.key])).values()];
  assert.deepEqual(catalog.rawKeys,expectedKeys);
  assert.ok(catalog.rawKeys.every(k=>!Object.hasOwn(k,'percentage')));
  assert.deepEqual(await get(viewer),catalog);
  mark('EXACT_CATALOG_NO_RATE_AMOUNTS_AND_VIEWER_READ');
  stage='CANDIDATES';
  if(actual){
    const samples=[report.cells.find(c=>ratio(c.percentage)==='0'),report.cells.find(c=>c.key.distanceBand!==''),report.cells.find(c=>c.key.regionCode!=='')];
    for(const cell of samples){
      assert.ok(cell);
      const result=await match(cell.key);
      assert.equal(result.status,'EXACT_REFERENCE');
      assert.deepEqual(result.exact,[{...cell,ratio:ratio(cell.percentage)}]);
      assert.deepEqual(result.potentialWildcard,[]);
    }
    mark('PINNED_ACTUAL_RAW_ZERO_DISTANCE_REGION_ROUNDTRIP');
  }else{
    const exact=testKey('TEST-CAT','计','band-B','south');
    const unique=await match(exact);
    assert.equal(unique.status,'EXACT_REFERENCE');
    assert.deepEqual(unique.exact,[{sourceId:'test-unique',key:exact,percentage:'3',ratio:'0.03'}]);
    assert.deepEqual(await match(exact,viewer),unique);
    mark('UNIQUE_EXACT_REFERENCE');
    const overlap=await match(testKey('TEST-CAT','计','band-A','north'));
    assert.equal(overlap.status,'EXACT_WITH_WILDCARD_POLICY_REQUIRED');
    assert.deepEqual(overlap.exact.map(v=>[v.sourceId,v.percentage,v.ratio]),[['test-exact','2.50','0.025']]);
    assert.deepEqual(overlap.potentialWildcard.map(v=>v.sourceId),['test-generic']);
    mark('EXACT_AND_WILDCARD_NOT_AUTO_SELECTED');
    const zero=await match(testKey('TEST-CAT','不计','',''));
    assert.equal(zero.status,'EXACT_REFERENCE');assert.equal(zero.exact[0].ratio,'0');
    const missing=await match(testKey('TEST-CAT','不计','band-B','south'));
    assert.equal(missing.status,'WILDCARD_POLICY_REQUIRED');assert.deepEqual(missing.exact,[]);
    const absent=await match(testKey('TEST-OTHER','不计','',''));
    assert.equal(absent.status,'NO_MATCH');assert.deepEqual(absent.exact,[]);assert.deepEqual(absent.potentialWildcard,[]);
    mark('EXPLICIT_ZERO_VERSUS_WILDCARD_AND_MISSING');
    const ambiguous=await match(testKey('TEST-CAT','计','band-C','south'));
    assert.equal(ambiguous.status,'AMBIGUOUS_EXACT');assert.deepEqual(ambiguous.exact.map(v=>v.sourceId),['test-amb-a','test-amb-b']);
    mark('MULTIPLE_EXACT_NOT_FIRST_ROW');
    const parent={...exact,rateProjectId:'TEST-P0',feeCode:'TEST-PARENT'};
    assert.equal((await match(parent)).status,'NO_MATCH');
    mark('PARENT_WITHOUT_CELLS_NO_FEE_GENERATION');
    await deny(root+'REFERENCE_ONLY',a,'91001',[422]);
    await deny(root+'REFERENCE_ONLY/match',a,'91001',[422],'POST',body(digest,exact));
    mark('REAL_MISSING_NEVER_FALLS_BACK_TO_SYNTHETIC');
  }
  stage='DENIALS';
  const k=report.cells[0].key,raw=body(digest,k);
  await deny(path,b,'91002',[422]);await deny(path+'/match',b,'91002',[422],'POST',raw);
  await deny(path,a,'91002',[401,403]);await deny(path,null,'91001',[401,403]);
  await deny(path+'?tenantId=91002',a,'91001',[400]);
  await deny(path+'/match?tenantId=91002',a,'91001',[400],'POST',raw);
  await deny(path,a,'91001',[403],'POST',{});
  await deny(path+'/match',a,'91001',[403]);
  mark('TENANT_AUTH_QUERY_AND_WRITE_DENIALS');
  for(const bad of [{...raw,percentage:'0'},{...raw,feeCode:'OTHER'},{...raw,rateProjectId:'unknown'},
    {...raw,feeType:'unknown'},{...raw,distanceBand:null},{...raw,regionCode:' north'},{...raw,expectedPayloadSha256:'bad'}])
    await deny(path+'/match',a,'91001',[400],'POST',bad);
  await deny(path+'/match',a,'91001',[409],'POST',{...raw,expectedPayloadSha256:'f'.repeat(64)});
  mark('STRICT_FIELDS_AND_EXPECTED_PAYLOAD');
  if(!actual){
    stage='CORRUPT_DIGEST';
    sql("UPDATE wcp_rate_reference_snapshot SET payload_sha256='"+'0'.repeat(64)+"' WHERE tenant_id=91001 AND evidence_kind='SYNTHETIC_TEST';");
    try{await deny(path,a,'91001',[422]);await deny(path+'/match',a,'91001',[422],'POST',raw);}
    finally{sql("UPDATE wcp_rate_reference_snapshot SET payload_sha256='"+digest+"' WHERE tenant_id=91001 AND evidence_kind='SYNTHETIC_TEST';");}
    assert.deepEqual(await get(),catalog);mark('CORRUPT_PAYLOAD_DIGEST_FAIL_CLOSED');
  }
  assert.equal(businessCounts(),before);
  assert.equal(sql("SELECT COUNT(*) FROM wcp_rate_reference_snapshot WHERE tenant_id=91001 AND evidence_kind='"+kind+"' AND payload_sha256='"+digest+"' AND SHA2(payload,256)=payload_sha256;"),'1');
  assert.equal(sql("SELECT COUNT(*) FROM wcp_rate_reference_snapshot WHERE tenant_id=91002;"),'0');
  assert.equal(sql("SELECT COUNT(*) FROM wcp_section WHERE profile_version_id='REF-COASTAL-BUDGET-01';"),'0');
  mark('NO_ADOPTION_OR_ENGINE_INPUT_WRITES');
  console.log('WCP-RATE-REFERENCE',kind,'TOTAL',count,'assertions');
}catch{
  // No source rows, assertion values, raw SQL, credentials or subprocess output.
  console.error('WCP-RATE-REFERENCE BLOCKED stage='+stage);
  process.exitCode=1;
}
