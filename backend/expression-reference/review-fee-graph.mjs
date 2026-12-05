// Compile-only review of the complete fixed fee definition scope. No inferred
// approval or fee calculation. All real data stays in the authorized local process.
import {createHash} from 'node:crypto';
import {lstatSync,readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {parseCsv,SOURCE_REVISION} from '../host/tools/reference-import.mjs';
import {readPinnedCoastalInput,inspectCoastalFeeSources,COASTAL_FEE_SOURCE} from '../host/tools/coastal-fee-source-audit.mjs';
import {prepare as prepareBindings} from './review-bindings.mjs';

const SCHEMA='WCP-FEE-GRAPH-1',MAX_FILE=256*1024;
const FIXED=Object.freeze({revision:SOURCE_REVISION,profile:'CN.19Water.Coastal.JJB',
  blob:COASTAL_FEE_SOURCE['费用项.csv'].sha,feeCount:26,expressionCount:17});
const FLAGS={adoptionAllowed:false,calculationAllowed:false,issueAllowed:false,industryAcceptance:false};
const SYMBOL=/^[A-Za-z][A-Za-z0-9_]{0,63}$/;
const REF=/^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,127}$/;
const ID=/^[0-9]{1,18}$/;
const TREE_ID=/^[0-9]{1,18}(?:\.[0-9]{1,18}){0,8}$/;
const SHA=/^[0-9a-f]{64}$/;
const ROLES=new Set(['BASE_AMOUNT','MARKET_AMOUNT','FEE_AMOUNT','RATE_RATIO']);
const BASE_TYPES=new Set(['','-1','0','1','6','7','8','9']);
const COMPUTED=new Set(['DIRECT_FORMULA','TREE_SUM','MANUAL_AMOUNT','RATE_ON_BASIS']);

function require(ok,code){if(!ok)throw new Error(code);}
function sha(s){return createHash('sha256').update(s).digest('hex');}
function valid(s,re){return typeof s==='string'&&re.test(s)&&!s.includes('\r')&&!s.includes('\n');}
function rowIdentity(r){return [r.id,r.rowSha256,r.feeId,r.parentFeeId,r.feeCode,r.baseType,r.calculate,r.editable,r.recalc];}
function header(ctx){return [SCHEMA,ctx.revision,ctx.profile,ctx.blob];}
function root(parent){return parent===''||parent==='0';}
function lines(text){
  require(typeof text==='string'&&Buffer.byteLength(text,'utf8')<=MAX_FILE,'GRAPH_MANIFEST_BUDGET');
  const out=text.replace(/\r\n/g,'\n').split('\n');
  if(out.at(-1)==='')out.pop();
  require(out.length>0&&out.length<=193&&out.every(v=>v.length>0&&v.length<=16384&&!v.includes('\r')),'GRAPH_MANIFEST_FORMAT');
  return out.map(v=>v.split('\t'));
}
export function rowsFromFeeSource(csv,ctx){
  const fields=['依据标识','费用标识','上级费用标识','费用代号','表达式','基数类型','是否计算','是否可编辑','重算顺序','来源ID','发布状态'];
  const selected=parseCsv(csv,fields).filter(r=>r['依据标识']===ctx.profile);
  require(selected.length===ctx.feeCount&&selected.length>0&&selected.length<=64,'GRAPH_SOURCE_ROW_COUNT');
  const ids=new Set(),codes=new Set(),feeIds=new Set();
  const rows=selected.map(r=>{
    const row={id:r['来源ID'],feeId:r['费用标识'],parentFeeId:r['上级费用标识'],feeCode:r['费用代号'],
      baseType:r['基数类型'],calculate:r['是否计算'],editable:r['是否可编辑'],recalc:r['重算顺序'],
      expression:r['表达式'],expressionSha256:sha(r['表达式']),rowSha256:sha(JSON.stringify(fields.map(f=>r[f])))};
    require(valid(row.id,ID)&&valid(row.feeId,TREE_ID)&&(row.feeId!=='0'||root(row.parentFeeId))&&
      (root(row.parentFeeId)||valid(row.parentFeeId,TREE_ID))&&valid(row.feeCode,SYMBOL)&&BASE_TYPES.has(row.baseType)
      &&/^[01]$/.test(row.calculate)&&/^[01]$/.test(row.editable)&&/^(?:[0-9]{1,9})?$/.test(row.recalc)
      &&row.expression.length<=1024&&r['发布状态']==='可发布'&&!ids.has(row.id)&&!codes.has(row.feeCode)&&!feeIds.has(row.feeId),
      'GRAPH_SOURCE_ROW_IDENTITY');
    ids.add(row.id);codes.add(row.feeCode);feeIds.add(row.feeId);return row;
  });
  const known=new Map(rows.map(r=>[r.feeId,r]));
  for(const row of rows){
    const seen=new Set([row.feeId]);let parent=row.parentFeeId;
    while(!root(parent)){
      require(known.has(parent)&&!seen.has(parent),'GRAPH_SOURCE_TREE_INVALID');
      seen.add(parent);parent=known.get(parent).parentFeeId;
    }
  }
  require(rows.filter(r=>r.expression!=='').length===ctx.expressionCount,'GRAPH_SOURCE_EXPRESSION_COUNT');
  return rows.sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
}
export function template(rows,ctx){
  // All graph rows, including empty-expression and tree nodes, are pending.
  return [[...header(ctx),'-','-','-'],...rows.map(r=>['FEE',...rowIdentity(r),'UNREVIEWED','-','-','-'])]
    .map(v=>v.join('\t')).join('\n')+'\n';
}
function amountPolicy(s){
  require(s==='EXACT'||/^ROUND:[0-8]:(HALF_UP|HALF_EVEN|DOWN|UP)$/.test(s),'GRAPH_AMOUNT_POLICY_REQUIRED');
}
function slotFields(tail){
  require(tail.length>=1&&/^[1-9][0-9]?$/.test(tail[0]),'GRAPH_SLOT_COUNT');
  const n=Number(tail[0]);
  require(n<=64&&tail.length===1+3*n,'GRAPH_SLOT_COUNT');
  const names=new Set(),ids=new Set();
  for(let i=1;i<tail.length;i+=3){
    const [name,id,role]=tail.slice(i,i+3);
    require(valid(name,SYMBOL)&&valid(id,SYMBOL)&&ROLES.has(role)&&!names.has(name)&&!ids.has(id),'GRAPH_SLOT_DECLARATION');
    names.add(name);ids.add(id);
  }
  return tail;
}
function encodedExpression(text,slots){
  require(typeof text==='string'&&text.length>0&&text.length<=1024&&!text.includes('\r')&&!text.includes('\n')&&!text.includes('\t'),'GRAPH_BASIS_TEXT');
  return [sha(text),Buffer.from(text,'utf8').toString('base64'),...slotFields(slots)];
}

export function prepareGraph(rows,graphText,bindingText,ctx){
  const manifest=lines(graphText),h=manifest.shift();
  require(h.length===7&&header(ctx).every((v,i)=>h[i]===v),'GRAPH_MANIFEST_SOURCE_MISMATCH');
  const [bindingHash,scopeReview,precisionVersion]=h.slice(4);
  require(bindingHash==='-'||bindingHash===sha(bindingText),'GRAPH_BINDING_MANIFEST_MISMATCH');
  const expressionRows=rows.filter(r=>r.expression!=='');
  const reviewed=prepareBindings(expressionRows,bindingText,{...ctx,expectedCount:ctx.expressionCount});
  const known=new Map(rows.map(r=>[r.id,r])),specs=new Map(),declared=new Map(),outputs=new Set();
  let unreviewed=0,excluded=0,external=0,computed=0;
  for(const cols of manifest){
    if(cols[0]==='INPUT'){
      require(cols.length===4&&specs.size<128&&valid(cols[1],SYMBOL)&&ROLES.has(cols[2])
        &&valid(cols[3],REF)&&!specs.has(cols[1]),'GRAPH_INPUT_DECLARATION');
      specs.set(cols[1],{role:cols[2],ref:cols[3]});continue;
    }
    require(cols[0]==='FEE'&&cols.length>=14,'GRAPH_MANIFEST_ROW_FORMAT');
    const row=known.get(cols[1]);
    require(row&&!declared.has(row.id)&&rowIdentity(row).every((v,i)=>cols[i+1]===v),'GRAPH_MANIFEST_ROW_IDENTITY');
    const [op,output,review,policy,...args]=cols.slice(10);
    const d={row,op,output,review,policy,args};declared.set(row.id,d);
    if(op==='UNREVIEWED'){
      require(output==='-'&&review==='-'&&policy==='-'&&args.length===0,'GRAPH_UNREVIEWED_HAS_PLAN');
      unreviewed++;continue;
    }
    require(review!=='-'&&valid(review,REF),'GRAPH_ROW_REVIEW_REQUIRED');
    if(op==='EXCLUDED'){
      require(output==='-'&&policy==='-'&&args.length===0,'GRAPH_EXCLUDED_HAS_PLAN');
      excluded++;continue;
    }
    require(valid(output,SYMBOL)&&!outputs.has(output),'GRAPH_OUTPUT_IDENTITY');
    outputs.add(output);
    if(op==='EXTERNAL_VALUE'){
      require(policy==='-'&&args.length===0,'GRAPH_EXTERNAL_HAS_OPERATION');external++;continue;
    }
    require(COMPUTED.has(op),'GRAPH_DISPOSITION');
    amountPolicy(policy);computed++;
  }
  require(declared.size===rows.length,'GRAPH_MANIFEST_ROW_COUNT');
  const counts={sourceRows:rows.length,sourceExpressions:expressionRows.length,unreviewed,excluded,external,computed,
    expressionUnreviewed:reviewed.counts.unreviewed,externalInputs:specs.size};
  if(unreviewed||reviewed.counts.unreviewed)
    return {status:'PENDING_GRAPH_REVIEW',counts,payload:null};
  require(bindingHash!=='-'&&valid(bindingHash,SHA)&&valid(scopeReview,REF)&&valid(precisionVersion,REF),'GRAPH_SCOPE_REVIEW_REQUIRED');
  require(computed>0,'GRAPH_NO_COMPUTED_NODES');

  const nodes=[];
  for(const d of declared.values()){
    const {row,op,output,review,policy,args}=d;
    const bindingReview=reviewed.reviewedRows.get(row.id);
    if(row.expression!=='')
      require(bindingReview&&bindingReview.state===(op==='DIRECT_FORMULA'?'REFERENCE_COMPILE':'NOT_DIRECT_EXPRESSION'),
        'GRAPH_EXPRESSION_DISPOSITION_MISMATCH');
    else require(op!=='DIRECT_FORMULA','GRAPH_DIRECT_FORMULA_MISSING');
    if(op==='EXCLUDED')continue;
    if(op==='EXTERNAL_VALUE'){
      require(specs.has(output)&&specs.get(output).role!=='RATE_RATIO','GRAPH_EXTERNAL_AMOUNT_SPEC_REQUIRED');continue;
    }
    require(!specs.has(output),'GRAPH_OUTPUT_INPUT_COLLISION');
    let tail;
    if(op==='DIRECT_FORMULA'){
      require(args.length===0,'GRAPH_DIRECT_HAS_OVERRIDE');
      tail=encodedExpression(row.expression,[String(bindingReview.slots.length/3),...bindingReview.slots]);
    }else if(op==='TREE_SUM'){
      // The legacy root sentinel '0' is not a parent edge even when a
      // distinct source fee row itself has feeId '0'.
      const children=[...declared.values()].filter(x=>!root(x.row.parentFeeId)&&x.row.parentFeeId===row.feeId&&x.op!=='EXCLUDED');
      require(children.length>0&&children.every(x=>COMPUTED.has(x.op)),'GRAPH_TREE_CHILD_MUST_COMPUTE');
      const expected=new Set(children.map(x=>x.row.id));
      require(args.length===expected.size&&new Set(args).size===args.length&&args.every(x=>expected.has(x)),
        'GRAPH_TREE_MEMBERSHIP_MISMATCH');
      tail=args.map(id=>declared.get(id).output);
    }else if(op==='MANUAL_AMOUNT'){
      require(args.length===1&&specs.get(args[0])?.role==='FEE_AMOUNT','GRAPH_MANUAL_INPUT_REQUIRED');
      tail=args;
    }else{
      require(op==='RATE_ON_BASIS'&&args.length>=4,'GRAPH_RATE_OPERATION');
      const [state,ratio,basis,...slots]=args;
      require(state==='APPLIED'||state==='NOT_COUNTED','GRAPH_RATE_DISPOSITION');
      require(state==='APPLIED'?specs.get(ratio)?.role==='RATE_RATIO':ratio==='-','GRAPH_RATE_RATIO_BINDING');
      tail=[state,ratio,...encodedExpression(basis,slots)];
    }
    nodes.push({id:row.id,line:['NODE',output,row.id,row.feeCode,row.baseType,review,policy,op,...tail].join('\t')});
  }
  // Both exact review artifacts and scope/precision declarations enter identity.
  const combined=sha(['WCP-GRAPH-REVIEW-1',sha(bindingText),sha(graphText)].join('\n'));
  const inputLines=[...specs].sort(([a],[b])=>a<b?-1:a>b?1:0)
    .map(([id,s])=>['INPUT',id,s.role,s.ref].join('\t'));
  const payload=[['WCP-FEE-DAG-INPUT-1',ctx.profile,ctx.revision,ctx.blob,combined,precisionVersion].join('\t'),
    ...inputLines,...nodes.sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0).map(x=>x.line)].join('\n')+'\n';
  return {status:'READY_FOR_REFERENCE_COMPILE',counts,payload};
}
export function nativeGraphCompile(plan,classpath){
  require(plan.status==='READY_FOR_REFERENCE_COMPILE'&&typeof classpath==='string'&&classpath.length>0,'GRAPH_COMPILE_NOT_READY');
  const p=spawnSync('java',['-cp',classpath,'wcp.expression.FeeGraphCompileCli'],
    {input:plan.payload,encoding:'utf8',timeout:30000,maxBuffer:64*1024,windowsHide:true});
  const m=/^WCP-FEE-GRAPH-COMPILE ([0-9]+) ([0-9a-f]{64})\s*$/.exec(p.stdout??'');
  require(!p.error&&p.status===0&&m&&Number(m[1])===plan.counts.computed,'GRAPH_NATIVE_COMPILE_BLOCKED');
  return m[2];
}
export function nativeGraphFreeze(plan,classpath,storeDirectory){
  require(plan.status==='READY_FOR_REFERENCE_COMPILE'&&typeof classpath==='string'&&classpath.length>0,
    'GRAPH_COMPILE_NOT_READY');
  require(typeof storeDirectory==='string'&&storeDirectory.length>0&&resolve(storeDirectory)===storeDirectory,
    'GRAPH_PRIVATE_STORE_ABSOLUTE_REQUIRED');
  const p=spawnSync('java',['-cp',classpath,'wcp.expression.FeeGraphCompileCli','--store',storeDirectory],
    {input:plan.payload,encoding:'utf8',timeout:30000,maxBuffer:64*1024,windowsHide:true});
  const m=/^WCP-FEE-GRAPH-SNAPSHOT ([0-9]+) ([0-9a-f]{64}) ([0-9a-f]{64}) (STORED|ALREADY_PRESENT)\s*$/.exec(p.stdout??'');
  require(!p.error&&p.status===0&&m&&Number(m[1])===plan.counts.computed,'GRAPH_NATIVE_FREEZE_BLOCKED');
  return {planSha256:m[2],planArtifactSha256:m[3],archiveDisposition:m[4]};
}
function readLocal(path){
  const info=lstatSync(path);
  require(info.isFile()&&info.size>0&&info.size<=MAX_FILE,'GRAPH_MANIFEST_BUDGET');
  const bytes=readFileSync(path);
  require(bytes.length===info.size,'GRAPH_MANIFEST_CHANGED');
  const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
  require(sha(text)===sha(bytes),'GRAPH_MANIFEST_UTF8_MISMATCH');
  return text;
}
function run(args){
  const [cmd,dir,path,graphPath,arg5,arg6]=args;
  require((cmd==='template'&&args.length===3)||(cmd==='compile'&&args.length===5)
    ||(cmd==='freeze'&&args.length===6),'GRAPH_USAGE');
  const input=readPinnedCoastalInput(dir);
  require(inspectCoastalFeeSources(input).status==='STRUCTURE_OK','SOURCE_STRUCTURE_BLOCKED');
  const rows=rowsFromFeeSource(input['费用项.csv'],FIXED);
  if(cmd==='template'){
    writeFileSync(path,template(rows,FIXED),{flag:'wx',mode:0o600});
    return {status:'LOCAL_UNREVIEWED_GRAPH_ONLY',sourceRows:rows.length,...FLAGS};
  }
  const bindings=readLocal(path),manifest=readLocal(graphPath),plan=prepareGraph(rows,manifest,bindings,FIXED);
  let frozen=null,digest=null;
  if(plan.status==='READY_FOR_REFERENCE_COMPILE'){
    if(cmd==='freeze'){frozen=nativeGraphFreeze(plan,arg6,arg5);digest=frozen.planSha256;}
    else digest=nativeGraphCompile(plan,arg5);
  }
  return {status:frozen?'MECHANICAL_PLAN_FROZEN_ONLY':digest?'MECHANICAL_GRAPH_COMPILED_ONLY':plan.status,
    sourceRevision:FIXED.revision,sourceBlob:FIXED.blob,bindingReviewSha256:sha(bindings),
    graphReviewSha256:sha(manifest),planSha256:digest,...(frozen??{}),...plan.counts,...FLAGS};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    const result=run(process.argv.slice(2));console.log(JSON.stringify(result,null,2));
    if(result.status==='PENDING_GRAPH_REVIEW')process.exitCode=1;
  }catch(e){
    console.error(JSON.stringify({status:'BLOCKED',code:/^[A-Z_]+$/.test(e.message??'')?e.message:'GRAPH_REVIEW_FAILED',...FLAGS}));
    process.exitCode=1;
  }
}
