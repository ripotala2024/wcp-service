// Offline read-only structural inventory of fixed published rule assets.
// No rule evaluation, DB write, automatic adoption, or approval.
import { lstatSync,readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join,resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {parseCsv,SOURCE_REVISION} from './reference-import.mjs';

export const COASTAL_FEE_SOURCE=Object.freeze({
  '计价依据.csv':{bytes:255,sha:'87a345c9f5ce0efa876dff5fbc7397b583dd7eb9'},
  '依据关联.csv':{bytes:3179,sha:'60282d25edec21222a4e281f744d346c4bb3be23'},
  '费用项.csv':{bytes:9426,sha:'9bafefab7df33259a04827e19f9a5588c8c9e065'},
  '费率标准.csv':{bytes:314,sha:'249103100db017229f42a4f629eeef483c39dee9'},
  '费率项目.csv':{bytes:3664,sha:'01bcbf2bb804858d1453d476de651756e3852665'},
  '费率条件组.csv':{bytes:1576,sha:'e7753493ee28258cfa446ef9c25ee6df27935477'},
  '费率单元.csv':{bytes:226197,sha:'54b94c5eee21548764d7f855d48d583d56a5116e'},
  '工程类别.csv':{bytes:8034,sha:'220cea516d3573e428bda22e2a413788009c9a1b'},
  '计算精度默认.csv':{bytes:266,sha:'49afd13e4f3561bc47de08b816eedcfe6137bdf2'},
  '工料机精度.csv':{bytes:822,sha:'7e1d7c5375705a8f02e54d8450f0a0abb5d52501'},
  '精度方案.csv':{bytes:88,sha:'b7239e9a6861011d6eade4fec7c9eb275ef506a7'}
});

const SCHEMA={
  '计价依据.csv':['依据标识','发布状态'],
  '依据关联.csv':['依据标识','关联类型','关联标识','计价阶段','首期启用','发布状态'],
  '费用项.csv':['依据标识','费用标识','上级费用标识','费用代号','表达式','基数类型','是否计算','是否可编辑','重算顺序','来源ID','发布状态'],
  '费率标准.csv':['费率标准标识','发布状态'],
  '费率项目.csv':['费率标准标识','项目标识','上级项目标识','费用代号','是否叶子','是否有条件','来源ID','发布状态'],
  '费率条件组.csv':['费率标准标识','费率项目标识','费用代号','条件代号','条件值','是否默认','来源ID','发布状态'],
  '费率单元.csv':['费率标准标识','费率项目标识','费用代号','工程类别','费率名称','费率','工程等级或距离','所在地','其他条件','是否默认','来源ID','发布状态'],
  '工程类别.csv':['费率标准标识','类别标识','上级类别标识','发布状态'],
  '计算精度默认.csv':['精度项编号','默认位数','编辑与计算位数','显示位数','精度方案','发布状态'],
  '工料机精度.csv':['工料机库标识','工料机类型','单价精度','消耗量精度','发布状态'],
  '精度方案.csv':['方案编号','是否默认','发布状态']
};
const RULE='CN.19Water.Coastal.JJB',RATE='CN-19Water-Coastal-FL';
function key(r,fields){return JSON.stringify(fields.map(k=>r[k]));}
function duplicates(rows,fields){return rows.length-new Set(rows.map(r=>key(r,fields))).size;}
function group(rows,field){
  const m=new Map();for(const row of rows){const k=row[field]||'(blank)';m.set(k,(m.get(k)??0)+1);}
  return Object.fromEntries([...m].sort(([a],[b])=>a<b?-1:a>b?1:0));
}
function missingRef(rows,field,parents,id){
  const known=new Set(parents.map(r=>r[id]));
  return rows.filter(r=>!known.has(r[field])).length;
}
function hierarchy(rows,id,parent){
  const known=new Map(rows.map(r=>[r[id],r[parent]]));
  let missing=0,cyclic=0;
  for(const row of rows){
    let next=row[parent];const path=new Set([row[id]]);
    while(next!==''&&next!=='0'){
      if(path.has(next)){cyclic++;break;}
      if(!known.has(next)){missing++;break;}
      path.add(next);next=known.get(next);
    }
  }
  return {missingAncestors:missing,cyclicRows:cyclic,roots:rows.filter(r=>r[parent]===''||r[parent]==='0').length};
}
// Diagnostic scope is the existing raw keys, not every possible engineering context.
function candidateDiagnostics(cells,fees,projects){
  const identities=['费率标准标识','费率项目标识','费用代号','工程类别','费率名称'];
  const dimensions=['工程等级或距离','所在地','其他条件'];
  const groups=new Map();
  for(const row of cells){const k=key(row,identities);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(row);}
  let overlapRows=0,overlapPairs=0;
  for(const row of cells){
    const others=groups.get(key(row,identities)).filter(v=>v!==row&&dimensions.some(k=>v[k]!==row[k])&&
      dimensions.every(k=>v[k]===row[k]||v[k]===''));
    if(others.length){overlapRows++;overlapPairs+=others.length;}
  }
  return {rawIdentityGroups:groups.size,rawKeyPotentialWildcardOverlapRows:overlapRows,rawKeyPotentialWildcardOverlapPairs:overlapPairs,
    zeroRateRows:cells.filter(r=>/^0(?:\.0+)?$/.test(r['费率'])).length,
    duplicateSourceIds:duplicates(cells,['来源ID']),
    incompatibleReferencePercentage:cells.filter(r=>!/^(0|[1-9][0-9]{0,15})(\.[0-9]{1,8})?$/.test(r['费率'])).length,
    invalidRawKeyShape:cells.filter(r=>[...identities,...dimensions,'来源ID'].some(k=>
      r[k].trim()!==r[k]||r[k].length>128||/[\x00-\x1f\x7f-\x9f]/.test(r[k])||
      (!dimensions.includes(k)&&r[k]===''))).length,
    feeRowsWithExpression:fees.filter(r=>r['表达式']!=='').length,
    feeCodesAlsoUsedByRateProject:fees.filter(r=>projects.some(p=>p['费用代号']===r['费用代号'])).length};
}
export function inspectCoastalFeeSources(input){
  const data=Object.fromEntries(Object.entries(SCHEMA).map(([file,fields])=>[file,parseCsv(input[file],fields)]));
  const profile=data['计价依据.csv'].filter(r=>r['依据标识']===RULE);
  const standards=data['费率标准.csv'].filter(r=>r['费率标准标识']===RATE);
  const relations=data['依据关联.csv'].filter(r=>r['依据标识']===RULE&&r['计价阶段'].split(',').includes('1'));
  const linked=relations.filter(r=>r['关联类型']==='3'&&r['关联标识']===RATE&&r['首期启用']==='1'&&r['发布状态']==='可发布');
  const fees=data['费用项.csv'].filter(r=>r['依据标识']===RULE);
  const projects=data['费率项目.csv'].filter(r=>r['费率标准标识']===RATE);
  const conditions=data['费率条件组.csv'].filter(r=>r['费率标准标识']===RATE);
  const cells=data['费率单元.csv'].filter(r=>r['费率标准标识']===RATE);
  const categories=data['工程类别.csv'].filter(r=>r['费率标准标识']===RATE);
  const types=new Map(projects.map(r=>[r['项目标识'],r['费用代号']]));
  const feesTree=hierarchy(fees,'费用标识','上级费用标识');
  const rateTree=hierarchy(projects,'项目标识','上级项目标识');
  const categoryTree=hierarchy(categories,'类别标识','上级类别标识');
  const checks={
    profileCount:profile.length,standardCount:standards.length,activeBudgetRateLinkCount:linked.length,
    duplicateFeeIds:duplicates(fees,['费用标识']),duplicateFeeCodes:duplicates(fees,['费用代号']),
    duplicateRateProjectIds:duplicates(projects,['项目标识']),duplicateRateProjectCodes:duplicates(projects,['费用代号']),
    duplicateCategoryIds:duplicates(categories,['类别标识']),
    duplicateRawRateCellKeys:duplicates(cells,['费率项目标识','工程类别','费率名称','工程等级或距离','所在地','其他条件']),
    missingFeeAncestors:feesTree.missingAncestors,cyclicFeeRows:feesTree.cyclicRows,
    missingRateAncestors:rateTree.missingAncestors,cyclicRateRows:rateTree.cyclicRows,
    missingCategoryAncestors:categoryTree.missingAncestors,cyclicCategoryRows:categoryTree.cyclicRows,
    orphanConditions:missingRef(conditions,'费率项目标识',projects,'项目标识'),
    orphanRateCells:missingRef(cells,'费率项目标识',projects,'项目标识'),
    orphanCellCategories:missingRef(cells,'工程类别',categories,'类别标识'),
    conditionCodeMismatches:conditions.filter(r=>types.get(r['费率项目标识'])!==r['费用代号']).length,
    cellCodeMismatches:cells.filter(r=>types.get(r['费率项目标识'])!==r['费用代号']).length,
    missingOrNonDecimalRate:cells.filter(r=>!/^-?\d+(?:\.\d+)?$/.test(r['费率'])).length,
    nonPublishableSelectedRows:[...profile,...standards,...fees,...projects,...conditions,...cells,...categories].filter(r=>r['发布状态']!=='可发布').length
  };
  const structuralOk=profile.length===1&&standards.length===1&&linked.length===1&&fees.length>0&&projects.length>0&&cells.length>0&&categories.length>0&&
    Object.entries(checks).filter(([k])=>!['profileCount','standardCount','activeBudgetRateLinkCount'].includes(k)).every(([,v])=>v===0);
  return {
    mode:'STRUCTURE_ONLY',status:structuralOk?'STRUCTURE_OK':'STRUCTURE_BLOCKED',adoptionAllowed:false,calculationAllowed:false,issueAllowed:false,
    profile:RULE,stage:'BUDGET',rateStandard:RATE,
    counts:{feeRows:fees.length,rateProjects:projects.length,conditionRows:conditions.length,rateCells:cells.length,categories:categories.length,
      feeRoots:feesTree.roots,rateRoots:rateTree.roots,categoryRoots:categoryTree.roots},
    checks,baseTypes:group(fees,'基数类型'),conditionDimensions:group(conditions,'条件代号'),
    candidateDiagnostics:candidateDiagnostics(cells,fees,projects),
    populatedCellDimensions:Object.fromEntries(['工程类别','费率名称','工程等级或距离','所在地','其他条件'].map(k=>[k,cells.filter(r=>r[k]!=='').length])),
    precisionRowCounts:Object.fromEntries(['计算精度默认.csv','工料机精度.csv','精度方案.csv'].map(k=>[k,data[k].length])),
    // No inference of applicability or semantics from structural links.
    blockers:['RULE_BINDINGS_AND_EXPRESSION_SAFETY','RATE_SELECTION_AND_BOUNDARY_POLICY','G05_INDEPENDENT_GOLDEN','REPORT_TEMPLATE_AND_ROUNDING_RECONCILIATION','AUTHORIZED_NATIVE_SOURCE_ROUNDTRIP']
  };
}

export function readPinnedCoastalInput(directory){
  const input={};
  for(const [file,expected] of Object.entries(COASTAL_FEE_SOURCE)){
    const path=join(directory,file);const stat=lstatSync(path);
    if(!stat.isFile()||stat.size!==expected.bytes)throw new Error('SOURCE_SIZE_OR_TYPE_MISMATCH');
    const bytes=readFileSync(path);
    const hash=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
    if(hash!==expected.sha)throw new Error('SOURCE_BLOB_MISMATCH');
    input[file]=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  }
  return input;
}
export function inspectPinned(directory){
  return {...inspectCoastalFeeSources(readPinnedCoastalInput(directory)),sourceRevision:SOURCE_REVISION,sourceBlobs:COASTAL_FEE_SOURCE};
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    if(process.argv.length!==3)throw new Error('AUTHORIZED_DIRECTORY_REQUIRED');
    const result=inspectPinned(process.argv[2]);
    // Only fixed identifiers, hashes, counts and categories; no source rates or formula text.
    console.log(JSON.stringify(result,null,2));
    if(result.status!=='STRUCTURE_OK')process.exitCode=1;
  }catch(error){
    console.error(JSON.stringify({mode:'STRUCTURE_ONLY',status:'STRUCTURE_BLOCKED',adoptionAllowed:false,calculationAllowed:false,issueAllowed:false,
      code:/^[A-Z_]+$/.test(error.message??'')?error.message:'SOURCE_AUDIT_FAILED'}));
    process.exitCode=1;
  }
}
