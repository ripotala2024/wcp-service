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
const panel=page.getByRole('region',{name:'普通定额双价格与取费参考',exact:true});
const open=page.getByRole('button',{name:'普通定额双价格与取费参考',exact:true});
const field=name=>panel.getByLabel(name,{exact:true});
const button=name=>panel.getByRole('button',{name,exact:true});
const codes=['Aqwm','Lssg','Dyjye','Cldy','Sgfz','Sgjtc','Whgctc','Qygl','Lr','ShbxZfgjj','Sj'];
const applied={Aqwm:'10',Qygl:'10',Lr:'10',ShbxZfgjj:'2',Sj:'9'};
try{
  await signIn(page,'wcp_mvp_a','91001');await open.click();await panel.waitFor();
  stage='NO_FALLBACK';
  assert.equal(await field('定额证据来源').inputValue(),'REFERENCE_ONLY');
  await button('读取定额参考来源').click();
  await panel.getByRole('alert').filter({hasText:'CONFIGURATION_UNAVAILABLE'}).waitFor();
  assert.equal(await page.getByTestId('ordinary-reference-source').count(),0);
  pass('ORDINARY_REFERENCE_BROWSER_REAL_MISSING_NO_FALLBACK');
  stage='DIRECT';
  await field('定额证据来源').selectOption('SYNTHETIC_TEST');
  await button('读取定额参考来源').click();
  await page.getByTestId('ordinary-reference-source').waitFor();
  assert.match(await page.getByTestId('ordinary-reference-source').innerText(),/SYNTHETIC_TEST.*TEST-REF-001/);
  assert.equal(await button('试算基价与市场价').isDisabled(),true);
  await field('参考工程量').fill('250');await field('市场价 CA').fill('4');await field('市场价 CB').fill('6');
  await button('试算基价与市场价').click();
  await page.getByTestId('ordinary-direct-result').waitFor();
  assert.equal(await page.getByTestId('ordinary-base').innerText(),'12.5');
  assert.equal(await page.getByTestId('ordinary-market').innerText(),'25');
  assert.equal(await page.getByTestId('ordinary-fee-result').count(),0);
  assert.equal(await button('试算普通施工取费').isDisabled(),true);
  pass('ORDINARY_REFERENCE_BROWSER_EXPLICIT_DUAL_PRICE');
  stage='FEES';
  for(const code of codes){
    const state=Object.hasOwn(applied,code)?'APPLIED':'NOT_COUNTED';
    await panel.getByRole('combobox',{name:'参考状态 '+code,exact:true}).selectOption(state);
    if(state==='APPLIED')await field('参考百分数 '+code).fill(applied[code]);
  }
  await field('参考金额小数位').fill('2');await field('参考费率系数').fill('1');await field('其他规费金额').fill('0.005');
  await field('专项税费').fill('0');await field('设备费').fill('0');
  assert.equal(await page.getByTestId('ordinary-direct-result').count(),0);
  await button('试算普通施工取费').click();await page.getByTestId('ordinary-fee-result').waitFor();
  assert.equal(await page.getByTestId('ordinary-total').innerText(),'32.05');
  const trace=page.getByTestId('ordinary-fee-result').getByRole('row');
  assert.equal(await trace.count(),17);
  assert.match(await trace.filter({has:page.getByRole('cell',{name:'Qygl',exact:true})}).innerText(),/13.75[\s\S]*1.375[\s\S]*1.38/);
  assert.equal(await panel.getByRole('button',{name:/采用|保存|核价|导出/}).count(),0);
  pass('ORDINARY_REFERENCE_BROWSER_TYPED_FEES_AND_TRACE');
  stage='RECALCULATE';
  await field('市场价 CA').fill('5');assert.equal(await page.getByTestId('ordinary-fee-result').count(),0);
  await button('试算普通施工取费').click();await page.getByTestId('ordinary-fee-result').waitFor();
  assert.equal(await page.getByTestId('ordinary-base').innerText(),'12.5');
  assert.equal(await page.getByTestId('ordinary-market').innerText(),'27.5');
  assert.equal(await page.getByTestId('ordinary-total').innerText(),'34.77');
  await field('专项税费').fill('1');assert.equal(await button('试算普通施工取费').isDisabled(),true);
  assert.equal(await page.getByTestId('ordinary-fee-result').count(),0);
  await field('专项税费').fill('0');await button('试算普通施工取费').click();await page.getByTestId('ordinary-fee-result').waitFor();
  pass('ORDINARY_REFERENCE_BROWSER_EDIT_INVALIDATES_AND_UNSUPPORTED_BLOCKED');
  if(process.env.WCP_VISUAL_DIR){mkdirSync(process.env.WCP_VISUAL_DIR,{recursive:true});await panel.screenshot({path:join(process.env.WCP_VISUAL_DIR,'ordinary-reference-1440.png'),animations:'disabled'});}
  stage='RESET';
  await button('清空参考输入').click();
  assert.equal(await button('试算基价与市场价').isDisabled(),true);assert.equal(await button('试算普通施工取费').isDisabled(),true);
  assert.equal(await page.getByTestId('ordinary-fee-result').count(),0);
  await button('关闭普通取费参考').click();await panel.waitFor({state:'detached'});
  await open.click();await panel.waitFor();
  assert.equal(await field('定额证据来源').inputValue(),'REFERENCE_ONLY');
  assert.equal(await page.getByTestId('ordinary-reference-source').count(),0);
  pass('ORDINARY_REFERENCE_BROWSER_RESET_AND_REOPEN_EXPLICIT');
  console.log('WCP-ORDINARY-REFERENCE-BROWSER TOTAL',count,'assertions');
}catch(e){
  const line=String(e.stack??'').match(/ordinary-reference-browser-smoke\.mjs:(\d+):(\d+)/);
  console.error('WCP-ORDINARY-REFERENCE-BROWSER FAIL',e.name,'stage='+stage,'line='+(line?.[1]??'unknown'));process.exitCode=1;
}finally{await browser.close();}
