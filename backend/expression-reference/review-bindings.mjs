// Offline source binding review. No real source or review content is emitted to CI logs.
import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { parseCsv, SOURCE_REVISION } from '../host/tools/reference-import.mjs';
import { readPinnedCoastalInput, inspectCoastalFeeSources, COASTAL_FEE_SOURCE } from '../host/tools/coastal-fee-source-audit.mjs';

const SCHEMA='WCP-FEE-BINDINGS-1', MAX_MANIFEST=128*1024;
const ROLES=new Set(['BASE_AMOUNT','MARKET_AMOUNT','FEE_AMOUNT','RATE_RATIO']);
const BASE_TYPES=new Set(['0','1','6','7','8','9']);
const SYMBOL=/^[A-Za-z][A-Za-z0-9_]{0,63}$/;
const REVIEW=/^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,127}$/;
const FIXED=Object.freeze({revision:SOURCE_REVISION,profile:'CN.19Water.Coastal.JJB',
  blob:COASTAL_FEE_SOURCE['费用项.csv'].sha,expectedCount:17});
const flags={adoptionAllowed:false,calculationAllowed:false,issueAllowed:false,industryAcceptance:false};
function require(ok,code){if(!ok)throw new Error(code);}
function sha(s){return createHash('sha256').update(s).digest('hex');}
function header(ctx){return [SCHEMA,ctx.revision,ctx.profile,ctx.blob].join('\t');}
function cleanField(s,re){return typeof s==='string'&&re.test(s)&&!s.includes('\n')&&!s.includes('\r');}

export function rowsFromFeeCsv(csv,ctx){
  const fields=['依据标识','费用代号','基数类型','来源ID','表达式','发布状态'];
  const all=parseCsv(csv,fields).filter(r=>r['依据标识']===ctx.profile);
  const ids=new Set(), codes=new Set(), rows=[];
  for(const r of all){
    const id=r['来源ID'],feeCode=r['费用代号'],baseType=r['基数类型'],expression=r['表达式'];
    require(cleanField(id,/^[0-9]{1,18}$/)&&cleanField(feeCode,SYMBOL)&&!ids.has(id)&&!codes.has(feeCode)
      &&r['发布状态']==='可发布','SOURCE_ROW_IDENTITY');
    ids.add(id);codes.add(feeCode);
    if(expression==='')continue;
    require(BASE_TYPES.has(baseType)&&expression.length<=1024,'SOURCE_EXPRESSION_SCOPE');
    rows.push({id,feeCode,baseType,expression,expressionSha256:sha(expression)});
  }
  require(rows.length===ctx.expectedCount&&rows.length>0&&rows.length<=64,'SOURCE_EXPRESSION_COUNT');
  return rows.sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
}

export function template(rows,ctx){
  return [header(ctx),...rows.map(r=>[r.id,r.feeCode,r.baseType,r.expressionSha256,'UNREVIEWED','-','0'].join('\t'))].join('\n')+'\n';
}

export function prepare(rows,text,ctx){
  require(typeof text==='string'&&Buffer.byteLength(text,'utf8')<=MAX_MANIFEST,'MANIFEST_BUDGET');
  const lines=text.replace(/\r\n/g,'\n').split('\n');
  if(lines.at(-1)==='')lines.pop();
  require(lines.shift()===header(ctx),'MANIFEST_SOURCE_MISMATCH');
  require(lines.length===rows.length,'MANIFEST_ROW_COUNT');
  const known=new Map(rows.map(r=>[r.id,r])), seen=new Set(), compile=[],reviewedRows=new Map();
  let unreviewed=0,notDirect=0;
  for(const line of lines){
    require(line.length>0&&line.length<=16384&&!line.includes('\r'),'MANIFEST_ROW_FORMAT');
    const cols=line.split('\t');
    require(cols.length>=7,'MANIFEST_ROW_FORMAT');
    const [id,code,baseType,exprHash,state,review,countText]=cols, row=known.get(id);
    require(row&&!seen.has(id)&&code===row.feeCode&&baseType===row.baseType&&exprHash===row.expressionSha256,
      'MANIFEST_ROW_IDENTITY');
    seen.add(id);
    require(cleanField(countText,/^(?:0|[1-9][0-9]?)$/),'SLOT_COUNT');
    const n=Number(countText);
    require(n<=64&&cols.length===7+3*n,'SLOT_COUNT');
    if(state==='UNREVIEWED'){require(review==='-'&&n===0,'UNREVIEWED_HAS_BINDINGS');reviewedRows.set(id,{state,review,slots:[]});unreviewed++;continue;}
    require(review!=='-'&&cleanField(review,REVIEW),'REVIEW_REFERENCE_REQUIRED');
    if(state==='NOT_DIRECT_EXPRESSION'){require(n===0,'NON_DIRECT_HAS_BINDINGS');reviewedRows.set(id,{state,review,slots:[]});notDirect++;continue;}
    require(state==='REFERENCE_COMPILE'&&n>0,'MANIFEST_DISPOSITION');
    const names=new Set(),values=new Set();
    for(let i=7;i<cols.length;i+=3){
      const [symbol,valueId,role]=cols.slice(i,i+3);
      require(cleanField(symbol,SYMBOL)&&cleanField(valueId,SYMBOL)&&ROLES.has(role)
        &&!names.has(symbol)&&!values.has(valueId),'SLOT_DECLARATION');
      names.add(symbol);values.add(valueId);
    }
    reviewedRows.set(id,{state,review,slots:cols.slice(7)});
    compile.push({id,line:[ctx.profile,ctx.blob,id,code,baseType,exprHash,
      Buffer.from(row.expression,'utf8').toString('base64'),String(n),...cols.slice(7)].join('\t')});
  }
  return {counts:{sourceExpressions:rows.length,unreviewed,notDirect,referenceCompile:compile.length},reviewedRows,
    payload:compile.sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0).map(r=>r.line).join('\n')+(compile.length?'\n':'')};
}

export function nativeCompile(plan,classpath){
  if(!plan.counts.referenceCompile)return null;
  require(typeof classpath==='string'&&classpath.length>0,'JAVA_CLASSPATH_REQUIRED');
  const p=spawnSync('java',['-cp',classpath,'wcp.expression.ControlledFeeBindingCli'],
    {input:plan.payload,encoding:'utf8',timeout:30000,maxBuffer:64*1024,windowsHide:true});
  // Only a fixed aggregate acknowledgement is returned; do not relay stderr,
  // raw formulas, row IDs, source values, or Java diagnostics.
  const match=/^WCP-FEE-BINDING-COMPILE ([0-9]+) ([0-9a-f]{64})\s*$/.exec(p.stdout??'');
  require(p.status===0&&!p.error&&match&&Number(match[1])===plan.counts.referenceCompile,
    'NATIVE_COMPILATION_BLOCKED');
  return match[2];
}

function pinnedRows(directory){
  const input=readPinnedCoastalInput(directory);
  require(inspectCoastalFeeSources(input).status==='STRUCTURE_OK','SOURCE_STRUCTURE_BLOCKED');
  return rowsFromFeeCsv(input['费用项.csv'],FIXED);
}
function readManifest(path){
  const stat=lstatSync(path);
  require(stat.isFile()&&stat.size>0&&stat.size<=MAX_MANIFEST,'MANIFEST_BUDGET');
  const bytes=readFileSync(path);
  require(bytes.length===stat.size,'MANIFEST_CHANGED_DURING_READ');
  return {text:new TextDecoder('utf-8',{fatal:true}).decode(bytes),hash:sha(bytes)};
}
function run(args){
  const [cmd,dir,file,classpath]=args;
  require((cmd==='template'&&args.length===3)||(cmd==='compile'&&args.length===4),'USAGE');
  const rows=pinnedRows(dir);
  if(cmd==='template'){
    // Explicit local path only, no overwrite. All rows remain unreviewed.
    writeFileSync(file,template(rows,FIXED),{flag:'wx',mode:0o600});
    return {status:'LOCAL_UNREVIEWED_TEMPLATE_ONLY',sourceExpressions:rows.length,...flags};
  }
  const manifest=readManifest(file),plan=prepare(rows,manifest.text,FIXED);
  const planSetSha256=nativeCompile(plan,classpath);
  return {status:plan.counts.unreviewed?'PENDING_BINDING_REVIEW':'MECHANICAL_BINDING_REVIEW_ONLY',
    sourceRevision:FIXED.revision,sourceBlob:FIXED.blob,manifestSha256:manifest.hash,planSetSha256,
    ...plan.counts,...flags};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    const result=run(process.argv.slice(2));
    console.log(JSON.stringify(result,null,2));
    if(result.status==='PENDING_BINDING_REVIEW')process.exitCode=1;
  }catch(e){
    const code=/^[A-Z_]+$/.test(e.message??'')?e.message:'OFFLINE_BINDING_REVIEW_FAILED';
    console.error(JSON.stringify({status:'BLOCKED',code,...flags}));
    process.exitCode=1;
  }
}
