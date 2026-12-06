import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,symlinkSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {inspectCoastalCatalog as inspect,readCatalogSourceFile as read} from './coastal-catalog-source-audit.mjs';
const L='CN-19Water-Coastal-SGJZ-DE',R='CN-19Water-Coastal-GLJK',P='可发布';
const csv=(header,rows)=>[header,...rows].map(row=>row.map(v=>'"'+v.replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n';
function fixture(){
  return {
    '定额库.csv':csv(['库标识','库名称','工料机库标识','发布状态'],[[L,'author library',R,P]]),
    '工料机库.csv':csv(['工料机库标识','库名称','发布状态'],[[R,'author resources',P]]),
    '定额章节.csv':csv(['库标识','章节编号','上级章节编号','章节名称','来源ID','发布状态'],[[L,'C','0','author root','ch1',P],[L,'D','C','author child','ch2',P]]),
    '定额目录.csv':csv(['库标识','定额编号','章节编号','定额名称','定额单位','定额基价','来源ID','发布状态'],[[L,'Q','D','author quota','100m2','0','q1',P]]),
    '工料机类型.csv':csv(['工料机库标识','类型编号','上级类型编号','类型名称','来源ID','发布状态'],[[R,'0','','ordinary fixture type','t1',P],[R,'3','','pseudo fixture type','t2',P],[R,'9','','other fixture type','t3',P]]),
    '工料机.csv':csv(['工料机库标识','工料机编号','名称','单位','类型','基价','来源ID','发布状态'],[[R,'A','author ordinary','day','0','0','r1',P],[R,'B','author pseudo','','3','','r2',P],[R,'X','author other','','9','','r3',P]]),
    '标准消耗.csv':csv(['库标识','定额编号','工料机库标识','工料机编号','消耗量','仅计量','来源ID','发布状态'],[[L,'Q',R,'A','0','0','c1',P],[L,'Q',R,'B','0','0','c2',P],[L,'Q',R,'X','1','1','c3',P]])
  };
}
test('full raw catalog scope, explicit zero, excluded pseudo and nonordinary rows',()=>{
  const v=inspect(fixture());
  assert.equal(v.status,'STRUCTURE_OK');assert.equal(v.ordinaryRequiredValueIssues,0);
  assert.equal(v.counts.ordinaryPriceBearingRows,1);assert.equal(v.diagnostics.ordinaryConsumption.zero,1);
  assert.equal(v.diagnostics.referencedOrdinaryBasePrice.zero,1);assert.equal(v.diagnostics.basePseudoRows,1);
  assert.equal(v.diagnostics.measurementOnlyRows,1);assert.equal(v.diagnostics.otherOrUnresolvedResourceTypeRows,1);
  assert.equal(v.adoptionAllowed,false);assert.equal(v.calculationAllowed,false);assert.equal(v.issueAllowed,false);
  assert.equal(v.reviewRequired,true);assert.ok(!JSON.stringify(v).includes('author ordinary'));
});
test('missing and invalid ordinary values are separate from actual zero',()=>{
  const f=fixture();
  f['标准消耗.csv']=f['标准消耗.csv'].replace('"A","0","0","c1"','"A","","0","c1"');
  f['工料机.csv']=f['工料机.csv'].replace('"day","0","0","r1"','"day","0","1e2","r1"');
  const v=inspect(f);
  assert.equal(v.status,'STRUCTURE_OK');assert.equal(v.diagnostics.ordinaryConsumption.missing,1);
  assert.equal(v.diagnostics.referencedOrdinaryBasePrice.invalid,1);assert.equal(v.ordinaryRequiredValueIssues,2);
  assert.equal(v.diagnostics.ordinaryConsumption.zero,0);
});
test('cycles, missing ancestors, duplicate keys, cross-library and unavailable parents are not accepted',()=>{
  for(const change of [
    f=>{f['定额章节.csv']=f['定额章节.csv'].replace('"C","0"','"C","D"');},
    f=>{f['定额章节.csv']=f['定额章节.csv'].replace('"D","C"','"D","missing"');},
    f=>{f['定额目录.csv']+=f['定额目录.csv'].split('\r\n')[1]+'\r\n';},
    f=>{f['标准消耗.csv']=f['标准消耗.csv'].replace('"'+R+'","A"','"other-library","A"');},
    f=>{f['标准消耗.csv']=f['标准消耗.csv'].replace('"A","0","0","c1"','"unknown","0","0","c1"');},
    f=>{f['定额目录.csv']=f['定额目录.csv'].replace('"q1","可发布"','"q1","保留"');}
  ]){const f=fixture();change(f);assert.equal(inspect(f).status,'STRUCTURE_BLOCKED');}
});
test('fixed raw file guard checks Git blob NUL prefix, exact bytes, type and digest',()=>{
  const dir=mkdtempSync(join(tmpdir(),'wcp-catalog-test-'));
  try{
    const path=join(dir,'file.csv'),bytes=Buffer.from('\uFEFFa,b\r\n0,1\r\n','utf8');
    const pin={bytes:bytes.length,sha:createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex')};
    writeFileSync(path,bytes);
    assert.equal(read(path,pin),'a,b\r\n0,1\r\n');
    assert.throws(()=>read(path,{...pin,sha:'0'.repeat(40)}),/SOURCE_BLOB_MISMATCH/);
    assert.throws(()=>read(path,{...pin,bytes:bytes.length+1}),/SOURCE_SIZE_OR_TYPE_MISMATCH/);
    const link=join(dir,'link.csv');symlinkSync(path,link);
    assert.throws(()=>read(link,pin),/SOURCE_SIZE_OR_TYPE_MISMATCH/);
    assert.throws(()=>read(dir,pin),/SOURCE_SIZE_OR_TYPE_MISMATCH/);
  }finally{rmSync(dir,{recursive:true,force:true});}
});
