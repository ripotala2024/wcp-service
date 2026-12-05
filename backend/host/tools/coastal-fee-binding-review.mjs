// Structural binding review of fixed coastal fee source. No formula evaluation or rule enablement.
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCsv,SOURCE_REVISION } from './reference-import.mjs';
import { inspectCoastalFeeSources,readPinnedCoastalInput } from './coastal-fee-source-audit.mjs';

const RULE='CN.19Water.Coastal.JJB';
const classify=(code,type,tokens,hasExpression,editable,recalc)=>{
  const tokenSet=new Set(tokens),self=tokenSet.has(code);
  const amountTokens=tokens.filter(t=>t!==code);
  const row=(treatment,reviewFlags,ordinarySupported=false)=>({treatment,reviewFlags,ordinaryReferenceArithmeticAvailable:ordinarySupported});
  // These are review categories grounded in the published source and ordinary
  // documented path, not a registry that can drive actual calculation.
  if(type==='-1'&&!hasExpression&&['DeRg','DeCl','DeJx','Rg','Cl','Jx'].includes(code))
    return row('RESOURCE_CATEGORY_VALUE',['VERIFY_DUAL_PRICE_RESOURCE_AND_ROUNDING'],true);
  if(type==='0'&&['JjDezj','Dezj'].includes(code)&&hasExpression&&!self)
    return row('CATEGORY_SUM',['VERIFY_AGGREGATE_AND_CALC_FLAG'],true);
  if(type==='0'&&code==='Qtzj'&&self)
    return row('CHILD_SUM_VS_SELF_RATE_EXPRESSION',['SELF_TOKEN_NOT_RECURSIVE_AMOUNT','PARENT_CHILD_AGGREGATE_POLICY'],true);
  if(type==='1'&&self&&amountTokens.includes('JjDezj'))
    return row('EXPLICIT_BASE_RATE_REFERENCE',['SELF_TOKEN_IS_RATE_CANDIDATE','BASE_TYPE_DISPATCH','SPECIAL_BASE_AND_RATE_BINDING'],true);
  if(type==='6'&&code==='Qygl'&&self)
    return row('MANAGEMENT_RATE_MULTIPLICATION_REVIEW',['SELF_TOKEN_IS_RATE_CANDIDATE','EXPRESSION_ALREADY_CONTAINS_RATE','PREVENT_DOUBLE_RATE_MULTIPLICATION','VERIFY_OLD_PATH'],true);
  if(type==='7'&&code==='Lr'&&hasExpression&&!self)
    return row('PROFIT_BASIS_ONLY',['RAW_EXPRESSION_IS_BASIS','EXPLICIT_RATE_REQUIRED','RECALCULATE_SCOPE'],true);
  if(type==='8'&&code==='Sj'&&hasExpression&&!self)
    return row('TAX_BASIS_ONLY',['RAW_EXPRESSION_IS_BASIS','EXPLICIT_RATE_REQUIRED','RECALCULATE_SCOPE'],true);
  if(type==='9'&&code==='SqJaf'&&hasExpression&&!self)
    return row('MARKET_PLUS_FEES',['VERIFY_PRETAX_SCOPE_AND_RECALC'],true);
  if(type==='0'&&code==='Gf'&&hasExpression&&!self)
    return row('REGULATORY_CHILD_SUM',['VERIFY_MANUAL_OVERRIDE_AND_RECALC'],true);
  if(type===''&&!hasExpression&&editable==='1'&&['Qtgf','Zxsf'].includes(code))
    return row('EXPLICIT_MANUAL_OR_APPLICABLE_RULE',['MISSING_IS_NOT_ZERO','VERIFY_SCOPE'],true);
  if(type===''&&!hasExpression&&code==='SheBeif')
    return row('EQUIPMENT_OUTSIDE_ORDINARY_SCOPE',['NO_IMPLICIT_ZERO_OR_ACTIVATION'],false);
  if(type==='0'&&code==='Jadj'&&hasExpression&&!self)
    return row('FINAL_AGGREGATE_REVIEW',['VERIFY_EQUIPMENT_SPECIAL_AND_RECALC'],true);
  return row('UNCLASSIFIED_BLOCKED',['EXPERT_BINDING_REQUIRED'],false);
};
export function reviewBindings(input){
  const audit=inspectCoastalFeeSources(input);
  if(audit.status!=='STRUCTURE_OK')throw new Error('RATE_SOURCE_STRUCTURE_BLOCKED');
  const rows=parseCsv(input['费用项.csv'],['依据标识','费用标识','费用代号','基数类型','表达式','是否可编辑','重算顺序','发布状态'])
    .filter(r=>r['依据标识']===RULE);
  const seen=new Set(),entries=[];
  for(const r of rows){
    const code=r['费用代号'],type=r['基数类型'],expression=r['表达式'],hasExpression=expression!=='';
    if(!code||seen.has(code))throw new Error('DUPLICATE_FEE_REVIEW_ID');
    seen.add(code);
    // This checks only the narrow lexical shape. Actual parsing and typed engine
    // execution are separate and no raw source expression is included in output.
    const tokens=[...new Set(expression.match(/[A-Za-z][A-Za-z0-9_]*/g)??[])].sort();
    const lexicalAllowed=!hasExpression||/^[A-Za-z0-9_+*() \t-]+$/.test(expression);
    const classification=classify(code,type,tokens,hasExpression,r['是否可编辑'],r['重算顺序']);
    entries.push({sourceFeeId:r['费用标识'],feeCode:code,baseType:type,hasExpression,lexicalAllowed,
      selfToken:tokens.includes(code),recalculateOrder:r['重算顺序'],...classification,approval:'REVIEW_REQUIRED'});
  }
  const treatments=Object.fromEntries([...new Set(entries.map(e=>e.treatment))].sort().map(t=>[t,entries.filter(e=>e.treatment===t).length]));
  return {mode:'BINDING_REVIEW_ONLY',calculationAllowed:false,adoptionAllowed:false,issueAllowed:false,
    profile:RULE,counts:{feeRows:entries.length,expressions:entries.filter(e=>e.hasExpression).length,
      lexicalOutliers:entries.filter(e=>!e.lexicalAllowed).length,selfTokenRows:entries.filter(e=>e.selfToken).length,
      unclassifiedRows:entries.filter(e=>e.treatment==='UNCLASSIFIED_BLOCKED').length,
      ordinaryReferenceArithmeticAvailable:entries.filter(e=>e.ordinaryReferenceArithmeticAvailable).length,
      recalculateRows:entries.filter(e=>e.recalculateOrder!=='').length},
    treatments,entries};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    if(process.argv.length!==3)throw new Error('AUTHORIZED_DIRECTORY_REQUIRED');
    const result=reviewBindings(readPinnedCoastalInput(process.argv[2]));
    console.log(JSON.stringify({...result,sourceRevision:SOURCE_REVISION},null,2));
    if(result.counts.unclassifiedRows||result.counts.lexicalOutliers)process.exitCode=1;
  }catch(error){
    console.error(JSON.stringify({mode:'BINDING_REVIEW_ONLY',status:'BLOCKED',code:/^[A-Z_]+$/.test(error.message??'')?error.message:'BINDING_REVIEW_FAILED'}));process.exitCode=1;
  }
}
