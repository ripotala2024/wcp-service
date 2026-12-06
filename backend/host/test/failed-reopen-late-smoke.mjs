import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import {closeWorkbench,openedSection,expireFixtureLease,expireOpenedLease} from './browser-lease-fixture.mjs';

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

const projectName='Synthetic browser project', sectionName='Synthetic browser coastal section';
const pattern='**/api/v1/sections/*/calculations';
let first,second;
async function fresh() {
  const context=await browser.newContext({viewport:{width:1440,height:960}});
  const page=await context.newPage();page.setDefaultTimeout(20000);
  await signIn(page,'wcp_mvp_a','91001');
  await openExisting(page);
  return {context,page};
}
async function openExisting(page){
  await page.getByRole('row').filter({has:page.getByRole('cell',{name:projectName,exact:true})}).getByRole('button',{name:'打开项目'}).click();
  await page.getByLabel('自动保存',{exact:true}).uncheck();
  await page.getByRole('option',{name:sectionName,exact:true}).waitFor({state:'attached'});
  await page.getByRole('combobox',{name:'单位工程',exact:true}).selectOption({label:sectionName});
  await page.getByLabel('工程量 1',{exact:true}).waitFor();
}
async function state(p,expected){await p.waitForFunction(v=>document.querySelector('[data-testid="calc-state"]')?.textContent===v,expected);}
async function total(p,expected){await p.waitForFunction(v=>document.querySelector('[data-testid="current-total"]')?.textContent===v,expected);}
async function status(p,expected){await p.getByRole('status').filter({hasText:expected}).waitFor();}
async function save(p){await p.getByRole('button',{name:'保存输入'}).click();await status(p,'已保存');await state(p,'STALE');}
async function price(p,value){
  await p.getByRole('button',{name:'工料机单价',exact:true}).click();
  await p.getByLabel('采用价格 1 MATERIAL',{exact:true}).fill(value);
}
async function quantity(p,value){
  await p.getByRole('button',{name:'造价书',exact:true}).click();
  await p.getByLabel('工程量 1',{exact:true}).fill(value);
}
async function calculate(p,expectedStatus,expectedRevision) {
  const response=p.waitForResponse(r=>r.url().includes('/calculations')&&r.request().method()==='POST');
  await p.getByRole('button',{name:'执行计算'}).click();
  const res=await response;assert.equal(res.status(),expectedStatus);
  const body=await res.json();assert.equal(body.data.inputRevision,expectedRevision);
  await status(p,expectedStatus===200?'计算完成':'计算失败，已保存诊断');
  await p.getByRole('heading',{name:'计算过程 · 修订 '+expectedRevision,exact:true}).waitFor();
  return body.data;
}
async function history(p,revision,expectedState,expectedAmount) {
  await p.getByRole('button',{name:'计算历史',exact:true}).click();
  const row=p.getByRole('row').filter({has:p.getByRole('button',{name:'查看修订 '+revision+' 过程',exact:true})});
  await row.waitFor();
  assert.equal(await row.getByRole('cell').nth(1).innerText(),expectedState);
  assert.equal(await row.getByRole('cell').nth(2).innerText(),'历史');
  assert.equal(await row.getByRole('cell').nth(3).innerText(),expectedAmount);
  await row.getByRole('button',{name:'查看修订 '+revision+' 过程',exact:true}).click();
  await p.getByRole('heading',{name:'计算过程 · 修订 '+revision,exact:true}).waitFor();
  assert.equal(await p.getByTestId('trace-total').textContent(),expectedAmount);
}
// The server completes a real transaction before the response is withheld.
// Only browser delivery is delayed, never mocked. Peer uses its own login/context.
async function withDelayedResponse(p,httpStatus,revision,whileHeld){
  let release,observed,failed;
  const gate=new Promise(resolve=>{release=resolve;});
  const ready=new Promise((resolve,reject)=>{observed=resolve;failed=reject;});
  // Avoid an unhandled rejection if the click itself fails before ready is awaited.
  ready.catch(()=>{});
  let timeout;
  const handler=async route=>{
    if(route.request().method()!=='POST'){await route.continue();return;}
    try{
      const response=await route.fetch({maxRetries:0});
      const body=await response.json();
      assert.equal(response.status(),httpStatus);
      assert.equal(body.data.inputRevision,revision);
      observed(body.data);
      await gate;
      await route.fulfill({response});
    }catch(error){failed(error);await route.abort('failed').catch(()=>{});}
  };
  await p.route(pattern,handler);
  try{
    await p.getByRole('button',{name:'执行计算'}).click();
    const old=await Promise.race([ready,new Promise((_,reject)=>{timeout=setTimeout(()=>reject(new Error('OLD_RESPONSE_NOT_CAPTURED')),20000);})]);
    await whileHeld(old);
    release();
    await status(p,'历史运行已返回，当前状态已重新读取');
    await p.getByRole('heading',{name:'计算过程 · 修订 '+revision,exact:true}).waitFor();
    return old;
  }finally{
    clearTimeout(timeout);release();await p.unroute(pattern,handler);
  }
}
try{
  first=await fresh();let p=first.page;
  assert.equal(await p.getByLabel('工程量 1',{exact:true}).inputValue(),'600');
  await state(p,'STALE');
  const baseline=await calculate(p,200,'7');
  assert.equal(baseline.total,'950.40');await total(p,'950.40');pass('FAILURE_REOPEN_BASELINE');
  await price(p,'');await save(p);
  const failure=await calculate(p,422,'8');
  assert.equal(failure.status,'FAILED');assert.equal(failure.total??null,null);
  await state(p,'FAILED');await total(p,'—');pass('FAILURE_SAVED_NO_CURRENT_TOTAL');
  // Destroy the first browser context, not merely refresh an existing component.
  const closedSection=await openedSection(p);
  await first.context.close();expireFixtureLease(closedSection);first=await fresh();p=first.page;
  await state(p,'FAILED');await total(p,'—');
  assert.equal(await p.getByLabel('工程量 1',{exact:true}).inputValue(),'600');
  await p.getByRole('button',{name:'工料机单价',exact:true}).click();
  assert.equal(await p.getByLabel('采用价格 1 MATERIAL',{exact:true}).inputValue(),'');
  pass('FAILED_FRESH_CONTEXT_INPUT_RETAINED');
  await history(p,'8','FAILED','—');
  await p.getByText('MISSING_PRICE',{exact:false}).waitFor();pass('FAILED_REOPEN_DIAGNOSTIC');
  await history(p,'7','SUCCESS','950.40');pass('FAILED_REOPEN_PREVIOUS_SUCCESS_FROZEN');
  await price(p,'32');await save(p);pass('FAILED_REOPEN_CORRECTION_SAVED');
  const oldSuccess=await withDelayedResponse(p,200,'9',async old=>{
    assert.equal(old.total,'950.40');
    await expireOpenedLease(p);second=await fresh();
    await total(second.page,'950.40');
    await quantity(second.page,'700');await save(second.page);
    const newer=await calculate(second.page,200,'10');assert.equal(newer.total,'1108.80');
    await total(second.page,'1108.80');pass('PEER_PUBLISHED_WHILE_OLD_SUCCESS_HELD');
    await closeWorkbench(second.page);
  });
  assert.equal(oldSuccess.status,'SUCCESS');
  await state(p,'VALID');await total(p,'1108.80');
  assert.equal(await p.getByTestId('trace-total').textContent(),'950.40');
  await history(p,'9','SUCCESS','950.40');pass('LATE_SUCCESS_RESPONSE_NOT_CURRENT');
  await second.context.close();second=undefined;
  // Independently delay a real failed reply, then let the peer repair and publish.
  await price(p,'');await save(p);
  const oldFailure=await withDelayedResponse(p,422,'11',async old=>{
    assert.equal(old.status,'FAILED');
    await expireOpenedLease(p);second=await fresh();await state(second.page,'FAILED');await total(second.page,'—');
    await price(second.page,'32');await save(second.page);
    const newer=await calculate(second.page,200,'12');assert.equal(newer.total,'1108.80');
    await total(second.page,'1108.80');pass('PEER_RECOVERED_WHILE_OLD_FAILURE_HELD');
    await closeWorkbench(second.page);
  });
  assert.equal(oldFailure.status,'FAILED');
  await state(p,'VALID');await total(p,'1108.80');
  await history(p,'11','FAILED','—');
  await p.getByText('MISSING_PRICE',{exact:false}).waitFor();pass('LATE_FAILURE_RESPONSE_NOT_CURRENT');
  // Hold a real history GET, publish another successful run at the exact
  // same revision from the peer, then deliver the old history to the reader.
  // Revision and calculationState remain unchanged; run identity must differ.
  let releaseHistory,historyCaptured,historyRejected;
  const historyGate=new Promise(resolve=>{releaseHistory=resolve;});
  const captured=new Promise((resolve,reject)=>{historyCaptured=resolve;historyRejected=reject;});
  captured.catch(()=>{});
  let firstGet=true,timer;
  const historyHandler=async route=>{
    if(route.request().method()!=='GET'||!firstGet){await route.continue();return;}
    firstGet=false;
    try{
      const response=await route.fetch({maxRetries:0});
      assert.equal(response.status(),200);
      const body=await response.json();
      const current=body.data.find(row=>row.current);
      assert.equal(current.run.inputRevision,'12');
      historyCaptured(current.run.runId);
      await historyGate;
      await route.fulfill({response});
    }catch(error){historyRejected(error);await route.abort('failed').catch(()=>{});}
  };
  await p.route(pattern,historyHandler);
  try{
    await p.getByRole('button',{name:'从数据库重新读取'}).click();
    const previous=await Promise.race([captured,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('HISTORY_NOT_CAPTURED')),20000);})]);
    await expireOpenedLease(p);await openExisting(second.page);
    const replacement=await calculate(second.page,200,'12');
    assert.notEqual(replacement.runId,previous);
    assert.equal(replacement.total,'1108.80');
    await closeWorkbench(second.page);
    releaseHistory();
    await status(p,'读取期间工程或计算结果发生变化');
    await state(p,'未同步 · 结果不可作为当前');await total(p,'—');
    assert.equal(await p.getByRole('button',{name:'执行计算'}).isDisabled(),true);
    pass('SAME_REVISION_MIXED_HISTORY_FAIL_CLOSED');
  }finally{clearTimeout(timer);releaseHistory();await p.unroute(pattern,historyHandler);}
  await p.getByRole('button',{name:'从数据库重新读取'}).click();
  await state(p,'VALID');await total(p,'1108.80');
  await p.getByRole('button',{name:'计算历史',exact:true}).click();
  const currentRow=p.getByRole('row').filter({has:p.getByRole('cell',{name:'当前',exact:true})});
  assert.equal(await currentRow.count(),1);
  assert.equal(await currentRow.getByRole('cell').nth(0).innerText(),'12');
  pass('SAME_REVISION_HISTORY_REFRESH_RECOVERS');
  await closeWorkbench(p);
  console.log('WCP-FAILED-REOPEN-LATE TOTAL',count,'assertions');
}catch(e){
  console.error('WCP-FAILED-REOPEN-LATE FAIL after',count,'assertions:',e.name);
  process.exitCode=1;
}finally{await browser.close();}
