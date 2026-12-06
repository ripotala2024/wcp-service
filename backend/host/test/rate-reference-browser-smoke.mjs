import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import {closeWorkbench,expireOpenedLease} from './browser-lease-fixture.mjs';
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
  stage='CONFIGURATION_CATALOG';
  const basePanel=page.getByRole('region',{name:'基础数据中心',exact:true});
  const configPath='**/api/v1/standards/configurations';
  let writes=0;
  const watchWrites=req=>{if(new URL(req.url()).pathname.startsWith('/api/v1/')&&req.method()!=='GET')writes++;};
  page.on('request',watchWrites);
  const read=page.waitForResponse(r=>r.request().method()==='GET'&&new URL(r.url()).pathname==='/api/v1/standards/configurations'&&r.status()===200);
  await page.getByRole('button',{name:'基础数据中心',exact:true}).click();
  const configs=(await (await read).json()).data;
  assert.deepEqual(configs.map(x=>x.id).sort(),['REF-COASTAL-BUDGET-01','SYNTH-COASTAL-BUDGET-01']);
  await basePanel.getByTestId('configuration-count').waitFor();
  const configRows=basePanel.getByTestId('configuration-row');
  assert.equal(await configRows.count(),configs.length);
  for(const c of configs){
    const row=basePanel.locator('[data-config-id='+JSON.stringify(c.id)+']');
    const content=await row.innerText();
    assert.ok(content.includes(c.profileCode)&&content.includes(c.revisionCode)&&content.includes(c.sourceRef));
    for(const field of ['quotaVersion','resourceVersion','ruleVersion'])assert.ok(content.includes(c[field]??'未绑定'));
    assert.equal(await row.getByTestId('configuration-adoption').innerText(),c.adoptionAllowed?'仅合成工程可采用':'不可采用');
    assert.equal(c.calculationAllowed,false);
    assert.equal(await row.getByTestId('configuration-calculation').innerText(),'行业计算未放行');
  }
  assert.equal(await basePanel.getByRole('button',{name:/导入|启用|采用|计算|修改|删除/}).count(),0);
  assert.equal(await page.getByRole('button',{name:'费率来源参考查询',exact:true}).isEnabled(),true);
  assert.equal(await page.getByTestId('project-manager-page').count(),0);
  for(const name of ['计价依据','定额调整类型','精度配置','工程类型'])await basePanel.getByRole('region',{name,exact:true}).waitFor();
  assert.match(await basePanel.getByTestId('base-adjustments-status').innerText(),/未接入/);
  assert.match(await basePanel.getByTestId('base-precision-status').innerText(),/未接入/);
  assert.match(await basePanel.getByTestId('base-types-status').innerText(),/未接入/);
  assert.equal(await basePanel.getByTestId('base-config-scope-row').count(),configs.length);
  assert.equal(writes,0);
  await captureVisual(page,basePanel,'base-data-configurations-1440');
  pass('BASE_DATA_ACTUAL_CONFIGURATIONS_NO_ADOPTION_OR_INDUSTRY_APPROVAL');
  stage='CONFIGURATION_FLAG_TAMPER';
  const wrongFlag=async route=>{
    const response=await route.fetch({maxRetries:0});assert.equal(response.status(),200);
    const body=await response.json();body.data=body.data.map(row=>row.evidenceKind==='REFERENCE_ONLY'?{...row,adoptionAllowed:true,calculationAllowed:true}:row);
    await route.fulfill({response,json:body});
  };
  await page.route(configPath,wrongFlag);
  try{
    await basePanel.getByRole('button',{name:'重新读取计价配置',exact:true}).click();
    await basePanel.getByRole('alert').filter({hasText:'目录版本或放行标记不一致'}).waitFor();
    assert.equal(await configRows.count(),0);assert.equal(await basePanel.getByTestId('configuration-count').count(),0);
    assert.equal(await basePanel.getByTestId('base-config-scope-row').count(),0);
  }finally{await page.unroute(configPath,wrongFlag);}
  await basePanel.getByRole('button',{name:'重新读取计价配置',exact:true}).click();
  await basePanel.getByTestId('configuration-count').waitFor();
  assert.equal(await configRows.count(),2);
  await page.getByRole('button',{name:'费率来源参考查询',exact:true}).click();await panel.waitFor();
  assert.equal(await basePanel.count(),0);
  assert.equal(await field('证据来源').inputValue(),'REFERENCE_ONLY');
  await panel.getByRole('button',{name:'关闭费率参考',exact:true}).click();
  await basePanel.getByTestId('configuration-count').waitFor();
  assert.equal(await panel.count(),0);assert.equal(await basePanel.getByTestId('base-config-scope-row').count(),2);
  assert.equal(await page.getByRole('navigation',{name:'主导航',exact:true}).getByRole('button',{name:'基础数据中心',exact:true}).getAttribute('aria-current'),'page');
  pass('BASE_DATA_REFERENCE_NAV_REOPENS_AUTHORIZED_CATALOG');
  await basePanel.getByRole('button',{name:'关闭基础数据中心',exact:true}).click();await basePanel.waitFor({state:'detached'});
  assert.equal(writes,0);page.off('request',watchWrites);
  pass('BASE_DATA_TAMPERED_APPROVAL_FLAGS_REJECTED_AND_RECOVERY');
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
  await captureVisual(page,panel,'rate-reference-1440');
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
