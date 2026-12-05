import test from 'node:test';
import assert from 'node:assert/strict';
import { rowsFromFeeCsv, template, prepare, nativeCompile } from './review-bindings.mjs';
const ctx={revision:'a'.repeat(40),blob:'b'.repeat(40),profile:'SYNTHETIC.BUDGET',expectedCount:2};
const csv='依据标识,费用代号,基数类型,来源ID,表达式,发布状态\n'
  +'SYNTHETIC.BUDGET,FeeX,1,1,Alpha*FeeX,可发布\n'
  +'SYNTHETIC.BUDGET,FeeY,0,2,Alpha+Beta,可发布\n'
  +'OTHER,FeeZ,1,3,Other*FeeZ,可发布\n';
const rows=rowsFromFeeCsv(csv,ctx), draft=template(rows,ctx);
function reviewed(text,slotText='Alpha\tbasisA\tBASE_AMOUNT\tFeeX\tselectedX\tRATE_RATIO'){
  return text.replace('UNREVIEWED\t-\t0','REFERENCE_COMPILE\tREVIEW-1\t2\t'+slotText)
    .replace('UNREVIEWED\t-\t0','NOT_DIRECT_EXPRESSION\tREVIEW-2\t0');
}
test('template exact source identity; no raw expression or inferred slots',()=>{
  assert.equal(rows.length,2);
  assert.equal(draft.includes('Alpha*FeeX'),false);
  assert.deepEqual(prepare(rows,draft,ctx).counts,{sourceExpressions:2,unreviewed:2,notDirect:0,referenceCompile:0});
  assert.equal(nativeCompile(prepare(rows,draft,ctx),''),null);
});
test('explicit dispositions and reference plan',()=>{
  const p=prepare(rows,reviewed(draft),ctx);
  assert.deepEqual(p.counts,{sourceExpressions:2,unreviewed:0,notDirect:1,referenceCompile:1});
  assert.equal(p.payload.includes('Alpha*FeeX'),false);
  assert.equal(p.payload.includes('REVIEW-1'),false);
});
test('stale source or expression, missing/duplicate rows, no implicit reviewed state',()=>{
  assert.throws(()=>prepare(rows,draft.replace(ctx.blob,'c'.repeat(40)),ctx),/MANIFEST_SOURCE_MISMATCH/);
  assert.throws(()=>prepare(rows,draft.replace(rows[0].expressionSha256,'f'.repeat(64)),ctx),/MANIFEST_ROW_IDENTITY/);
  const [h,a,b]=draft.trimEnd().split('\n');
  assert.throws(()=>prepare(rows,[h,a,a].join('\n'),ctx),/MANIFEST_ROW_IDENTITY/);
  assert.throws(()=>prepare(rows,[h,b].join('\n'),ctx),/MANIFEST_ROW_COUNT/);
  assert.throws(()=>prepare(rows,draft.replace('UNREVIEWED\t-\t0','NOT_DIRECT_EXPRESSION\t-\t0'),ctx),/REVIEW_REFERENCE_REQUIRED/);
});
test('no undeclared dispositions, slots or aliases',()=>{
  assert.throws(()=>prepare(rows,draft.replace('UNREVIEWED\t-\t0','UNREVIEWED\tREVIEW-1\t0'),ctx),/UNREVIEWED_HAS_BINDINGS/);
  assert.throws(()=>prepare(rows,reviewed(draft,'Alpha\tbasisA\tBASE_AMOUNT\tFeeX\tbasisA\tRATE_RATIO'),ctx),/SLOT_DECLARATION/);
  assert.throws(()=>prepare(rows,reviewed(draft,'Alpha\tbasisA\tQUANTITY\tFeeX\tselectedX\tRATE_RATIO'),ctx),/SLOT_DECLARATION/);
  assert.throws(()=>prepare(rows,reviewed(draft).replace('\t2\tAlpha','\t3\tAlpha'),ctx),/SLOT_COUNT/);
});
test('actual Java compile-only bridge and fail-closed typed mismatch',()=>{
  const cp=process.env.WCP_EXPRESSION_CLASSPATH;
  assert.ok(cp,'Run via check.sh for real Java probe');
  const good=prepare(rows,reviewed(draft),ctx);
  const digest=nativeCompile(good,cp);
  assert.match(digest,/^[0-9a-f]{64}$/);
  assert.equal(nativeCompile(good,cp),digest);
  const bad=prepare(rows,reviewed(draft,'Alpha\tbasisA\tBASE_AMOUNT\tFeeX\tfeeAmountX\tFEE_AMOUNT'),ctx);
  assert.throws(()=>nativeCompile(bad,cp),/NATIVE_COMPILATION_BLOCKED/);
  const missing=prepare(rows,reviewed(draft,'Alpha\tbasisA\tBASE_AMOUNT\tUnknown\tselectedX\tRATE_RATIO'),ctx);
  assert.throws(()=>nativeCompile(missing,cp),/NATIVE_COMPILATION_BLOCKED/);
});
test('source row identity and count are not inferred',()=>{
  assert.throws(()=>rowsFromFeeCsv(csv.replace('FeeY,0,2','FeeY,0,1'),ctx),/SOURCE_ROW_IDENTITY/);
  assert.throws(()=>rowsFromFeeCsv(csv.replace('Alpha+Beta',''),ctx),/SOURCE_EXPRESSION_COUNT/);
});
