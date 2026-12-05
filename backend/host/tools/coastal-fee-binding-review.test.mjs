import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewBindings} from './coastal-fee-binding-review.mjs';
const rule='CN.19Water.Coastal.JJB',rate='CN-19Water-Coastal-FL';
function fixture(){return {
  '计价依据.csv':'依据标识,发布状态\n'+rule+',可发布\n',
  '依据关联.csv':'依据标识,关联类型,关联标识,计价阶段,首期启用,发布状态\n'+rule+',3,'+rate+',1,1,可发布\n',
  '费用项.csv':'依据标识,费用标识,上级费用标识,费用代号,表达式,基数类型,是否计算,是否可编辑,重算顺序,来源ID,发布状态\n'+rule+',1,0,TEST,,1,1,0,,f1,可发布\n',
  '费率标准.csv':'费率标准标识,发布状态\n'+rate+',可发布\n',
  '费率项目.csv':'费率标准标识,项目标识,上级项目标识,费用代号,是否叶子,是否有条件,来源ID,发布状态\n'+rate+',p1,,TEST,1,1,r1,可发布\n',
  '费率条件组.csv':'费率标准标识,费率项目标识,费用代号,条件代号,条件值,是否默认,来源ID,发布状态\n'+rate+',p1,TEST,FeeRateName,test,0,c1,可发布\n',
  '费率单元.csv':'费率标准标识,费率项目标识,费用代号,工程类别,费率名称,费率,工程等级或距离,所在地,其他条件,是否默认,来源ID,发布状态\n'+rate+',p1,TEST,cat,test,0,,,,0,x1,可发布\n',
  '工程类别.csv':'费率标准标识,类别标识,上级类别标识,发布状态\n'+rate+',cat,,可发布\n',
  '计算精度默认.csv':'精度项编号,默认位数,编辑与计算位数,显示位数,精度方案,发布状态\n1,2,2,2,1,可发布\n',
  '工料机精度.csv':'工料机库标识,工料机类型,单价精度,消耗量精度,发布状态\nTEST,0,2,2,可发布\n',
  '精度方案.csv':'方案编号,是否默认,发布状态\n1,1,可发布\n'
}}

function reviewRows(rows){
  const f=fixture();
  const header=f['费用项.csv'].split('\n')[0]+'\n';
  f['费用项.csv']=header+rows.map((r,n)=>[rule,String(n+1),'0',r[0],r[2],r[1],'1',r[3]??'0',r[4]??'',String(n+1),'可发布'].join(',')).join('\n')+'\n';
  return reviewBindings(f);
}
test('self-token and basis-only rules are classified, never activated',()=>{
  const r=reviewRows([['Qtzj','0','JjDezj*Qtzj'],['Qygl','6','(JjDezj+Qtzj)*Qygl'],
    ['Lr','7','JjDezj+Qtzj+Qygl'],['Sj','8','Dezj+Qtzj','0','3'],['Qtgf','','','1'],['SheBeif','','']]);
  assert.equal(r.calculationAllowed,false);assert.equal(r.adoptionAllowed,false);assert.equal(r.issueAllowed,false);
  assert.equal(r.counts.selfTokenRows,2);assert.equal(r.counts.unclassifiedRows,0);
  assert.ok(r.entries[0].reviewFlags.includes('PARENT_CHILD_AGGREGATE_POLICY'));
  assert.ok(r.entries[1].reviewFlags.includes('PREVENT_DOUBLE_RATE_MULTIPLICATION'));
  assert.ok(r.entries[2].reviewFlags.includes('EXPLICIT_RATE_REQUIRED'));
  assert.equal(r.entries[5].ordinaryReferenceArithmeticAvailable,false);
  assert.ok(r.entries.every(e=>e.approval==='REVIEW_REQUIRED'&&!Object.hasOwn(e,'expression')));
});
test('unknown type and unexpected lexical shape remain blocked',()=>{
  const r=reviewRows([['TEST','99','RANDOM()'],['OTHER','99','x/2']]);
  assert.equal(r.counts.unclassifiedRows,2);
  assert.equal(r.counts.lexicalOutliers,1);
  assert.equal(r.calculationAllowed,false);
});
