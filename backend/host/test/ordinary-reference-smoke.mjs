// Reference arithmetic only, using the already stored V007 source; never adopts.
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {importPinned} from '../tools/reference-import.mjs';
import {report as synthetic} from './reference-fixture.mjs';
const args=process.argv.slice(2);
const actual=args.length===2&&args[0]==='--authorized-source'&&args[1]!=='';
const syntheticMode=args.length===1&&args[0]==='--synthetic';
let stage='ARGUMENTS',count=0;
const mark=label=>{count++;console.log('WCP-ORDINARY-REFERENCE',label,'PASS');};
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

const root='/api/v1/standards/REF-COASTAL-BUDGET-01/ordinary-reference/';
function sql(statement){
  return execFileSync('docker',['exec','-i','-e','MYSQL_PWD',container,'mysql','-uroot','--batch','--skip-column-names','--default-character-set=utf8mb4','jeecg-boot'],
    {input:statement,encoding:'utf8',stdio:['pipe','pipe','pipe'],timeout:10000}).trim();
}
function counts(){
  return sql("SELECT CONCAT((SELECT COUNT(*) FROM wcp_section),':',(SELECT COUNT(*) FROM wcp_section_item),':',(SELECT COUNT(*) FROM wcp_input_save_receipt),':',(SELECT COUNT(*) FROM wcp_calc_run),':',(SELECT COUNT(*) FROM wcp_reference_snapshot),':',(SELECT COUNT(*) FROM wcp_rate_reference_snapshot));");
}
const codes=['Aqwm','Lssg','Dyjye','Cldy','Sgfz','Sgjtc','Whgctc','Qygl','Lr','ShbxZfgjj','Sj'];
const applied={Aqwm:'10',Qygl:'10',Lr:'10',ShbxZfgjj:'2',Sj:'9'};
const feeFields={amountScale:2,rateCoefficient:'1',rates:codes.map(feeCode=>({feeCode,state:Object.hasOwn(applied,feeCode)?'APPLIED':'NOT_COUNTED',
  percentage:applied[feeCode]??null})),otherRegulatoryAmount:'0.005',specialTaxAmount:'0',equipmentAmount:'0'};
const flags=(v,mode)=>{assert.equal(v.mode,mode);assert.equal(v.adoptionAllowed,false);assert.equal(v.calculationAllowed,false);assert.equal(v.issueAllowed,false);};
const step=(f,code)=>f.steps.find(s=>s.feeCode===code);
try{
  assert.ok(actual||syntheticMode);
  const kind=actual?'REFERENCE_ONLY':'SYNTHETIC_TEST',path=root+kind,report=actual?importPinned(args[1]):synthetic;
  const before=counts(),digest=createHash('sha256').update(JSON.stringify(report)).digest('hex');
  stage='LOGIN';
  const [a,b,viewer]=await Promise.all([login('wcp_mvp_a'),login('wcp_mvp_b'),login('wcp_mvp_view')]);
  mark('AUTHENTICATED_SESSIONS');
  async function get(token=a,tenant='91001'){
    const x=await request(path,token,tenant);assert.equal(x.status,200);assert.equal(x.cache,'no-store');return x.payload.data;
  }
  async function preview(route,body,token=a,tenant='91001'){
    const x=await request(path+'/'+route,token,tenant,'POST',body);
    assert.equal(x.status,200);assert.equal(x.cache,'no-store');const v=x.payload.data;
    flags(v,'ORDINARY_QUOTA_FEE_REFERENCE_ONLY');flags(v.source,'ORDINARY_QUOTA_FEE_REFERENCE_ONLY');flags(v.direct,'DUAL_PRICE_REFERENCE_ONLY');
    assert.equal(v.source.quota.payloadSha256,digest);assert.equal(v.source.quota.evidenceKind,kind);
    return v;
  }
  stage='SOURCE';
  const src=await get();
  flags(src,'ORDINARY_QUOTA_FEE_REFERENCE_ONLY');assert.match(src.viewSha256,/^[0-9a-f]{64}$/);
  assert.equal(src.quota.id,report.quota.code);assert.equal(src.quota.payloadSha256,digest);
  assert.equal(src.quota.sourceRepository,report.sourceRepository);assert.equal(src.quota.sourceRevision,report.sourceRevision);
  assert.equal(src.quota.reportedBasePrice,report.quota.reportedBasePrice);
  assert.equal(src.quota.resources.length,2);assert.equal(src.quota.excludedRows.length,1);
  assert.equal(src.quota.excludedRows[0].reason,'BASE_PRICE_PSEUDO_ROW');
  for(let i=0;i<2;i++){
    const x=src.quota.resources[i],y=report.resources[i];
    for(const field of ['resourceCode','consumptionPerBasis','basePrice','consumptionSource','resourceSource','typeSource'])
      assert.deepEqual(x[field],y[field]);
  }
  assert.deepEqual(await get(viewer),src);mark('FIXED_AUTHORIZED_SOURCE_AND_VIEW_FINGERPRINT');
  const prices=src.quota.resources.map((v,i)=>({sourceId:v.consumptionSource.sourceId,price:(actual?['70','600']:['4','6'])[i]}));
  const input={expectedPayloadSha256:digest,expectedViewSha256:src.viewSha256,quantity:'250',marketPrices:prices};
  stage='DIRECT';
  const direct=await preview('direct-preview',input);
  assert.equal(direct.fee,null);assert.deepEqual(direct.source,src);assert.equal(direct.direct.factor,'2.5');
  assert.equal(direct.direct.effectiveBaseExact,actual?'149.658':'12.5');
  assert.equal(direct.direct.effectiveMarketExact,actual?'162':'25');
  assert.equal(direct.direct.standardBaseExact,actual?'59.8632':'5');
  assert.equal(direct.direct.standardBaseDifference,actual?'0.0032':'0');
  assert.deepEqual(direct.direct.lines.map(x=>x.sourceId),prices.map(x=>x.sourceId));
  assert.deepEqual(direct.direct.lines.map(x=>x.marketAmount),actual?['42','120']:['10','15']);
  assert.deepEqual(await preview('direct-preview',input,viewer),direct);
  mark('EXACT_DUAL_PRICE_EXCLUDES_PSEUDO_SUBTOTAL');
  const changed=await preview('direct-preview',{...input,marketPrices:prices.map((v,i)=>i===0?{...v,price:actual?'80':'5'}:v)});
  assert.equal(changed.direct.effectiveBaseExact,direct.direct.effectiveBaseExact);
  assert.equal(changed.direct.effectiveMarketExact,actual?'168':'27.5');
  const zero=await preview('direct-preview',{...input,marketPrices:prices.map(v=>({...v,price:'0'}))});
  assert.equal(zero.direct.effectiveMarketExact,'0');assert.equal(zero.direct.effectiveBaseExact,direct.direct.effectiveBaseExact);
  const noQ=await preview('direct-preview',{...input,quantity:'0'});
  assert.equal(noQ.direct.effectiveBaseExact,'0');assert.equal(noQ.direct.effectiveMarketExact,'0');
  mark('MARKET_INDEPENDENCE_AND_EXPLICIT_ZERO');
  stage='FEES';
  const feeInput={...input,...feeFields},complete=await preview('fee-preview',feeInput),fee=complete.fee;
  flags(fee,'ORDINARY_FEE_REFERENCE_ONLY');assert.equal(fee.rule,'REF-ORDINARY-FEE-STEPS-1');
  assert.deepEqual(complete.direct,direct.direct);assert.equal(fee.effectiveBase,direct.direct.effectiveBaseExact);
  assert.equal(fee.effectiveMarket,direct.direct.effectiveMarketExact);assert.equal(fee.steps.length,16);
  assert.equal(step(fee,'Aqwm').base,fee.effectiveBase);assert.equal(step(fee,'Aqwm').percentage,'10');
  assert.equal(step(fee,'Qygl').unrounded,actual?'16.4628':'1.375');
  assert.equal(step(fee,'Qtgf').unrounded,'0.005');assert.equal(step(fee,'Qtgf').amount,'0.01');
  assert.equal(fee.otherDirect,actual?'14.97':'1.25');assert.equal(fee.management,actual?'16.46':'1.38');
  assert.equal(fee.profit,actual?'18.11':'1.51');assert.equal(fee.regulatory,actual?'3.00':'0.26');
  assert.equal(fee.preTax,actual?'214.54':'29.40');assert.equal(fee.vat,actual?'19.31':'2.65');
  assert.equal(fee.total,actual?'233.85':'32.05');
  assert.deepEqual(await preview('fee-preview',feeInput,viewer),complete);
  mark('SOURCE_TO_FEE_EXPLICIT_TYPED_BASIS_AND_ROUNDING_TRACE');
  const withZero=await preview('fee-preview',{...feeInput,rates:feeFields.rates.map(v=>v.feeCode==='Whgctc'?{...v,state:'APPLIED',percentage:'0'}:v)});
  assert.equal(withZero.fee.total,fee.total);
  assert.equal(step(withZero.fee,'Whgctc').rateState,'APPLIED');assert.equal(step(withZero.fee,'Whgctc').ratio,'0');
  assert.equal(step(fee,'Whgctc').rateState,'NOT_COUNTED');assert.equal(step(fee,'Whgctc').ratio,null);
  mark('APPLIED_ZERO_DISTINCT_FROM_NOT_COUNTED');
  const higher=await preview('fee-preview',{...feeInput,marketPrices:prices.map((v,i)=>i===0?{...v,price:actual?'80':'5'}:v)});
  assert.equal(higher.fee.otherDirect,fee.otherDirect);assert.equal(higher.fee.management,fee.management);
  assert.equal(higher.fee.profit,fee.profit);assert.equal(higher.fee.regulatory,fee.regulatory);
  assert.equal(higher.fee.total,actual?'240.39':'34.77');
  mark('ONLY_MARKET_DEPENDENT_TAX_AND_TOTAL_CHANGE');
  stage='DENIALS';
  await deny(path,b,'91002',[422]);await deny(path+'/direct-preview',b,'91002',[422],'POST',input);
  await deny(path+'/fee-preview',b,'91002',[422],'POST',feeInput);
  await deny(path,a,'91002',[401,403]);await deny(path,null,'91001',[401,403]);
  await deny(path+'?tenantId=91002',a,'91001',[400]);
  await deny(path+'/fee-preview?tenantId=91002',a,'91001',[400],'POST',feeInput);
  await deny(path,a,'91001',[403],'POST',{});await deny(path+'/direct-preview',a,'91001',[403]);await deny(path+'/fee-preview',a,'91001',[403]);
  mark('TENANT_AUTH_QUERY_AND_METHOD_DENIALS');
  for(const bad of [{...input,quantity:'-1'},{...input,quantity:250},{...input,basis:'1'},{...input,effectiveBase:'1'},
      {...input,marketPrices:[]},{...input,marketPrices:[prices[0],prices[0]]},
      {...input,marketPrices:[prices[0],{sourceId:src.quota.excludedRows[0].consumptionSource.sourceId,price:'0'}]},
      {...input,marketPrices:[prices[0],{...prices[1],price:null}]},{...input,marketPrices:[prices[0],{...prices[1],basePrice:'0'}]}])
    await deny(path+'/direct-preview',a,'91001',[400],'POST',bad);
  for(const bad of [{...feeInput,amountScale:9},{...feeInput,amountScale:'2'},{...feeInput,rateCoefficient:'2'},
      {...feeInput,specialTaxAmount:'1'},{...feeInput,equipmentAmount:'1'},{...feeInput,otherRegulatoryAmount:null},
      {...feeInput,rates:feeFields.rates.slice(1)},{...feeInput,rates:feeFields.rates.map((v,i)=>i===0?{...v,state:'NOT_COUNTED',percentage:'10'}:v)},
      {...feeInput,rates:feeFields.rates.map((v,i)=>i===0?{...v,state:'APPLIED',percentage:null}:v)},
      {...feeInput,rates:feeFields.rates.map((v,i)=>i===0?{...v,feeCode:'UNKNOWN'}:v)},
      {...feeInput,effectiveMarket:'1'}])
    await deny(path+'/fee-preview',a,'91001',[400],'POST',bad);
  await deny(path+'/direct-preview',a,'91001',[409],'POST',{...input,expectedViewSha256:'f'.repeat(64)});
  await deny(path+'/fee-preview',a,'91001',[409],'POST',{...feeInput,expectedPayloadSha256:'f'.repeat(64)});
  mark('STRICT_SOURCE_INPUT_RATE_STATE_AND_FINGERPRINT');
  if(!actual){
    stage='NO_FALLBACK';
    await deny(root+'REFERENCE_ONLY',a,'91001',[422]);
    await deny(root+'REFERENCE_ONLY/direct-preview',a,'91001',[422],'POST',input);
    await deny(root+'REFERENCE_ONLY/fee-preview',a,'91001',[422],'POST',feeInput);
    mark('REAL_SOURCE_MISSING_NO_SYNTHETIC_FALLBACK');
    stage='CHANGED_VIEW';
    sql("UPDATE wcp_reference_snapshot SET payload=JSON_SET(payload,'$.resources[0].basePrice','2.1') WHERE tenant_id=91001 AND quota_code='TEST-REF-001';");
    try{
      const newer=await get();assert.equal(newer.quota.payloadSha256,digest);assert.notEqual(newer.viewSha256,src.viewSha256);
      await deny(path+'/fee-preview',a,'91001',[409],'POST',feeInput);
    }finally{
      sql("UPDATE wcp_reference_snapshot SET payload=JSON_SET(payload,'$.resources[0].basePrice','2') WHERE tenant_id=91001 AND quota_code='TEST-REF-001';");
    }
    assert.deepEqual(await get(),src);
    mark('CHANGED_PROJECTED_VIEW_REJECTS_OLD_SCENARIO');
  }
  assert.equal(counts(),before);
  assert.equal(sql("SELECT COUNT(*) FROM wcp_section WHERE profile_version_id='REF-COASTAL-BUDGET-01';"),'0');
  assert.equal(sql("SELECT COUNT(*) FROM wcp_section_item WHERE quota_id IN ('10248','TEST-REF-001');"),'0');
  mark('NO_ADOPTION_ENGINE_INPUT_OR_RESULT_WRITES');
  console.log('WCP-ORDINARY-REFERENCE',kind,'TOTAL',count,'assertions');
}catch{
  console.error('WCP-ORDINARY-REFERENCE BLOCKED stage='+stage);process.exitCode=1;
}
