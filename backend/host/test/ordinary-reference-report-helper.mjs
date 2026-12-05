// Reads actual candidate bytes, never generates a workbook or expected values.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
export const REPORT_VERSION='WCP-ORDINARY-REFERENCE-XLSX-1';
export const REPORT_MIME='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const root='http://127.0.0.1:18081/api/v1/standards/REF-COASTAL-BUDGET-01/ordinary-reference-runs/';
export async function requestReferenceReport(id,token,tenant='91001',suffix='',method='GET'){
  const headers={'X-Version':'v3'};
  if(token)headers['X-Access-Token']=token;if(tenant)headers['X-Tenant-Id']=tenant;
  const r=await fetch(root+id+'/reference-report.xlsx'+suffix,{headers,method,cache:'no-store',signal:AbortSignal.timeout(30000)});
  const chunks=[];let length=0;
  for await(const chunk of r.body??[]){length+=chunk.length;assert.ok(length<=524288);chunks.push(Buffer.from(chunk));}
  return {status:r.status,headers:r.headers,raw:Buffer.concat(chunks)};
}
export function checkReferenceReport(report,detail){
  assert.equal(report.status,200);assert.equal(report.headers.get('content-type'),REPORT_MIME);
  assert.equal(report.headers.get('cache-control'),'no-store');assert.equal(report.headers.get('x-content-type-options'),'nosniff');
  assert.equal(report.headers.get('content-disposition'),'attachment; filename="wcp-reference-only-'+detail.run.id+'.xlsx"');
  assert.equal(report.headers.get('x-wcp-reference-report-version'),REPORT_VERSION);
  assert.equal(report.headers.get('x-wcp-reference-run-id'),detail.run.id);
  assert.equal(report.headers.get('x-wcp-reference-receipt-sha256'),detail.run.receiptSha256);
  assert.equal(Number(report.headers.get('content-length')),report.raw.length);
  const sha256=createHash('sha256').update(report.raw).digest('hex');
  assert.equal(report.headers.get('x-wcp-reference-report-sha256'),sha256);
  const data=JSON.stringify({base64:report.raw.toString('base64'),sha256,detail});
  const check=JSON.parse(execFileSync('python3',['backend/host/tools/ordinary-reference-report-check.py'],
    {input:data,encoding:'utf8',stdio:['pipe','pipe','pipe'],timeout:15000,maxBuffer:65536}));
  assert.equal(check.status,'REFERENCE_REPORT_ROWS_MATCH_ONLY');assert.equal(check.sheetCount,7);
  assert.equal(check.industryAcceptance,false);assert.equal(check.officialReportProduced,false);
  return {sha256,rows:check.rowCount};
}
