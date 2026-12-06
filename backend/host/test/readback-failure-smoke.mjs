import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import {closeWorkbench} from './browser-lease-fixture.mjs';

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


const projectName='Synthetic browser project',sectionName='Synthetic browser coastal section';
const context=await browser.newContext({viewport:{width:1440,height:960}});
const page=await context.newPage();page.setDefaultTimeout(20000);
let sectionId,stage='INITIAL';
function step(name){stage=name;console.log('WCP-READBACK STEP',name);}
const total=expected=>page.waitForFunction(v=>document.querySelector('[data-testid="current-total"]')?.textContent===v,expected);
const state=expected=>page.waitForFunction(v=>document.querySelector('[data-testid="calc-state"]')?.textContent===v,expected);
const status=text=>page.getByRole('status').filter({hasText:text}).waitFor();
async function committedThenReadFails(kind){
  step(kind.toUpperCase()+'_INSTALL_ROUTES');
  let committed=false,deniedReads=0,postCount=0,reply;
  const sectionPattern='**/api/v1/sections/'+sectionId;
  const postPattern=sectionPattern+'/'+(kind==='adopt'?'items':'calculations');
  const read=async route=>{
    if(committed&&route.request().method()==='GET'){deniedReads++;await route.abort('failed');}
    else await route.continue();
  };
  const write=async route=>{
    if(route.request().method()!=='POST'){await route.continue();return;}
    postCount++;
    const response=await route.fetch({maxRetries:0});
    reply=await response.json();
    committed=response.status()===200;
    await route.fulfill({response});
  };
  await page.route(sectionPattern,read);
  await page.route(postPattern,write);
  try{
    step(kind.toUpperCase()+'_COMMIT');
    await page.getByRole('button',{name:kind==='adopt'?'套用定额 SYNTH-ARITH-001':'执行计算',exact:true}).click();
    await status('服务端已确认'+(kind==='adopt'?'套额':'计算')+'，但回读失败');
    step(kind.toUpperCase()+'_CONFIRMED_READBACK_FAILURE');
    assert.equal(committed,true);assert.equal(postCount,1);assert.ok(deniedReads>0);
    step(kind.toUpperCase()+'_RESULT_HIDDEN');
    await total('—');await state('未同步 · 结果不可作为当前');
    assert.equal(await page.getByRole('button',{name:'重试原命令'}).count(),0);
    assert.equal(await page.getByRole('button',{name:'执行计算'}).isDisabled(),true);
    assert.equal(await page.getByRole('button',{name:'套用定额 SYNTH-ARITH-001'}).isDisabled(),true);
    step(kind.toUpperCase()+'_REPORT_DISABLED');
    await page.getByRole('button',{name:'单位工程报表',exact:true}).click();
    assert.equal(await page.getByRole('button',{name:'预览计算明细'}).isDisabled(),true);
    assert.equal(await page.getByRole('button',{name:'导出 Excel',exact:true}).isDisabled(),true);
    await page.getByRole('button',{name:'造价书',exact:true}).click();
    assert.equal(await page.getByLabel('工程量 1',{exact:true}).isDisabled(),true);
    pass('CONFIRMED_'+kind.toUpperCase()+'_READBACK_FAILURE_FAIL_CLOSED');
  }finally{
    await page.unroute(sectionPattern,read);await page.unroute(postPattern,write);
  }
  step(kind.toUpperCase()+'_RELOAD');
  await page.getByRole('button',{name:'从数据库重新读取'}).click();
  await state(kind==='adopt'?'STALE':'VALID');await total(kind==='adopt'?'—':'1425.60');
  assert.equal(await page.getByLabel('工程量 1',{exact:true}).isEnabled(),true);
  assert.equal(await page.getByRole('button',{name:'执行计算'}).isEnabled(),true);
  if(kind==='adopt'){
    await page.getByLabel('工程量 2',{exact:true}).waitFor();
    assert.equal(reply.data.inputRevision,'15');
  }else{
    assert.equal(reply.data.inputRevision,'14');
    await page.getByRole('button',{name:'单位工程报表',exact:true}).click();
    assert.equal(await page.getByRole('button',{name:'预览计算明细'}).isEnabled(),true);
    await page.getByRole('button',{name:'造价书',exact:true}).click();
  }
  pass('CONFIRMED_'+kind.toUpperCase()+'_READBACK_RECOVERY');
}
try{
  step('LOGIN');await signIn(page,'wcp_mvp_a','91001');
  step('OPEN_PROJECT');await page.getByRole('row').filter({has:page.getByRole('cell',{name:projectName,exact:true})}).getByRole('button',{name:'打开项目'}).click();
  await page.getByLabel('自动保存',{exact:true}).uncheck();
  const select=page.getByRole('combobox',{name:'单位工程',exact:true});
  await page.getByRole('option',{name:sectionName,exact:true}).waitFor({state:'attached'});
  step('SELECT_SECTION');
  const selected=await select.selectOption({label:sectionName});
  assert.equal(selected.length,1);assert.match(selected[0],/^[a-f0-9-]{36}$/);
  sectionId=selected[0];
  // React controls select.value from the asynchronously loaded section. The
  // selection event can temporarily restore the previous (empty) value.
  // Wait for the actual read model and controls to agree before reading it.
  step('WAIT_AUTHORITATIVE_SECTION');
  await state('VALID');await total('1425.60');
  await page.getByLabel('工程量 1',{exact:true}).waitFor();
  assert.equal(await select.inputValue(),sectionId);
  assert.equal(await page.getByRole('button',{name:'执行计算',exact:true}).isEnabled(),true);
  await committedThenReadFails('calculate');
  await committedThenReadFails('adopt');
  await closeWorkbench(page);
  console.log('WCP-READBACK-FAILURE TOTAL',count,'assertions');
}catch(e){
  // Report a fixed stage and the exact source line, never assertion values,
  // URLs, response bodies, credentials or full exception messages.
  const sourceLine=String(e.stack??'').match(/readback-failure-smoke\.mjs:(\d+):(\d+)/);
  console.error('WCP-READBACK-FAILURE FAIL after',count,'assertions:',e.name,'stage='+stage,'line='+(sourceLine?.[1]??'unknown'));
  process.exitCode=1;
}finally{await browser.close();}
