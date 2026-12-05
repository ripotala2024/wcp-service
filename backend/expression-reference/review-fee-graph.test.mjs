import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync,realpathSync,chmodSync,readdirSync,readFileSync,rmSync,statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {rowsFromFeeSource,template,prepareGraph,nativeGraphCompile,nativeGraphFreeze} from './review-fee-graph.mjs';
import {template as bindingTemplate} from './review-bindings.mjs';

const ctx={revision:'a'.repeat(40),blob:'b'.repeat(40),profile:'SYNTHETIC.BUDGET',feeCount:6,expressionCount:3};
const csv='依据标识,费用标识,上级费用标识,费用代号,表达式,基数类型,是否计算,是否可编辑,重算顺序,来源ID,发布状态\n'
  +'SYNTHETIC.BUDGET,0,0,Base,,-1,0,0,,1,可发布\n'
  +'SYNTHETIC.BUDGET,2,0,Other,Child,0,1,0,,2,可发布\n'
  +'SYNTHETIC.BUDGET,2.1,2,Child,Base*Child,1,1,0,,3,可发布\n'
  +'SYNTHETIC.BUDGET,2.2,2,Manual,,-1,1,1,,4,可发布\n'
  +'SYNTHETIC.BUDGET,3,0,Tax,Other*Tax,7,1,0,1,5,可发布\n'
  +'SYNTHETIC.BUDGET,2.3,2,Special,,,1,1,,6,可发布\n';
const rows=rowsFromFeeSource(csv,ctx),draft=template(rows,ctx);
const bindingDraft=bindingTemplate(rows.filter(r=>r.expression!==''),ctx);
const sha=s=>createHash('sha256').update(s).digest('hex');
function makeBindings({cycle=false,directTax=false}={}){
  return bindingDraft.trimEnd().split('\n').map((line,i)=>{
    if(!i)return line;
    const c=line.split('\t'),id=c[0];
    if(id==='3')return [...c.slice(0,4),'REFERENCE_COMPILE','review:child','2','Base',cycle?'other':'base',
      cycle?'FEE_AMOUNT':'BASE_AMOUNT','Child','rateChild','RATE_RATIO'].join('\t');
    if(id==='5'&&directTax)return [...c.slice(0,4),'REFERENCE_COMPILE','review:tax','2',
      'Other','other','FEE_AMOUNT','Tax','rateTax','RATE_RATIO'].join('\t');
    return [...c.slice(0,4),'NOT_DIRECT_EXPRESSION','review:nonDirect','0'].join('\t');
  }).join('\n')+'\n';
}
function makeGraph(bindings=makeBindings(),{taxOff=false,children=['3','4'],basis='Other'}={}){
  const ops={
    '1':['EXTERNAL_VALUE','base','review:base','-'],
    '2':['TREE_SUM','other','review:other','ROUND:2:HALF_UP',...children],
    '3':['DIRECT_FORMULA','child','review:child','ROUND:2:HALF_UP'],
    '4':['MANUAL_AMOUNT','manual','review:manual','ROUND:2:HALF_UP','manualInput'],
    '5':['RATE_ON_BASIS','tax','review:tax','ROUND:2:HALF_UP',taxOff?'NOT_COUNTED':'APPLIED',taxOff?'-':'rateTax',
      basis,'1','Other','other','FEE_AMOUNT'],
    '6':['EXCLUDED','-','review:excluded','-']
  };
  const inputs=[['INPUT','base','BASE_AMOUNT','evidence:base'],['INPUT','rateChild','RATE_RATIO','evidence:rate'],
    ['INPUT','manualInput','FEE_AMOUNT','evidence:manual']];
  if(!taxOff)inputs.push(['INPUT','rateTax','RATE_RATIO','evidence:tax']);
  const lines=draft.trimEnd().split('\n'),h=lines.shift().split('\t');
  return [[...h.slice(0,4),sha(bindings),'review:scope','precision:reference'],...inputs,
    ...lines.map(l=>{const c=l.split('\t');return [...c.slice(0,10),...ops[c[1]]]})].map(c=>c.join('\t')).join('\n')+'\n';
}
test('complete source scope and local template contain every row but no raw expression',()=>{
  assert.equal(rows.length,6);
  assert.equal(draft.includes('Base*Child'),false);
  assert.equal(draft.includes('Other*Tax'),false);
  const p=prepareGraph(rows,draft,bindingDraft,ctx);
  assert.equal(p.status,'PENDING_GRAPH_REVIEW');
  assert.equal(p.counts.unreviewed,6);
  assert.equal(p.payload,null);
  assert.throws(()=>nativeGraphCompile(p,''),/GRAPH_COMPILE_NOT_READY/);
});
test('explicit full review with distinct formula, tree, manual, rate and exclusion',()=>{
  const b=makeBindings(),g=makeGraph(b),p=prepareGraph(rows,g,b,ctx);
  assert.equal(p.status,'READY_FOR_REFERENCE_COMPILE');
  assert.deepEqual(p.counts,{sourceRows:6,sourceExpressions:3,unreviewed:0,excluded:1,external:1,computed:4,
    expressionUnreviewed:0,externalInputs:4});
  assert.equal(p.payload.includes('Base*Child'),false);
  assert.equal(p.payload.includes('review:excluded'),false);
});
test('missing, duplicate, stale source row or modified graph source fail closed',()=>{
  const b=makeBindings(),g=makeGraph(b),ls=g.trimEnd().split('\n');
  assert.throws(()=>prepareGraph(rows,ls.slice(0,-1).join('\n'),b,ctx),/GRAPH_MANIFEST_ROW_COUNT/);
  assert.throws(()=>prepareGraph(rows,[...ls,ls.at(-1)].join('\n'),b,ctx),/GRAPH_MANIFEST_ROW_IDENTITY/);
  assert.throws(()=>prepareGraph(rows,g.replace(rows[0].rowSha256,'f'.repeat(64)),b,ctx),/GRAPH_MANIFEST_ROW_IDENTITY/);
  assert.throws(()=>prepareGraph(rows,g.replace(ctx.blob,'e'.repeat(40)),b,ctx),/GRAPH_MANIFEST_SOURCE_MISMATCH/);
  assert.throws(()=>prepareGraph(rows,g,bindingDraft,ctx),/GRAPH_BINDING_MANIFEST_MISMATCH/);
  assert.throws(()=>rowsFromFeeSource(csv.replace('2.1,2,Child','2.1,2.1,Child'),ctx),/GRAPH_SOURCE_TREE_INVALID/);
});
test('tree membership and graph operation review are explicit',()=>{
  const b=makeBindings();
  assert.throws(()=>prepareGraph(rows,makeGraph(b,{children:['3']}),b,ctx),/GRAPH_TREE_MEMBERSHIP_MISMATCH/);
  assert.throws(()=>prepareGraph(rows,makeGraph(b,{children:['3','6']}),b,ctx),/GRAPH_TREE_MEMBERSHIP_MISMATCH/);
  assert.throws(()=>prepareGraph(rows,makeGraph(b,{children:['3','3']}),b,ctx),/GRAPH_TREE_MEMBERSHIP_MISMATCH/);
  const wrong=makeBindings({directTax:true});
  assert.throws(()=>prepareGraph(rows,makeGraph(wrong),wrong,ctx),/GRAPH_EXPRESSION_DISPOSITION_MISMATCH/);
  const graph=makeGraph(b);
  assert.throws(()=>prepareGraph(rows,graph.replace('MANUAL_AMOUNT\tmanual','MANUAL_AMOUNT\tbase'),b,ctx),/GRAPH_OUTPUT_IDENTITY/);
  assert.throws(()=>prepareGraph(rows,graph.replace('APPLIED\trateTax','NOT_COUNTED\trateTax'),b,ctx),/GRAPH_RATE_RATIO_BINDING/);
});
test('feeId zero is a real root row, parent zero remains a root sentinel',()=>{
  assert.equal(rows.filter(r=>r.feeId==='0').length,1);
  const b=makeBindings(),g=makeGraph(b);
  const misread=g.replace('EXTERNAL_VALUE\tbase\treview:base\t-',
    'TREE_SUM\tbaseComputed\treview:base\tROUND:2:HALF_UP\t2\t5');
  assert.throws(()=>prepareGraph(rows,misread,b,ctx),/GRAPH_TREE_CHILD_MUST_COMPUTE/);
  assert.throws(()=>rowsFromFeeSource(csv.replace('0,0,Base','0,2,Base'),ctx),/GRAPH_SOURCE_ROW_IDENTITY/);
});
test('actual Java graph compilation and review fingerprint binding',()=>{
  const cp=process.env.WCP_EXPRESSION_CLASSPATH;
  assert.ok(cp,'Run via check.sh for actual Java graph compilation');
  const b=makeBindings(),g=makeGraph(b);
  const p=prepareGraph(rows,g,b,ctx),digest=nativeGraphCompile(p,cp);
  assert.match(digest,/^[0-9a-f]{64}$/);
  assert.equal(nativeGraphCompile(p,cp),digest);
  const amended=prepareGraph(rows,g.replace('review:excluded','review:excluded2'),b,ctx);
  assert.notEqual(nativeGraphCompile(amended,cp),digest);
  const off=prepareGraph(rows,makeGraph(b,{taxOff:true}),b,ctx);
  assert.match(nativeGraphCompile(off,cp),/^[0-9a-f]{64}$/);
  assert.notEqual(nativeGraphCompile(off,cp),digest);
  const invalid=prepareGraph(rows,makeGraph(b,{basis:'Unknown'}),b,ctx);
  assert.throws(()=>nativeGraphCompile(invalid,cp),/GRAPH_NATIVE_COMPILE_BLOCKED/);
  const cyclic=makeBindings({cycle:true});
  assert.throws(()=>nativeGraphCompile(prepareGraph(rows,makeGraph(cyclic),cyclic,ctx),cp),/GRAPH_NATIVE_COMPILE_BLOCKED/);
});

test('reviewed graph freezes exact private archive with real Java bridge, retry and readback',()=>{
  const cp=process.env.WCP_EXPRESSION_CLASSPATH;
  assert.ok(cp);
  const store=realpathSync(mkdtempSync(join(tmpdir(),'wcp-graph-archive-')));
  chmodSync(store,0o700);
  try{
    const pending=prepareGraph(rows,draft,bindingDraft,ctx);
    assert.throws(()=>nativeGraphFreeze(pending,cp,store),/GRAPH_COMPILE_NOT_READY/);
    const b=makeBindings(),p=prepareGraph(rows,makeGraph(b),b,ctx);
    const invalid=prepareGraph(rows,makeGraph(b,{basis:'Unknown'}),b,ctx);
    assert.throws(()=>nativeGraphFreeze(invalid,cp,store),/GRAPH_NATIVE_FREEZE_BLOCKED/);
    assert.deepEqual(readdirSync(store),[]);
    const first=nativeGraphFreeze(p,cp,store);
    assert.equal(first.archiveDisposition,'STORED');
    assert.equal(first.planSha256,nativeGraphCompile(p,cp));
    assert.match(first.planArtifactSha256,/^[0-9a-f]{64}$/);
    const file=join(store,first.planArtifactSha256+'.wcp'),bytes=readFileSync(file);
    assert.equal(sha(bytes),first.planArtifactSha256);
    assert.equal(statSync(file).mode&0o777,0o400);
    const inode=statSync(file).ino;
    assert.deepEqual(nativeGraphFreeze(p,cp,store),{...first,archiveDisposition:'ALREADY_PRESENT'});
    assert.equal(statSync(file).ino,inode);
    const amended=prepareGraph(rows,makeGraph(b).replace('review:excluded','review:excluded2'),b,ctx);
    const second=nativeGraphFreeze(amended,cp,store);
    assert.notEqual(second.planArtifactSha256,first.planArtifactSha256);
    assert.deepEqual(readFileSync(file),bytes);
    assert.deepEqual(readdirSync(store).sort(),[first.planArtifactSha256+'.wcp',second.planArtifactSha256+'.wcp'].sort());
  }finally{rmSync(store,{recursive:true,force:true});}
});
