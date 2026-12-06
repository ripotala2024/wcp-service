import test from 'node:test';
import assert from 'node:assert/strict';
import {readCurrentBookDetail as read,checkCurrentSectionReport as checkReport} from '../src/currentBookDetail.ts';
function fixture(){
  const run={runId:'run-1',sectionId:'section-1',configurationId:'SYNTH-COASTAL-BUDGET-01',pricePlanVersionId:'price-1',ratePlanVersionId:'rate-1',inputRevision:'3',status:'SUCCESS',direct:'360',fee:'36',total:'396.00',ruleVersion:'SYNTH-RULE-1',engineVersion:'SYNTH-BIGDECIMAL-1'};
  const items=[{id:'item-1',quotaId:'quota-1',sourceRef:'fixture',unit:'m3',basis:'100',quantity:'250.00000000'}];
  const resources=[{id:'r-1',itemId:'item-1',resourceId:'labor',lineId:'line-1',unit:'day',consumptionPerBasis:'0.4',basePrice:'100',adoptedPrice:'100',adjusted:false},{id:'r-2',itemId:'item-1',resourceId:'material',lineId:'line-2',unit:'unit',consumptionPerBasis:'2',basePrice:'30',adoptedPrice:'32',adjusted:false},{id:'r-3',itemId:'item-1',resourceId:'machine',lineId:'line-3',unit:'shift',consumptionPerBasis:'0.2',basePrice:'200',adoptedPrice:'200',adjusted:false}];
  const raw={run:{...run},items:[{itemId:'item-1',quotaId:'quota-1',sourceRef:'fixture',unit:'m3',basis:'100.00',quantity:'250',direct:'360'}],resources:resources.map((r,i)=>({itemId:r.itemId,instanceId:r.id,sourceId:r.resourceId,lineId:r.lineId,unit:r.unit,consumptionPerBasis:r.consumptionPerBasis,basePrice:r.basePrice,adoptedPrice:r.adoptedPrice,amountQuantity:['1','5','0.5'][i],amount:['100','160','100'][i]})),issues:[]};
  return {run,items,resources,raw};
}
const load=f=>read(f.raw,f.run,f.items,f.resources);
const rejects=f=>assert.throws(()=>load(f),/CURRENT_CALCULATION_DETAIL_MISMATCH/);
test('current source-bound frozen rows, exact zero and normalized input values',()=>{
  const f=fixture(),v=load(f);
  assert.equal(v.directByItem.get('item-1'),'360');assert.equal(v.resources.get('r-2').amount,'160');
  f.run.direct='0';f.raw.run.direct='0';f.run.total='0.00';f.raw.run.total='0.00';f.run.fee='0';f.raw.run.fee='0';f.raw.items[0].direct='0';
  for(const r of f.raw.resources)r.amount='0.00';
  assert.equal(load(f).directByItem.get('item-1'),'0');
});
test('reject mismatched current run, source metadata, member set, and malformed decimal text',()=>{
  for(const mutate of [
    r=>{r.run.runId='history';},r=>{r.run.sectionId='other';},r=>{r.run.inputRevision='2';},r=>{r.run.pricePlanVersionId='other';},r=>{r.run.total='0';},
    r=>{r.items[0].itemId='foreign';},r=>{r.items[0].sourceRef='other';},r=>{r.items[0].basis='10';},r=>{r.items[0].quantity='249';},
    r=>{r.resources[0]=r.resources[1];},r=>{r.resources[0].itemId='foreign';},r=>{r.resources[0].sourceId='other';},r=>{r.resources[0].lineId='other';},
    r=>{r.resources[0].adoptedPrice='101';},r=>{r.resources[0].amount='1e2';},r=>{r.resources[0].amount=100;},r=>{r.resources.pop();},r=>{r.issues.push({code:'ERROR'});}
  ]){const f=fixture();mutate(f.raw);rejects(f);}
});
test('reject item or resource sum divergence exactly, including below IEEE754 resolution',()=>{
  const f=fixture();f.raw.resources[1].amount='160.00000000000000000001';rejects(f);
  const g=fixture();g.raw.items[0].direct='359.99999999999999999999';rejects(g);
  const h=fixture();h.raw.resources[0].amount='101';h.raw.items[0].direct='361';rejects(h);
});
test('effective consumption may differ from original only for saved adjustment',()=>{
  const f=fixture();f.raw.resources[0].consumptionPerBasis='0.8';rejects(f);
  f.resources[0].adjusted=true;assert.equal(load(f).resources.get('r-1').effectiveConsumption,'0.8');
});

test('paper preview rejects invalid current run and malformed or unexpected frozen adjustments',()=>{
  const f=fixture();f.raw.adjustments=[];
  assert.doesNotThrow(()=>checkReport(f.raw,f.run,f.items,f.resources,[]));
  f.raw.adjustments=null;
  assert.throws(()=>checkReport(f.raw,f.run,f.items,f.resources,[]),/CURRENT_CALCULATION_DETAIL_MISMATCH/);
  f.raw.adjustments=[{itemId:'foreign'}];
  assert.throws(()=>checkReport(f.raw,f.run,f.items,f.resources,[]),/CURRENT_CALCULATION_DETAIL_MISMATCH/);
  f.raw.adjustments=[];f.raw.resources[0].amount='100.00000000000000000001';
  assert.throws(()=>checkReport(f.raw,f.run,f.items,f.resources,[]),/CURRENT_CALCULATION_DETAIL_MISMATCH/);
});
test('paper preview binds frozen adjustment and each resource to saved input and run detail',()=>{
  const f=fixture(),factors={quotaFactor:'1.5',laborFactor:'2',materialFactor:'0.5',machineFactor:'1'};
  const adopted={itemId:'item-1',adoptedRevision:'3',ruleVersion:'SYNTH-XS-REFERENCE-1',factors};
  for(const r of f.resources)r.adjusted=true;
  f.raw.resources[0].consumptionPerBasis='1.2';
  f.raw.adjustments=[{...adopted,factors:{...factors},resources:f.resources.map((r,i)=>({instanceId:r.id,originalConsumption:r.consumptionPerBasis,multiplier:['3','0.75','1.5'][i],effectiveConsumption:f.raw.resources[i].consumptionPerBasis}))}];
  const verify=()=>checkReport(f.raw,f.run,f.items,f.resources,[adopted]);
  assert.doesNotThrow(verify);
  const initial=structuredClone(f.raw.adjustments);
  for(const mutate of [
    a=>{a[0].itemId='foreign';},a=>{a[0].adoptedRevision='2';},a=>{a[0].factors.laborFactor='3';},
    a=>{a[0].resources.pop();},a=>{a[0].resources[0]=a[0].resources[1];},a=>{a[0].resources[0].originalConsumption='99';},
    a=>{a[0].resources[0].effectiveConsumption='1.3';},a=>{a[0].resources[0].multiplier='NaN';}
  ]){
    f.raw.adjustments=structuredClone(initial);mutate(f.raw.adjustments);
    assert.throws(verify,/CURRENT_CALCULATION_DETAIL_MISMATCH/);
  }
  f.raw.adjustments=structuredClone(initial);assert.doesNotThrow(verify);
});
