import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import {closeWorkbench,expireOpenedLease} from './browser-lease-fixture.mjs';
import { mkdirSync } from 'node:fs';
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
  stage='REFRESH';
  await panel.getByRole('button',{name:'重新读取汇总范围',exact:true}).click();
  await chosen('A').waitFor();assert.equal(await chosen('A').isChecked(),false);
  assert.equal(await chosen('B').isChecked(),false);assert.equal(await amount.count(),0);
  assert.equal(await preview.isDisabled(),true);pass('SUMMARY_BROWSER_REFRESH_REQUIRES_EXPLICIT_SCOPE');
  await panel.getByRole('button',{name:'关闭项目汇总',exact:true}).click();
  await panel.waitFor({state:'detached'});
  assert.equal(await projectRow.getByRole('button',{name:'打开项目',exact:true}).isEnabled(),true);
  pass('SUMMARY_BROWSER_PROJECT_SCOPE_CLOSE');
  console.log('WCP-PROJECT-SUMMARY-BROWSER TOTAL',count,'assertions');
}catch(e){
  const line=String(e.stack??'').match(/project-summary-smoke\.mjs:(\d+):(\d+)/);
  console.error('WCP-PROJECT-SUMMARY-BROWSER FAIL',e.name,'stage='+stage,'line='+(line?.[1]??'unknown'));
  process.exitCode=1;
}finally{await browser.close();}
