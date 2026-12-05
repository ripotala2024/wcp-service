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
const panel=page.getByRole('region',{name:'费率来源参考查询',exact:true});
const status=page.getByTestId('rate-reference-status');
const field=name=>panel.getByRole('combobox',{name,exact:true});
async function choose(name,value){await field(name).selectOption('raw:'+value);}
async function selection(category,name,distance,region,other=''){
  await choose('费率项目','TEST-P1');await choose('子目取费类别',category);
  await choose('原始费率名称',name);await choose('原始距离档',distance);
  await choose('原始地区编码',region);await choose('其他原始条件',other);
}
try{
  await signIn(page,'wcp_mvp_a','91001');
  await page.getByRole('button',{name:'费率来源参考查询',exact:true}).click();
  await panel.waitFor();
  stage='NO_REAL_FALLBACK';
  assert.equal(await field('证据来源').inputValue(),'REFERENCE_ONLY');
  await panel.getByRole('button',{name:'读取所选来源',exact:true}).click();
  await panel.getByRole('alert').filter({hasText:'CONFIGURATION_UNAVAILABLE'}).waitFor();
  assert.equal(await page.getByTestId('rate-reference-source').count(),0);
  assert.equal(await field('证据来源').inputValue(),'REFERENCE_ONLY');
  pass('RATE_REFERENCE_BROWSER_REAL_MISSING_NO_FALLBACK');
  stage='EXPLICIT_RAW_KEYS';
  await field('证据来源').selectOption('SYNTHETIC_TEST');
  await panel.getByRole('button',{name:'读取所选来源',exact:true}).click();
  await page.getByTestId('rate-reference-source').waitFor();
  assert.match(await page.getByTestId('rate-reference-source').innerText(),/SYNTHETIC_TEST.*7 条原始单元/);
  const button=panel.getByRole('button',{name:'查询原始候选',exact:true});
  assert.equal(await button.isDisabled(),true);
  await selection('TEST-CAT','计','band-A','north');
  await button.click();
  await status.waitFor();
  assert.match(await status.innerText(),/精确与潜在通配共存/);
  assert.match(await panel.getByRole('region',{name:'精确原始候选',exact:true}).innerText(),/test-exact[\s\S]*2.50[\s\S]*0.025/);
  assert.match(await panel.getByRole('region',{name:'潜在通配候选',exact:true}).innerText(),/test-generic/);
  assert.equal(await panel.getByRole('button',{name:/采用|保存|核价/}).count(),0);
  pass('RATE_REFERENCE_BROWSER_EXACT_WILDCARD_DIAGNOSIS');
  stage='ZERO_AND_NO_MATCH';
  await selection('TEST-CAT','不计','','');assert.equal(await status.count(),0);await button.click();await status.waitFor();
  assert.equal(await status.innerText(),'唯一原始精确候选');
  assert.match(await panel.getByRole('region',{name:'精确原始候选',exact:true}).innerText(),/test-zero/);
  await selection('TEST-OTHER','不计','','');await button.click();await status.waitFor();
  assert.equal(await status.innerText(),'无候选（不等于零）');
  assert.match(await panel.getByRole('region',{name:'精确原始候选',exact:true}).innerText(),/（0）/);
  await panel.getByRole('button',{name:'清空原始键',exact:true}).click();
  assert.equal(await status.count(),0);assert.equal(await button.isDisabled(),true);
  pass('RATE_REFERENCE_BROWSER_ZERO_MISSING_AND_RESET');
  if(process.env.WCP_VISUAL_DIR){mkdirSync(process.env.WCP_VISUAL_DIR,{recursive:true});await panel.screenshot({path:join(process.env.WCP_VISUAL_DIR,'rate-reference-1440.png'),animations:'disabled'});}
  await panel.getByRole('button',{name:'关闭费率参考',exact:true}).click();
  await panel.waitFor({state:'detached'});
  await page.getByRole('button',{name:'费率来源参考查询',exact:true}).click();await panel.waitFor();
  assert.equal(await field('证据来源').inputValue(),'REFERENCE_ONLY');
  assert.equal(await page.getByTestId('rate-reference-source').count(),0);
  pass('RATE_REFERENCE_BROWSER_REOPEN_EXPLICIT_SOURCE');
  console.log('WCP-RATE-REFERENCE-BROWSER TOTAL',count,'assertions');
}catch(e){
  const line=String(e.stack??'').match(/rate-reference-browser-smoke\.mjs:(\d+):(\d+)/);
  console.error('WCP-RATE-REFERENCE-BROWSER FAIL',e.name,'stage='+stage,'line='+(line?.[1]??'unknown'));
  process.exitCode=1;
}finally{await browser.close();}
