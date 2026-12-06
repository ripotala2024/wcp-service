import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseCsv, mapReference, importPinned } from './reference-import.mjs';

// Synthetic parser/mapping fixtures: deliberately NOT industry amounts or a source snapshot.
// Fixed source keys exercise the intentionally bounded adapter contract.
const L='CN-19Water-Coastal-SGJZ-DE', R='CN-19Water-Coastal-GLJK';
function fixture(){
  return {
    '定额库.csv': '库标识,工料机库标识,发布状态\n'+L+','+R+',可发布\n',
    '定额目录.csv':'库标识,定额编号,章节编号,定额名称,定额单位,定额基价,来源ID,发布状态\n'+L+',10248,fixture,"synthetic, quota\nname",100m²,5.00,59922,可发布\n',
    '工料机.csv':'工料机库标识,工料机编号,名称,单位,类型,基价,来源ID,发布状态\n'+R+',192000010001,synthetic labor,day,0,2,28781,可发布\n'+R+',192020109020,synthetic machine,shift,2,3,31493,可发布\n'+R+',192000019999,synthetic subtotal,unit,3,1,32094,可发布\n',
    '工料机类型.csv':'工料机库标识,类型编号,类型名称,来源ID,发布状态\n'+R+',0,fixture labor,1,可发布\n'+R+',2,fixture machine,2,可发布\n'+R+',3,fixture subtotal,3,可发布\n',
    '标准消耗.csv':'库标识,定额编号,工料机库标识,工料机编号,消耗量,仅计量,来源ID,发布状态\n'+L+',10248,'+R+',192000010001,1,0,317669,可发布\n'+L+',10248,'+R+',192020109020,1,0,317670,可发布\n'+L+',10248,'+R+',192000019999,5.00,0,317671,可发布\n'
  };
}
test('BOM, CRLF, escaped quotes and multiline CSV',()=>{
  assert.deepEqual(parseCsv('\uFEFFa,b\r\n"x,""y""\r\nz",2\r\n',['a','b']),[{a:'x,"y"\r\nz',b:'2'}]);
  assert.throws(()=>parseCsv('a,b\n"x,1',['a','b']),/UNCLOSED_CSV_QUOTE/);
  assert.throws(()=>parseCsv('a,b\n1,2,3',['a','b']),/INVALID_SOURCE_ROW_WIDTH/);
});
test('bounded mapping retains provenance, excludes subtotal, disables adoption and calculation',()=>{
  const out=mapReference(fixture());
  assert.equal(out.status,'REFERENCE_ONLY');
  assert.equal(out.adoptionAllowed,false);
  assert.equal(out.calculationAllowed,false);
  assert.equal(out.resources.length,2);
  assert.equal(out.excludedRows.length,1);
  assert.equal(out.excludedRows[0].reason,'BASE_PRICE_PSEUDO_ROW');
  assert.equal(out.excludedRows[0].reportedSubtotal,'5.00');
  assert.deepEqual(out.resources.map(x=>x.consumptionSource.sourceId),['317669','317670']);
  assert.deepEqual(out.resources.map(x=>x.resourceSource.sourceId),['28781','31493']);
  assert.equal(out.quota.name,'synthetic, quota\nname');
});
test('missing consumption fails with source ID and field; literal zero is not missing',()=>{
  const f=fixture();f['标准消耗.csv']=f['标准消耗.csv'].replace('192000010001,1,0','192000010001,,0');
  assert.throws(()=>mapReference(f),e=>e.code==='MISSING_DECIMAL'&&e.sourceRef.sourceId==='317669'&&e.field==='消耗量');
  f['标准消耗.csv']=f['标准消耗.csv'].replace('192000010001,,0','192000010001,0,0');
  assert.equal(mapReference(f).resources[0].consumptionPerBasis,'0');
});
test('missing row, duplicates, wrong library, type mismatch and missing price are rejected',()=>{
  let f=fixture();f['标准消耗.csv']=f['标准消耗.csv'].split('\n').filter(x=>!x.includes('317670')).join('\n');
  assert.throws(()=>mapReference(f),/MISSING_SOURCE_KEY/);
  f=fixture();f['标准消耗.csv']+=f['标准消耗.csv'].split('\n')[1]+'\n';assert.throws(()=>mapReference(f),/DUPLICATE_SOURCE_KEY/);
  f=fixture();f['标准消耗.csv']=f['标准消耗.csv'].replace(R+',192000010001','other,192000010001');assert.throws(()=>mapReference(f),/CONSUMPTION_RESOURCE_MISMATCH/);
  f=fixture();f['工料机.csv']=f['工料机.csv'].replace('day,0,2','day,3,2');assert.throws(()=>mapReference(f),/RESOURCE_TYPE_MISMATCH/);
  f=fixture();f['工料机.csv']=f['工料机.csv'].replace('day,0,2','day,0,');assert.throws(()=>mapReference(f),/MISSING_DECIMAL/);
});
test('native pinned import rejects unverified source bytes',()=>{
  const d=mkdtempSync(join(tmpdir(),'wcp-reference-test-'));
  try {writeFileSync(join(d,'定额库.csv'),fixture()['定额库.csv']);assert.throws(()=>importPinned(d),/SOURCE_BLOB_MISMATCH/);}
  finally {rmSync(d,{recursive:true,force:true});}
});
