import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import {closeWorkbench,expireOpenedLease} from './browser-lease-fixture.mjs';
import { readFileSync } from 'node:fs';
import {captureVisual} from '../tools/visual-evidence.mjs';

// Test-only pinned Playwright installed outside the application lockfile.
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.WCP_PLAYWRIGHT_MODULE);
const base = 'http://127.0.0.1:4173';
const browser = await chromium.launch({ headless: true });
let count = 0;
function pass(label) { count++; console.log('WCP-BROWSER', label, 'PASS'); }
async function signIn(page, user, tenant) {
  const pending = page.waitForResponse(r => r.url().includes('/jeecg-boot/sys/randomImage/') && r.status() === 200);
  await page.goto(base);
  const response = await pending;
  const key = new URL(response.url()).pathname.split('/').at(-1);
  const prefix = createHash('md5').update(key + process.env.WCP_SIGNATURE_SECRET).digest('hex');
  const keys = execFileSync('docker', ['exec', 'wcp-mvp-redis', 'redis-cli', '--scan', '--pattern', prefix + '*'], { encoding: 'utf8' }).trim().split('\n');
  assert.equal(keys.length, 1);
  const code = keys[0].slice(prefix.length);
  assert.match(code, /^[a-z0-9]{4}$/);
  await page.getByRole('img', { name: '登录验证码' }).waitFor();
  assert.equal(await page.getByRole('img', { name: '登录验证码' }).evaluate(i => i.complete && i.naturalWidth > 0), true);
  await page.getByLabel('账号').fill(user);
  await page.getByLabel('密码').fill(process.env.WCP_PROBE_PASSWORD);
  await page.getByLabel('企业 ID').fill(tenant);
  await page.getByLabel('验证码', { exact: true }).fill(code);
  await page.getByRole('button', { name: '登录', exact: true }).click();
  await page.getByRole('heading', { name: '项目列表' }).waitFor();
  pass('LOGIN_' + user);
}

const context=await browser.newContext({viewport:{width:1440,height:960}});
const page=await context.newPage();page.setDefaultTimeout(20000);
let stage='LOGIN';
const chosen=name=>page.getByRole('checkbox',{name:'纳入 Synthetic summary '+name,exact:true});
const panel=page.getByRole('region',{name:'项目工程费汇总',exact:true});
const preview=page.getByRole('button',{name:'预览所选工程费',exact:true});
const amount=page.getByTestId('project-summary-total');
async function expectTotal(value){await page.waitForFunction(v=>document.querySelector('[data-testid="project-summary-total"]')?.textContent===v,value);}
async function archiveNames(download){
  const raw=execFileSync('python3',['-c',`import sys,io,json,zipfile,xml.etree.ElementTree as ET
with zipfile.ZipFile(sys.argv[1]) as z:
    assert z.testzip() is None
    names=z.namelist()
    assert len(names)==len(set(names))
    for name in names:
        with zipfile.ZipFile(io.BytesIO(z.read(name))) as x:
            assert x.testzip() is None
            for p in x.namelist(): ET.fromstring(x.read(p))
    print(json.dumps(names))
`,await download.path()],{encoding:'utf8',timeout:10000});
  return JSON.parse(raw);
}
try{
  await signIn(page,'wcp_mvp_a','91001');
  stage='OPEN';
  const projectRow=page.getByRole('row').filter({has:page.getByRole('cell',{name:'Synthetic explicit summary project',exact:true})});
  await projectRow.getByRole('button',{name:'项目工程费汇总',exact:true}).click();
  await panel.waitFor();await chosen('A').waitFor();
  assert.equal(await chosen('A').isChecked(),false);assert.equal(await chosen('B').isChecked(),false);
  assert.equal(await chosen('Pending').isDisabled(),true);assert.equal(await preview.isDisabled(),true);
  const reportDirectory=panel.getByRole('navigation',{name:'项目报表目录',exact:true});
  const currentPreviewJump=reportDirectory.getByRole('button',{name:'定位 所选工程费预览',exact:true});
  const historyJump=reportDirectory.getByRole('button',{name:'定位 历史冻结批次',exact:true});
  const frozenJump=reportDirectory.getByRole('button',{name:'定位 冻结工程费报表',exact:true});
  const referenceJump=reportDirectory.getByRole('button',{name:'定位 二三部分费用参考',exact:true});
  assert.equal(await currentPreviewJump.isDisabled(),true);assert.equal(await historyJump.isDisabled(),true);assert.equal(await frozenJump.isDisabled(),true);assert.equal(await referenceJump.isDisabled(),true);
  assert.equal(await amount.count(),0);pass('SUMMARY_NO_DEFAULT_ADOPTION_OR_AMOUNT');
  await captureVisual(page,panel,'project-summary-unselected-1440');
  assert.match(await panel.getByTestId('summary-ineligible-note').innerText(),/有 1 个单位工程尚无可纳入的有效结果/);
  stage='CANDIDATE_DUPLICATE_REJECT';
  const summaryPath='**/api/v1/projects/*/summary-preview';
  const duplicateCandidate=async route=>{
    const actual=await route.fetch({maxRetries:0});assert.equal(actual.status(),200);
    const body=await actual.json();body.data.sections.push(body.data.sections[0]);
    await route.fulfill({response:actual,json:body});
  };
  await page.route(summaryPath,duplicateCandidate);
  try{
    await panel.getByRole('button',{name:'重新读取汇总范围',exact:true}).click();
    await panel.getByRole('alert').filter({hasText:'SUMMARY_READBACK_MISMATCH'}).waitFor();
    assert.equal(await chosen('A').count(),0);assert.equal(await amount.count(),0);assert.equal(await preview.isDisabled(),true);
  }finally{await page.unroute(summaryPath,duplicateCandidate);}
  await panel.getByRole('button',{name:'重新读取汇总范围',exact:true}).click();
  await chosen('A').waitFor();assert.equal(await chosen('A').isChecked(),false);
  pass('SUMMARY_CANDIDATE_DUPLICATE_FAIL_CLOSED_AND_RECOVERY');
  stage='ONE';
  await chosen('A').check();await preview.click();await expectTotal('385.00');
  assert.match(await panel.innerText(),/纳入 1 项，未纳入 2 项/);pass('SUMMARY_BROWSER_EXPLICIT_SINGLE');
  stage='TWO';
  await chosen('B').check();assert.equal(await amount.count(),0);
  stage='PREVIEW_WRONG_TOTAL';
  const wrongTotal=async route=>{
    const actual=await route.fetch({maxRetries:0});assert.equal(actual.status(),200);
    const body=await actual.json();body.data.selectedSectionTotal='1155.01';
    await route.fulfill({response:actual,json:body});
  };
  await page.route(summaryPath,wrongTotal);
  try{
    await preview.click();await panel.getByRole('alert').filter({hasText:'SUMMARY_AMOUNT_MISMATCH'}).waitFor();
    assert.equal(await amount.count(),0);assert.equal(await panel.getByRole('button',{name:'冻结所选工程费',exact:true}).count(),0);
  }finally{await page.unroute(summaryPath,wrongTotal);}
  await preview.click();await expectTotal('1155.00');
  pass('SUMMARY_WRONG_EXACT_TOTAL_REJECTED_AND_RECOVERY');
  const members=page.getByRole('region',{name:'所选工程费预览',exact:true}).getByRole('row');
  assert.equal(await members.count(),3);
  assert.match(await members.nth(1).innerText(),/[0-9a-f-]{36}/);
  assert.match(await panel.innerText(),/纳入 2 项，未纳入 1 项/);
  assert.equal(await panel.getByRole('button',{name:/导出|出具/}).count(),0);
  const projectNavBox=await reportDirectory.boundingBox(),projectPaperBox=await panel.getByRole('region',{name:'所选工程费预览',exact:true}).boundingBox();
  assert.ok(projectNavBox&&projectPaperBox&&projectPaperBox.x>=projectNavBox.x+projectNavBox.width-2);
  await currentPreviewJump.click();assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute('data-report-target')),'preview');
  assert.equal(await chosen('A').isChecked(),true);assert.equal(await chosen('B').isChecked(),true);await expectTotal('1155.00');
  pass('PROJECT_REPORT_DIRECTORY_CURRENT_SCOPE_PRESERVED');
  await captureVisual(page,panel,'project-summary-1440');
  pass('SUMMARY_BROWSER_EXPLICIT_MULTI_AND_PREVIEW_ONLY');
  stage='UNIT_ARCHIVE_REVIEW';
  const sectionArchive=panel.getByRole('button',{name:'下载所选单位工程 Excel 包',exact:true});
  const archiveReview=page.getByRole('dialog',{name:'核对批量报表导出范围',exact:true});
  const approve=archiveReview.getByRole('button',{name:'确认下载研发报表',exact:true});
  let preflightRequests=0,preflightDownloads=0;
  const preflightRequest=req=>{if(req.method()==='POST'&&/\/(section|summary)-reports\.zip$/.test(new URL(req.url()).pathname))preflightRequests++;};
  const preflightDownload=()=>{preflightDownloads++;};
  page.on('request',preflightRequest);page.on('download',preflightDownload);
  await sectionArchive.click();await archiveReview.waitFor();
  assert.equal(await archiveReview.getByRole('button',{name:'取消',exact:true}).evaluate(el=>el===document.activeElement),true);
  const reviewItems=archiveReview.getByRole('list',{name:'待核对导出范围',exact:true}).getByRole('listitem');
  assert.equal(await reviewItems.count(),2);
  const expectedRuns=await members.evaluateAll(rows=>rows.slice(1).map(row=>row.cells[2].textContent));
  for(let i=0;i<expectedRuns.length;i++)assert.match(await reviewItems.nth(i).innerText(),new RegExp(expectedRuns[i]));
  assert.match(await archiveReview.innerText(),/任一工程失效则整包拒绝/);
  await captureVisual(page,archiveReview,'project-report-review-1440');
  await page.keyboard.press('Escape');await archiveReview.waitFor({state:'detached'});
  assert.equal(await sectionArchive.evaluate(el=>el===document.activeElement),true);
  assert.equal(preflightRequests,0);assert.equal(preflightDownloads,0);
  assert.equal(await amount.innerText(),'1155.00');
  page.off('request',preflightRequest);page.off('download',preflightDownload);
  pass('REPORT_BROWSER_BATCH_REVIEW_CANCEL_NO_REQUEST_AND_FOCUS');
  stage='UNIT_ARCHIVE';
  const unitDownload=page.waitForEvent('download');
  await sectionArchive.click();await approve.click();
  const unitZip=await unitDownload;
  assert.equal(unitZip.suggestedFilename(),'wcp-section-reports-synthetic.zip');
  const unitBytes=readFileSync(await unitZip.path());
  assert.ok(unitBytes.length>500&&unitBytes.subarray(0,2).toString()==='PK');
  const runIds=await members.evaluateAll(rows=>rows.slice(1).map(row=>row.cells[2].textContent));
  assert.deepEqual(await archiveNames(unitZip),runIds.map((id,i)=>String(i+1).padStart(2,'0')+'-wcp-synthetic-'+id+'.xlsx'));
  assert.equal(await amount.innerText(),'1155.00');
  pass('REPORT_BROWSER_UNIT_ARCHIVE');
  stage='UNIT_ARCHIVE_SCOPE_TAMPER';
  const sectionArchivePattern='**/api/v1/projects/*/section-reports.zip';
  let rejectedDownloads=0;
  const onRejectedDownload=()=>{rejectedDownloads++;};
  page.on('download',onRejectedDownload);
  const wrongScope=async route=>{
    const response=await route.fetch({maxRetries:0});assert.equal(response.status(),200);
    await route.fulfill({response,headers:{...response.headers(),'x-wcp-download-scope-sha256':'0'.repeat(64)}});
  };
  try{
    await page.route(sectionArchivePattern,wrongScope);
    try{
      await sectionArchive.click();await approve.click();
      await panel.getByText(/批量下载失败：DOWNLOAD_IDENTITY_MISMATCH/).waitFor();
      assert.equal(await amount.count(),0);assert.equal(rejectedDownloads,0);
    }finally{await page.unroute(sectionArchivePattern,wrongScope);}
    await preview.click();await expectTotal('1155.00');
    pass('REPORT_BROWSER_UNIT_ARCHIVE_SCOPE_REJECTED');
  }finally{page.off('download',onRejectedDownload);}
  stage='FREEZE_SCOPE_DIGEST_TAMPER';
  const freezePath='**/api/v1/projects/*/summary-batches';
  let submittedIntent,actualBatch;
  const wrongReceipt=async route=>{
    assert.equal(route.request().method(),'POST');submittedIntent=route.request().postDataJSON();
    const actual=await route.fetch({maxRetries:0});assert.equal(actual.status(),200);
    const body=await actual.json();actualBatch=body.data.header.batchId;
    body.data.header.scopeHash='0'.repeat(64);await route.fulfill({response:actual,json:body});
  };
  const frozen=page.getByTestId('project-frozen-preview');
  await page.route(freezePath,wrongReceipt);
  try{
    await panel.getByRole('button',{name:'冻结所选工程费',exact:true}).click();
    await panel.getByRole('alert').filter({hasText:'SUMMARY_SCOPE_DIGEST_MISMATCH'}).waitFor();
    assert.ok(actualBatch&&submittedIntent?.commandId);assert.equal(await frozen.count(),0);
    const journals=await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('wcp:summary-freeze:v1:')).map(k=>JSON.parse(localStorage.getItem(k))));
    assert.deepEqual(journals,[submittedIntent]);
    assert.equal(await panel.getByRole('button',{name:'冻结所选工程费',exact:true}).isDisabled(),true);
  }finally{await page.unroute(freezePath,wrongReceipt);}
  const replay=page.waitForRequest(req=>req.method()==='POST'&&req.url().endsWith('/summary-batches'));
  await panel.getByRole('button',{name:'原样重试待确认冻结',exact:true}).click();
  assert.deepEqual((await replay).postDataJSON(),submittedIntent);
  await frozen.waitFor();assert.equal(await page.getByTestId('project-frozen-id').innerText(),actualBatch);
  assert.equal(await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('wcp:summary-freeze:v1:')).length),0);
  pass('SUMMARY_WRONG_FREEZE_SCOPE_DIGEST_PRESERVES_INTENT_AND_EXACT_REPLAY');
  const batchId=await page.getByTestId('project-frozen-id').innerText();
  assert.match(batchId,/^[0-9a-f-]{36}$/);
  assert.equal(await page.getByTestId('project-frozen-total').innerText(),'1155.00');
  assert.equal(await frozen.getByRole('row').count(),3);
  assert.match(await frozen.innerText(),/不可正式出具/);
  assert.equal(await frozenJump.isEnabled(),true);assert.equal(await referenceJump.isEnabled(),true);
  await frozenJump.click();assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute('data-report-target')),'frozen');
  await referenceJump.click();assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute('data-report-target')),'reference');
  assert.equal(await page.getByTestId('project-frozen-id').innerText(),batchId);
  pass('SUMMARY_BROWSER_FROZEN_PREVIEW');
  stage='XLSX';
  const pendingDownload=page.waitForEvent('download');
  await frozen.getByRole('button',{name:'导出冻结 Excel',exact:true}).click();
  const dl=await pendingDownload;
  assert.equal(dl.suggestedFilename(),'wcp-project-synthetic-'+batchId+'.xlsx');
  const bytes=readFileSync(await dl.path());
  assert.ok(bytes.length>500&&bytes.subarray(0,2).toString()==='PK');
  pass('SUMMARY_BROWSER_REAL_XLSX');
  stage='FROZEN_XLSX_DIGEST_TAMPER';
  const frozenPattern='**/api/v1/projects/*/summary-batches/*/report.xlsx';
  let rejectedFrozen=0;
  const watchFrozen=()=>{rejectedFrozen++;};
  page.on('download',watchFrozen);
  const wrongDigest=async route=>{
    const response=await route.fetch({maxRetries:0});assert.equal(response.status(),200);
    await route.fulfill({response,headers:{...response.headers(),'x-wcp-download-sha256':'0'.repeat(64)}});
  };
  try{
    await page.route(frozenPattern,wrongDigest);
    try{
      await frozen.getByRole('button',{name:'导出冻结 Excel',exact:true}).click();
      await panel.getByText(/冻结报表导出失败：DOWNLOAD_DIGEST_MISMATCH/).waitFor();
      assert.equal(rejectedFrozen,0);
      assert.equal(await page.getByTestId('project-frozen-total').innerText(),'1155.00');
    }finally{await page.unroute(frozenPattern,wrongDigest);}
    const retry=page.waitForEvent('download');
    await frozen.getByRole('button',{name:'导出冻结 Excel',exact:true}).click();
    const recovered=await retry;assert.deepEqual(readFileSync(await recovered.path()),bytes);
    assert.equal(rejectedFrozen,1);
    pass('REPORT_BROWSER_FROZEN_XLSX_DIGEST_REJECTED_AND_RETRY');
  }finally{page.off('download',watchFrozen);}
  await captureVisual(page,frozen,'project-frozen-1440');
  stage='REFRESH';
  await panel.getByRole('button',{name:'重新读取汇总范围',exact:true}).click();
  await chosen('A').waitFor();assert.equal(await chosen('A').isChecked(),false);
  assert.equal(await chosen('B').isChecked(),false);assert.equal(await amount.count(),0);
  assert.equal(await preview.isDisabled(),true);pass('SUMMARY_BROWSER_REFRESH_REQUIRES_EXPLICIT_SCOPE');
  assert.equal(await frozen.count(),0);
  stage='HISTORY';
  await panel.getByRole('button',{name:'读取历史冻结批次',exact:true}).click();
  const history=page.getByRole('region',{name:'历史冻结批次',exact:true});
  const openHistory=history.getByRole('button',{name:'查看冻结批次 '+batchId,exact:true});
  const detailPath='**/api/v1/projects/*/summary-batches/'+batchId;
  const wrongHeader=async route=>{
    const actual=await route.fetch({maxRetries:0});assert.equal(actual.status(),200);
    const body=await actual.json();body.data.header.frozenAt='2000-01-01T00:00:00Z';
    await route.fulfill({response:actual,json:body});
  };
  await page.route(detailPath,wrongHeader);
  try{
    await openHistory.click();await panel.getByRole('alert').filter({hasText:'SUMMARY_HISTORY_HEADER_MISMATCH'}).waitFor();
    assert.equal(await frozen.count(),0);assert.equal(await panel.getByRole('button',{name:'导出冻结 Excel',exact:true}).count(),0);
  }finally{await page.unroute(detailPath,wrongHeader);}
  await openHistory.click();await frozen.waitFor();
  await historyJump.click();assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute('data-report-target')),'history');
  assert.equal(await page.getByTestId('project-frozen-id').innerText(),batchId);
  pass('SUMMARY_HISTORY_HEADER_MISMATCH_REJECTED_AND_RECOVERY');
  assert.equal(await page.getByTestId('project-frozen-id').innerText(),batchId);
  assert.equal(await page.getByTestId('project-frozen-total').innerText(),'1155.00');
  const archiveButton=history.getByRole('button',{name:'下载所选冻结报表 Excel 包',exact:true});
  assert.equal(await archiveButton.isDisabled(),true);
  const archiveChoice=history.getByRole('checkbox',{name:'选择报表批次 '+batchId,exact:true});
  assert.equal(await archiveChoice.isChecked(),false);
  await archiveChoice.check();
  const archiveDownload=page.waitForEvent('download');
  await archiveButton.click();await archiveReview.waitFor();
  assert.match(await archiveReview.innerText(),/各批次独立输出，不重算、不合并、不重复计总/);
  assert.equal(await reviewItems.count(),1);assert.ok((await reviewItems.first().innerText()).includes(batchId));
  await approve.click();
  const archive=await archiveDownload;
  assert.equal(archive.suggestedFilename(),'wcp-frozen-summary-reports-synthetic.zip');
  const archiveBytes=readFileSync(await archive.path());
  assert.ok(archiveBytes.length>500&&archiveBytes.subarray(0,2).toString()==='PK');
  assert.deepEqual(await archiveNames(archive),['01-wcp-project-synthetic-'+batchId+'.xlsx']);
  await history.getByRole('button',{name:'清空报表选择',exact:true}).click();
  assert.equal(await archiveButton.isDisabled(),true);
  assert.equal(await archiveChoice.isChecked(),false);
  pass('REPORT_BROWSER_FROZEN_ARCHIVE_EXPLICIT_SELECTION');
  pass('SUMMARY_BROWSER_REOPEN_FROZEN_HISTORY');
  stage='FEE_REFERENCE';
  await frozen.getByRole('button',{name:'打开二三部分参考试算',exact:true}).click();
  const fee=page.getByRole('region',{name:'二三部分费用参考试算',exact:true});
  const submitFee=fee.getByRole('button',{name:'执行费用参考试算',exact:true});
  assert.equal(await submitFee.isDisabled(),true);
  await fee.getByLabel('参考值 1',{exact:true}).fill('100');
  await fee.getByRole('button',{name:'添加参考费用项',exact:true}).click();
  stage='FEE_REFERENCE_SECOND_ROW';
  await fee.getByLabel('参考值 2',{exact:true}).waitFor({state:'visible'});
  const secondMode=fee.getByRole('combobox',{name:'取值方式 2',exact:true});
  await secondMode.waitFor({state:'visible'});
  await secondMode.selectOption('A_RATE');
  assert.equal(await secondMode.inputValue(),'A_RATE');
  await fee.getByLabel('参考值 2',{exact:true}).fill('0.01');
  stage='FEE_REFERENCE_RESERVE_MODE';
  const reserveMode=fee.getByRole('combobox',{name:'基本预备费取值',exact:true});
  await reserveMode.selectOption('RATE');
  assert.equal(await reserveMode.inputValue(),'RATE');
  await fee.getByLabel('基本预备费参考值',{exact:true}).fill('0.03');
  await fee.getByLabel('物价上涨费（元）',{exact:true}).fill('2');
  await fee.getByLabel('贷款利息（元）',{exact:true}).fill('3');
  await fee.getByLabel('专项费用（元）',{exact:true}).fill('4');
  stage='FEE_REFERENCE_COMPUTE';
  const feeResponse=page.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/fee-reference-preview'));
  await submitFee.click();
  const received=await feeResponse;assert.equal(received.status(),200);
  await fee.getByTestId('fee-reference-total').waitFor();
  assert.equal(await fee.getByTestId('fee-reference-total').innerText(),'1313.55');
  assert.equal(await page.getByTestId('project-frozen-total').innerText(),'1155.00');
  assert.equal(await fee.getByRole('button',{name:/保存|导出|出具/}).count(),0);
  await captureVisual(page,fee,'project-fee-reference-1440');
  pass('FEE_REFERENCE_BROWSER_EXPLICIT_FROZEN_SCOPE');
  await fee.getByLabel('基本预备费参考值',{exact:true}).fill('0');
  assert.equal(await fee.getByTestId('fee-reference-total').count(),0);
  await submitFee.click();await fee.getByTestId('fee-reference-total').waitFor();
  assert.equal(await fee.getByTestId('fee-reference-total').innerText(),'1275.55');
  await fee.getByRole('button',{name:'清空参考输入',exact:true}).click();
  assert.equal(await fee.getByTestId('fee-reference-total').count(),0);
  assert.equal(await submitFee.isDisabled(),true);
  pass('FEE_REFERENCE_BROWSER_EXPLICIT_ZERO_AND_RESET');
  await panel.getByRole('button',{name:'关闭项目汇总',exact:true}).click();
  await panel.waitFor({state:'detached'});
  assert.equal(await projectRow.getByRole('button',{name:'打开项目',exact:true}).isEnabled(),true);
  pass('SUMMARY_BROWSER_PROJECT_SCOPE_CLOSE');
  stage='LOST_FREEZE_RESPONSE';
  await projectRow.getByRole('button',{name:'项目工程费汇总',exact:true}).click();
  await chosen('A').waitFor();await chosen('A').check();await preview.click();await expectTotal('385.00');
  let sent,committed;
  const pattern='**/api/v1/projects/*/summary-batches';
  const lose=async route=>{
    if(route.request().method()!=='POST'){await route.continue();return;}
    sent=route.request().postDataJSON();
    const actual=await route.fetch();
    assert.equal(actual.status(),200);
    committed=(await actual.json()).data;
    await route.abort();
  };
  await page.route(pattern,lose);
  await panel.getByRole('button',{name:'冻结所选工程费',exact:true}).click();
  await panel.getByRole('alert').filter({hasText:'冻结未确认'}).waitFor();
  assert.ok(sent?.commandId&&committed?.header.batchId);
  const entries=await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('wcp:summary-freeze:v1:')).map(k=>[k,JSON.parse(localStorage.getItem(k))]));
  assert.equal(entries.length,1);assert.deepEqual(entries[0][1],sent);
  const localKey=entries[0][0];
  assert.equal(await panel.getByRole('button',{name:'冻结所选工程费',exact:true}).isDisabled(),true);
  pass('SUMMARY_FREEZE_INTENT_DURABLE_BEFORE_LOST_RESPONSE');
  await page.unroute(pattern,lose);
  await panel.getByRole('button',{name:'重新读取汇总范围',exact:true}).click();
  await chosen('A').waitFor();
  await panel.getByRole('region',{name:'待确认冻结记录'}).waitFor();
  await panel.getByRole('button',{name:'关闭项目汇总',exact:true}).click();
  await panel.waitFor({state:'detached'});
  stage='RELOAD_RECOVERY';
  let replayPosts=0,replayed;
  const watch=async route=>{
    if(route.request().method()==='POST'){replayPosts++;replayed=route.request().postDataJSON();}
    await route.continue();
  };
  await page.route(pattern,watch);
  await signIn(page,'wcp_mvp_a','91001');
  await projectRow.getByRole('button',{name:'项目工程费汇总',exact:true}).click();
  await chosen('A').waitFor();await panel.getByRole('region',{name:'待确认冻结记录'}).waitFor();
  assert.equal(replayPosts,0);
  assert.equal(await amount.count(),0);
  await panel.getByRole('button',{name:'处理本地冻结记录',exact:true}).click();
  await page.getByRole('dialog').getByRole('button',{name:'取消',exact:true}).click();
  assert.deepEqual(await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),localKey),sent);
  // Hold an independent same-origin lock during a recovery click; no POST may escape.
  const held=await page.evaluate(async k=>{
    return new Promise(resolve=>navigator.locks.request(k,{ifAvailable:true},lock=>{
      if(!lock){resolve(false);return;}
      return new Promise(done=>{window.__wcpTestUnlock=done;resolve(true);});
    }));
  },localKey);
  assert.equal(held,true);
  await panel.getByRole('button',{name:'原样重试待确认冻结',exact:true}).click();
  await panel.getByRole('alert').filter({hasText:'FREEZE_LOCAL_LOCK_OCCUPIED'}).waitFor();
  assert.equal(replayPosts,0);
  await page.evaluate(()=>window.__wcpTestUnlock());
  await page.waitForFunction(async k=>!(await navigator.locks.query()).held.some(l=>l.name===k),localKey);
  pass('SUMMARY_FREEZE_LOCK_BLOCKS_COMPETING_RETRY');
  await panel.getByRole('button',{name:'原样重试待确认冻结',exact:true}).click();
  await frozen.waitFor();
  assert.equal(replayPosts,1);assert.deepEqual(replayed,sent);
  assert.equal(await page.getByTestId('project-frozen-id').innerText(),committed.header.batchId);
  assert.equal(await page.getByTestId('project-frozen-total').innerText(),'385.00');
  assert.equal(await page.evaluate(k=>localStorage.getItem(k),localKey),null);
  await panel.getByRole('button',{name:'读取历史冻结批次',exact:true}).click();
  await history.getByRole('button',{name:'查看冻结批次 '+committed.header.batchId,exact:true}).waitFor();
  assert.equal(await history.getByRole('button',{name:'查看冻结批次 '+committed.header.batchId,exact:true}).count(),1);
  pass('SUMMARY_FREEZE_EXACT_RECOVERY_AFTER_RELOAD');
  const multiple=history.getByRole('checkbox',{name:/选择报表批次 /});
  assert.equal(await multiple.count(),3);
  const selectedBatchIds=[await multiple.nth(1).getAttribute('aria-label'),await multiple.nth(0).getAttribute('aria-label')].map(label=>label.slice('选择报表批次 '.length));
  await multiple.nth(1).check();await multiple.nth(0).check();
  const manyDownload=page.waitForEvent('download');
  await history.getByRole('button',{name:'下载所选冻结报表 Excel 包',exact:true}).click();await archiveReview.waitFor();
  assert.equal(await reviewItems.count(),2);await approve.click();
  const manyZip=await manyDownload;
  assert.equal(manyZip.suggestedFilename(),'wcp-frozen-summary-reports-synthetic.zip');
  assert.ok(readFileSync(await manyZip.path()).length>1000);
  assert.deepEqual(await archiveNames(manyZip),selectedBatchIds.map((id,i)=>String(i+1).padStart(2,'0')+'-wcp-project-synthetic-'+id+'.xlsx'));
  await history.getByRole('button',{name:'清空报表选择',exact:true}).click();
  pass('REPORT_BROWSER_TWO_FROZEN_BATCHES_ARCHIVE');
  await page.unroute(pattern,watch);
  stage='CORRUPT_JOURNAL';
  await panel.getByRole('button',{name:'关闭项目汇总',exact:true}).click();
  await panel.waitFor({state:'detached'});
  await page.evaluate(k=>localStorage.setItem(k,'{bad'),localKey);
  await projectRow.getByRole('button',{name:'项目工程费汇总',exact:true}).click();
  await chosen('A').waitFor();await chosen('A').check();await preview.click();await expectTotal('385.00');
  await panel.getByRole('alert').filter({hasText:'本地冻结记录损坏或不可访问'}).waitFor();
  assert.equal(await panel.getByRole('button',{name:'冻结所选工程费',exact:true}).isDisabled(),true);
  await panel.getByRole('button',{name:'处理本地冻结记录',exact:true}).click();
  await page.getByRole('dialog').getByRole('button',{name:'仅清除本地记录',exact:true}).click();
  await panel.getByText('已清除本地重试记录；服务器历史批次未变更。',{exact:true}).waitFor();
  assert.equal(await page.evaluate(k=>localStorage.getItem(k),localKey),null);
  pass('SUMMARY_FREEZE_CORRUPT_JOURNAL_FAIL_CLOSED');
  await panel.getByRole('button',{name:'关闭项目汇总',exact:true}).click();
  console.log('WCP-PROJECT-SUMMARY-BROWSER TOTAL',count,'assertions');
}catch(e){
  const line=String(e.stack??'').match(/project-summary-smoke\.mjs:(\d+):(\d+)/);
  console.error('WCP-PROJECT-SUMMARY-BROWSER FAIL',e.name,'stage='+stage,'line='+(line?.[1]??'unknown'));
  process.exitCode=1;
}finally{await browser.close();}
