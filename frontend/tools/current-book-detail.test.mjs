import test from 'node:test';
import assert from 'node:assert/strict';
import {readCurrentBookDetail as read} from '../src/currentBookDetail.ts';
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
