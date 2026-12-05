import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectCoastalFeeSources,inspectPinned} from './coastal-fee-source-audit.mjs';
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
test('structural success remains non-adoptable and non-issuable',()=>{
  const r=inspectCoastalFeeSources(fixture());
  assert.equal(r.status,'STRUCTURE_OK');assert.equal(r.adoptionAllowed,false);assert.equal(r.calculationAllowed,false);assert.equal(r.issueAllowed,false);
  assert.equal(r.counts.rateCells,1);assert.equal(r.checks.missingOrNonDecimalRate,0);assert.ok(r.blockers.includes('G05_INDEPENDENT_GOLDEN'));
});
test('duplicate raw rate keys and missing values are explicit blockers',()=>{
  const f=fixture();f['费率单元.csv']+=rate+',p1,TEST,cat,test,,,,,0,x2,可发布\n';
  const r=inspectCoastalFeeSources(f);
  assert.equal(r.status,'STRUCTURE_BLOCKED');assert.equal(r.checks.duplicateRawRateCellKeys,1);assert.equal(r.checks.missingOrNonDecimalRate,1);
});
test('orphan and inconsistent code cannot silently bind',()=>{
  const f=fixture();f['费率单元.csv']=f['费率单元.csv'].replace(',p1,TEST,cat,',',p2,OTHER,unknown,');
  const r=inspectCoastalFeeSources(f);
  assert.equal(r.status,'STRUCTURE_BLOCKED');assert.equal(r.checks.orphanRateCells,1);assert.equal(r.checks.orphanCellCategories,1);assert.equal(r.checks.cellCodeMismatches,1);
});
test('cyclic parent and inactive budget link block the structural slice',()=>{
  const f=fixture();f['费用项.csv']=f['费用项.csv'].replace(',1,0,TEST,',',1,1,TEST,');
  f['依据关联.csv']=f['依据关联.csv'].replace(',1,1,可发布',',2,1,可发布');
  const r=inspectCoastalFeeSources(f);
  assert.equal(r.status,'STRUCTURE_BLOCKED');assert.equal(r.checks.cyclicFeeRows,1);assert.equal(r.checks.activeBudgetRateLinkCount,0);
});
test('incomplete file set and native directory rejected',()=>{
  const f=fixture();delete f['精度方案.csv'];
  assert.throws(()=>inspectCoastalFeeSources(f),/MISSING_SOURCE_FILE/);
  assert.throws(()=>inspectPinned('/wcp-no-authorized-source-directory'));
});

test('raw key diagnostics retain zero and report potential overlap without choosing a rate',()=>{
  const f=fixture();
  f['费率单元.csv']+=rate+',p1,TEST,cat,test,2,band-A,,,0,x2,可发布\n';
  const r=inspectCoastalFeeSources(f),d=r.candidateDiagnostics;
  assert.equal(r.status,'STRUCTURE_OK');
  assert.equal(d.rawIdentityGroups,1);
  assert.equal(d.rawKeyPotentialWildcardOverlapRows,1);
  assert.equal(d.rawKeyPotentialWildcardOverlapPairs,1);
  assert.equal(d.zeroRateRows,1);
  assert.equal(d.duplicateSourceIds,0);
  assert.equal(d.incompatibleReferencePercentage,0);
  assert.equal(d.invalidRawKeyShape,0);
  assert.equal(r.adoptionAllowed,false);
});
