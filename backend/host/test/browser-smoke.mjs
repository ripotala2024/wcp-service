import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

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
const context = await browser.newContext();
const page = await context.newPage();
page.setDefaultTimeout(20000);
const projectName = 'Synthetic browser project';
try {
  await signIn(page, 'wcp_mvp_a', '91001');
  await page.getByRole('cell', { name: 'Synthetic A project', exact: true }).waitFor();
  pass('REAL_LIST');
  const table=page.getByRole('table',{name:'已授权项目列表',exact:true});
  const names=()=>table.locator('tbody tr td:first-child').allTextContents();
  const original=await names();assert.ok(original.includes('Synthetic A project'));
  const filter=page.getByLabel('搜索项目名称',{exact:true}),stage=page.getByLabel('项目阶段',{exact:true});
  const order=page.getByLabel('项目排序',{exact:true}),clear=page.getByRole('button',{name:'清除筛选',exact:true});
  let listRequests=0;
  const countList=req=>{if(req.method()==='GET'&&new URL(req.url()).pathname==='/api/v1/projects')listRequests++;};
  page.on('request',countList);
  await filter.fill('  ＳＹＮＴＨＥＴＩＣ A PROJECT  ');
  assert.deepEqual(await names(),original.filter(n=>n.toLocaleLowerCase('zh-CN').includes('synthetic a project')));
  assert.equal(await page.getByRole('cell',{name:'Synthetic B project',exact:true}).count(),0);
  await filter.fill('missing-project-filter-fixture');
  assert.equal(await table.locator('tbody tr').count(),0);
  assert.match(await page.getByTestId('project-list-empty').innerText(),/没有找到项目/);
  assert.equal(await page.getByTestId('project-list-count').innerText(),'显示 0 / '+original.length+' 个项目');
  await clear.click();assert.deepEqual(await names(),original);
  assert.equal(await filter.evaluate(el=>el===document.activeElement),true);
  assert.equal(listRequests,0);pass('PROJECT_AUTHORIZED_LOCAL_SEARCH_EMPTY_AND_CLEAR');
  const stages=await table.locator('tbody tr td:nth-child(2)').allTextContents();
  const options=await stage.locator('option').evaluateAll(rows=>rows.map(o=>o.value).filter(Boolean));
  assert.deepEqual([...options].sort(),[...new Set(stages)].sort());assert.ok(options.length);
  await stage.selectOption(options[0]);
  assert.deepEqual(await names(),original.filter((_,i)=>stages[i]===options[0]));
  await clear.click();await order.selectOption('name-desc');
  const collator=new Intl.Collator('zh-CN',{numeric:true,sensitivity:'base'});
  assert.deepEqual(await names(),[...original].sort((a,b)=>-collator.compare(a,b)));
  await order.selectOption('name-asc');assert.deepEqual(await names(),[...original].sort((a,b)=>collator.compare(a,b)));
  await clear.click();assert.deepEqual(await names(),original);
  assert.equal(listRequests,0);page.off('request',countList);
  pass('PROJECT_ACTUAL_STAGE_AND_STABLE_ORDER_FILTER');
  await filter.fill('hide-new-project-fixture');
  await page.getByLabel('预算项目名称').fill(projectName);
  await page.getByRole('button', { name: '创建项目 / 重试' }).click();
  await page.getByRole('cell', { name: projectName, exact: true }).waitFor();
  pass('REAL_CREATE');
  assert.equal(await filter.inputValue(),'');assert.equal(await clear.isDisabled(),true);
  pass('PROJECT_CREATE_READBACK_REVEALS_NEW_ROW');
  assert.equal(await page.evaluate(() => localStorage.length + sessionStorage.length), 0);
  pass('NO_PERSISTED_BROWSER_SESSION');
  await signIn(page, 'wcp_mvp_a', '91001');
  await page.getByRole('cell', { name: projectName, exact: true }).waitFor();
  assert.equal(await page.getByRole('cell', { name: projectName, exact: true }).count(), 1);
  pass('REOPEN_FROM_DATABASE');
  await signIn(page, 'wcp_mvp_other', '91001');
  assert.equal(await page.locator('tbody tr').count(), 0);
  assert.match(await page.getByTestId('project-list-empty').innerText(),/暂无可访问项目/);
  assert.equal(await page.getByLabel('搜索项目名称',{exact:true}).inputValue(),'');
  pass('SAME_TENANT_UNGRANTED');
  await signIn(page, 'wcp_mvp_b', '91002');
  await page.getByRole('cell', { name: 'Synthetic B project', exact: true }).waitFor();
  assert.equal(await page.getByRole('cell', { name: projectName, exact: true }).count(), 0);
  await page.getByLabel('搜索项目名称',{exact:true}).fill(projectName);
  assert.equal(await page.getByRole('table',{name:'已授权项目列表',exact:true}).locator('tbody tr').count(),0);
  assert.match(await page.getByTestId('project-list-empty').innerText(),/没有找到项目/);
  await page.getByRole('button',{name:'清除筛选',exact:true}).click();
  await page.getByRole('cell',{name:'Synthetic B project',exact:true}).waitFor();
  pass('FOREIGN_TENANT_HIDDEN');
  console.log('WCP-BROWSER TOTAL', count, 'assertions');
} catch (e) {
  // Do not emit Playwright's arbitrary DOM/credential-bearing error context.
  console.error('WCP-BROWSER FAIL after', count, 'assertions:', e.name);
  process.exitCode = 1;
} finally {
  await browser.close();
}
