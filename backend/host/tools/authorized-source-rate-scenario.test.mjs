import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync,realpathSync,writeFileSync,symlinkSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {SOURCE_REVISION} from './reference-import.mjs';
import {VERSION,readScenario,validateScenario} from './authorized-source-rate-scenario.mjs';

// Authored minimal shape only. No real source or actual approval in tests.
const sha=b=>createHash('sha256').update(b).digest('hex');
const quota={sourceRevision:SOURCE_REVISION,quota:{code:'10248'},resources:[{consumptionSource:{sourceId:'synthetic-resource'}}]};
const standardId='CN-19Water-Coastal-FL';
const key={rateProjectId:'P',feeType:'T',feeRateName:'R',distanceBand:'D',regionCode:'',otherCondition:''};
const rate={sourceRevision:SOURCE_REVISION,standardId,projects:[{id:'P',feeCode:'Aqwm',leaf:true}],categories:['T'],
  cells:[{sourceId:'synthetic-rate',key:{standardId,feeCode:'Aqwm',...key},percentage:'0.00'}]};
const codes=['Aqwm','Lssg','Dyjye','Cldy','Sgfz','Sgjtc','Whgctc','Qygl','Lr','ShbxZfgjj','Sj'];
const make=()=>({schemaVersion:VERSION,sourceRevision:SOURCE_REVISION,authorizationRef:'fixture:authorization',
  scopeReviewRef:'fixture:scope',expectedQuotaPayloadSha256:sha(JSON.stringify(quota)),expectedRatePayloadSha256:sha(JSON.stringify(rate)),
  scenario:{quantity:'1',marketPrices:[{sourceId:'synthetic-resource',price:'2'}],amountScale:2,rateCoefficient:'1',
    otherRegulatoryAmount:'0',specialTaxAmount:'0',equipmentAmount:'0',rates:codes.map(feeCode=>feeCode==='Aqwm'?
      {feeCode,state:'APPLIED',key:{...key},sourceId:'synthetic-rate',choice:'UNIQUE_EXACT',reviewRef:'fixture:choice'}:
      {feeCode,state:'NOT_COUNTED',reviewRef:'fixture:off'})}});
test('exact source IDs and explicit applied zero versus reviewed not counted',()=>{
  const result=validateScenario(make(),quota,rate);
  assert.equal(result.selections.length,1);
  assert.equal(result.manualRates[0].percentage,'0.00');
  assert.equal(result.manualRates[1].percentage,null);
  assert.deepEqual(result.feeRates[1],{feeCode:'Lssg',state:'NOT_COUNTED'});
});
test('missing authorization or stale source pins fail closed',()=>{
  let v=make();v.authorizationRef='';assert.throws(()=>validateScenario(v,quota,rate),/IDENTITY/);
  v=make();v.expectedRatePayloadSha256='f'.repeat(64);assert.throws(()=>validateScenario(v,quota,rate),/SOURCE_MISMATCH/);
  v=make();v.sourceRevision='f'.repeat(40);assert.throws(()=>validateScenario(v,quota,rate),/IDENTITY/);
});
test('invalid selected source, key, raw numeric override, missing not-counted review',()=>{
  let v=make();v.scenario.rates[0].sourceId='missing';assert.throws(()=>validateScenario(v,quota,rate),/SOURCE_CELL/);
  v=make();v.scenario.rates[0].key.distanceBand='other';assert.throws(()=>validateScenario(v,quota,rate),/EXACT_KEY/);
  v=make();v.scenario.rates[0].percentage='9';assert.throws(()=>validateScenario(v,quota,rate),/RATE_SELECTION/);
  v=make();delete v.scenario.rates[1].reviewRef;assert.throws(()=>validateScenario(v,quota,rate),/NOT_COUNTED/);
  v=make();v.scenario.rates[1]=v.scenario.rates[0];assert.throws(()=>validateScenario(v,quota,rate),/FEE_SET/);
});
test('unsupported ordinary scope and missing actual applied source are rejected',()=>{
  let v=make();v.scenario.equipmentAmount='1';assert.throws(()=>validateScenario(v,quota,rate),/SCOPE/);
  v=make();v.scenario.quantity='0';assert.throws(()=>validateScenario(v,quota,rate),/SCOPE/);
  v=make();v.scenario.marketPrices[0].sourceId='pseudo';assert.throws(()=>validateScenario(v,quota,rate),/MARKET_INPUT/);
  v=make();v.scenario.rates[0]={feeCode:'Aqwm',state:'NOT_COUNTED',reviewRef:'fixture:off'};
  assert.throws(()=>validateScenario(v,quota,rate),/NO_APPLIED_SOURCE_RATE/);
});
test('actual local UTF-8 canonical manifest, duplicate key, symlink, size and relative path',()=>{
  const dir=realpathSync(mkdtempSync(join(tmpdir(),'wcp-source-scenario-')));
  try{
    const path=join(dir,'scenario.json'),bytes=JSON.stringify(make())+'\n';writeFileSync(path,bytes,{mode:0o600});
    assert.deepEqual(readScenario(path),{value:make(),sha256:sha(bytes),raw:Buffer.from(bytes)});
    const duplicate=join(dir,'duplicate.json');writeFileSync(duplicate,'{"x":1,"x":1}');
    assert.throws(()=>readScenario(duplicate),/CANONICAL_JSON/);
    const bad=join(dir,'bad.json');writeFileSync(bad,Buffer.from([0xff]));
    assert.throws(()=>readScenario(bad),/UTF8/);
    const link=join(dir,'link.json');symlinkSync(path,link);assert.throws(()=>readScenario(link),/CANONICAL_PATH/);
    const large=join(dir,'large.json');writeFileSync(large,'x'.repeat(32769));assert.throws(()=>readScenario(large),/FILE_LIMIT/);
    assert.throws(()=>readScenario('scenario.json'),/CANONICAL_PATH/);
  }finally{rmSync(dir,{recursive:true,force:true});}
});
