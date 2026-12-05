import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import {closeWorkbench,expireOpenedLease} from './browser-lease-fixture.mjs';
import { mkdirSync,readFileSync } from 'node:fs';
import { join } from 'node:path';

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
try{
  await signIn(page,'wcp_mvp_a','91001');
  stage='OPEN';
  const projectRow=page.getByRole('row').filter({has:page.getByRole('cell',{name:'Synthetic explicit summary project',exact:true})});
  await projectRow.getByRole('button',{name:'项目工程费汇总',exact:true}).click();
  await panel.waitFor();await chosen('A').waitFor();
  assert.equal(await chosen('A').isChecked(),false);assert.equal(await chosen('B').isChecked(),false);
  assert.equal(await chosen('Pending').isDisabled(),true);assert.equal(await preview.isDisabled(),true);
  assert.equal(await amount.count(),0);pass('SUMMARY_NO_DEFAULT_ADOPTION_OR_AMOUNT');
  stage='ONE';
  await chosen('A').check();await preview.click();await expectTotal('385.00');
  assert.match(await panel.innerText(),/纳入 1 项，未纳入 2 项/);pass('SUMMARY_BROWSER_EXPLICIT_SINGLE');
  stage='TWO';
  await chosen('B').check();assert.equal(await amount.count(),0);
  await preview.click();await expectTotal('1155.00');
  const members=page.getByRole('region',{name:'所选工程费预览',exact:true}).getByRole('row');
  assert.equal(await members.count(),3);
  assert.match(await members.nth(1).innerText(),/[0-9a-f-]{36}/);
  assert.match(await panel.innerText(),/纳入 2 项，未纳入 1 项/);
  assert.equal(await panel.getByRole('button',{name:/导出|出具/}).count(),0);
  if(process.env.WCP_VISUAL_DIR){mkdirSync(process.env.WCP_VISUAL_DIR,{recursive:true});await panel.screenshot({path:join(process.env.WCP_VISUAL_DIR,'project-summary-1440.png'),animations:'disabled'});}
  pass('SUMMARY_BROWSER_EXPLICIT_MULTI_AND_PREVIEW_ONLY');
  stage='FREEZE';
  await panel.getByRole('button',{name:'冻结所选工程费',exact:true}).click();
  const frozen=page.getByTestId('project-frozen-preview');
  await frozen.waitFor();
  const batchId=await page.getByTestId('project-frozen-id').innerText();
  assert.match(batchId,/^[0-9a-f-]{36}$/);
  assert.equal(await page.getByTestId('project-frozen-total').innerText(),'1155.00');
  assert.equal(await frozen.getByRole('row').count(),3);
  assert.match(await frozen.innerText(),/不可正式出具/);
  pass('SUMMARY_BROWSER_FROZEN_PREVIEW');
  stage='XLSX';
  const pendingDownload=page.waitForEvent('download');
  await frozen.getByRole('button',{name:'导出冻结 Excel',exact:true}).click();
  const dl=await pendingDownload;
  assert.equal(dl.suggestedFilename(),'wcp-project-synthetic-'+batchId+'.xlsx');
  const bytes=readFileSync(await dl.path());
  assert.ok(bytes.length>500&&bytes.subarray(0,2).toString()==='PK');
  pass('SUMMARY_BROWSER_REAL_XLSX');
  if(process.env.WCP_VISUAL_DIR)await frozen.screenshot({path:join(process.env.WCP_VISUAL_DIR,'project-frozen-1440.png'),animations:'disabled'});
  stage='REFRESH';
  await panel.getByRole('button',{name:'重新读取汇总范围',exact:true}).click();
  await chosen('A').waitFor();assert.equal(await chosen('A').isChecked(),false);
  assert.equal(await chosen('B').isChecked(),false);assert.equal(await amount.count(),0);
  assert.equal(await preview.isDisabled(),true);pass('SUMMARY_BROWSER_REFRESH_REQUIRES_EXPLICIT_SCOPE');
  assert.equal(await frozen.count(),0);
  stage='HISTORY';
  await panel.getByRole('button',{name:'读取历史冻结批次',exact:true}).click();
  const history=page.getByRole('region',{name:'历史冻结批次',exact:true});
  await history.getByRole('button',{name:'查看冻结批次 '+batchId,exact:true}).click();
  await frozen.waitFor();
  assert.equal(await page.getByTestId('project-frozen-id').innerText(),batchId);
  assert.equal(await page.getByTestId('project-frozen-total').innerText(),'1155.00');
  pass('SUMMARY_BROWSER_REOPEN_FROZEN_HISTORY');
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
