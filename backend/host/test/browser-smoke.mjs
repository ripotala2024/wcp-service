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
  await page.getByLabel('预算项目名称').fill(projectName);
  await page.getByRole('button', { name: '创建项目 / 重试' }).click();
  await page.getByRole('cell', { name: projectName, exact: true }).waitFor();
  pass('REAL_CREATE');
  assert.equal(await page.evaluate(() => localStorage.length + sessionStorage.length), 0);
  pass('NO_PERSISTED_BROWSER_SESSION');
  await signIn(page, 'wcp_mvp_a', '91001');
  await page.getByRole('cell', { name: projectName, exact: true }).waitFor();
  assert.equal(await page.getByRole('cell', { name: projectName, exact: true }).count(), 1);
  pass('REOPEN_FROM_DATABASE');
  await signIn(page, 'wcp_mvp_other', '91001');
  assert.equal(await page.locator('tbody tr').count(), 0);
  pass('SAME_TENANT_UNGRANTED');
  await signIn(page, 'wcp_mvp_b', '91002');
  await page.getByRole('cell', { name: 'Synthetic B project', exact: true }).waitFor();
  assert.equal(await page.getByRole('cell', { name: projectName, exact: true }).count(), 0);
  pass('FOREIGN_TENANT_HIDDEN');
  console.log('WCP-BROWSER TOTAL', count, 'assertions');
} catch (e) {
  // Do not emit Playwright's arbitrary DOM/credential-bearing error context.
  console.error('WCP-BROWSER FAIL after', count, 'assertions:', e.name);
  process.exitCode = 1;
} finally {
  await browser.close();
}
