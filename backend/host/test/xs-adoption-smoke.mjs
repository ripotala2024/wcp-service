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
const wb=page.getByRole('region',{name:'项目工作台',exact:true});
const xs=page.getByRole('region',{name:'合成换算试算'});
const state=page.getByTestId('xs-adoption-state');
const save=page.getByRole('button',{name:'保存输入',exact:true});
async function total(value){await page.waitForFunction(v=>document.querySelector('[data-testid="current-total"]')?.textContent===v,value);}
async function open(){
  const row=page.getByRole('row').filter({has:page.getByRole('cell',{name:'Synthetic XS adoption project',exact:true})});
  await row.getByRole('button',{name:'打开项目',exact:true}).click();
  await wb.waitFor();
  await page.getByRole('combobox',{name:'单位工程',exact:true}).selectOption({label:'Synthetic XS adoption section'});
  await page.getByTestId('selected-resources').getByRole('row').first().waitFor();
  await page.getByRole('checkbox',{name:'自动保存',exact:true}).waitFor({state:'visible'});
}
try{
  await signIn(page,'wcp_mvp_a','91001');
  await open();await total('539.00');
  await page.getByRole('checkbox',{name:'自动保存',exact:true}).uncheck();
  stage='DRAFT';
  await xs.getByLabel('定额总系数',{exact:true}).fill('1.5');
  await xs.getByLabel('人工系数',{exact:true}).fill('2');
  await xs.getByLabel('材料系数',{exact:true}).fill('0.5');
  await xs.getByRole('button',{name:'试算换算耗量',exact:true}).click();
  await xs.getByTestId('xs-reference-result').waitFor();
  assert.equal(await xs.getByTestId('xs-value-LABOR').innerText(),'1.2');await total('539.00');
  await xs.getByRole('button',{name:'采用合成换算为草稿',exact:true}).click();
  await total('—');assert.match(await state.innerText(),/待保存/);
  assert.equal(await save.isEnabled(),true);
  const savedJournal=await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('wcp:draft:v1:')).map(k=>[k,JSON.parse(localStorage.getItem(k))]).find(([,v])=>v.changes.some(c=>c.type==='SET_XS')));
  assert.ok(savedJournal);
  assert.equal(savedJournal[1].revision,'6');
  assert.deepEqual(savedJournal[1].changes.map(c=>[c.type,c.state,c.quotaFactor,c.laborFactor,c.materialFactor,c.machineFactor]),[['SET_XS','ENABLED','1.5','2','0.5','1']]);
  pass('XS_ADOPTION_BROWSER_ATOMIC_DURABLE_DRAFT');
  await closeWorkbench(page);
  stage='RESTORE';
  await open();await total('—');
  await page.getByRole('checkbox',{name:'自动保存',exact:true}).uncheck();
  assert.match(await state.innerText(),/1.5 \/ 2 \/ 0.5 \/ 1/);
  assert.match(await state.innerText(),/待保存/);
  pass('XS_ADOPTION_BROWSER_REOPEN_DRAFT');
  await save.click();
  await state.getByText('已保存 · 采用修订 7',{exact:true}).waitFor();
  await total('—');
  await page.getByRole('button',{name:'执行计算',exact:true}).click();await total('772.75');
  await page.getByRole('region',{name:'冻结换算追溯',exact:true}).waitFor();
  assert.equal(await page.getByTestId('trace-total').innerText(),'772.75');
  assert.match(await page.getByRole('region',{name:'冻结换算追溯',exact:true}).innerText(),/1.2/);
  pass('XS_ADOPTION_BROWSER_CALCULATION_AND_FROZEN_TRACE');
  await page.getByRole('button',{name:'关闭计算过程',exact:true}).click();
  await page.getByRole('button',{name:'单位工程报表',exact:true}).click();
  await page.getByRole('button',{name:'预览计算明细',exact:true}).click();
  await page.getByTestId('section-report-preview').getByRole('region',{name:'冻结换算追溯',exact:true}).waitFor();
  assert.equal(await page.getByTestId('report-total').innerText(),'772.75');
  pass('XS_ADOPTION_BROWSER_REPORT_SAME_FROZEN_TRACE');
  await page.getByRole('button',{name:'工程造价书',exact:true}).click();
  await page.getByRole('button',{name:'查看子目 2 明细',exact:true}).click();
  assert.match(await state.innerText(),/未采用/);
  assert.equal(await state.getByRole('button',{name:'撤销合成换算',exact:true}).count(),0);
  await page.getByRole('button',{name:'查看子目 1 明细',exact:true}).click();
  assert.match(await state.innerText(),/已保存/);
  pass('XS_ADOPTION_BROWSER_INDEPENDENT_ITEM_SELECTION');
  stage='CANCEL';
  await state.getByRole('button',{name:'撤销合成换算',exact:true}).click();
  await total('—');
  await state.getByRole('button',{name:'还原已保存换算',exact:true}).click();
  await total('772.75');
  await state.getByRole('button',{name:'撤销合成换算',exact:true}).click();
  await save.click();
  await state.getByText('未采用',{exact:true}).waitFor();
  await page.getByRole('button',{name:'执行计算',exact:true}).click();
  await total('539.00');
  assert.equal(await page.getByRole('region',{name:'冻结换算追溯',exact:true}).count(),0);
  assert.equal(await page.evaluate(k=>localStorage.getItem(k),savedJournal[0]),null);
  pass('XS_ADOPTION_BROWSER_CANCEL_AND_RESTORE_BASELINE');
  if(process.env.WCP_VISUAL_DIR){mkdirSync(process.env.WCP_VISUAL_DIR,{recursive:true});await wb.screenshot({path:join(process.env.WCP_VISUAL_DIR,'xs-adoption-1440.png'),animations:'disabled'});}
  await closeWorkbench(page);
  console.log('WCP-XS-ADOPTION-BROWSER TOTAL',count,'assertions');
}catch(e){
  const line=String(e.stack??'').match(/xs-adoption-smoke\.mjs:(\d+):(\d+)/);
  console.error('WCP-XS-ADOPTION-BROWSER FAIL',e.name,'stage='+stage,'line='+(line?.[1]??'unknown'));
  process.exitCode=1;
}finally{await browser.close();}
