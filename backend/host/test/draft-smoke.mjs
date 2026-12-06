import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import {captureVisual} from '../tools/visual-evidence.mjs';
import {closeWorkbench,expireOpenedLease} from './browser-lease-fixture.mjs';

// Test-only pinned Playwright installed outside the application lockfile.
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.WCP_PLAYWRIGHT_MODULE);
const base = 'http://127.0.0.1:4173';
const browser = await chromium.launch({ headless: true });
let count = 0,stage='INITIAL';
function step(label){stage=label;console.log('WCP-DRAFT STEP',label);}
function pass(label) { count++; console.log('WCP-BROWSER', label, 'PASS'); }
async function signIn(page, user, tenant, alreadyAtLogin=false) {
  step('LOGIN_PAGE_'+user);
  // The explicit exit action already loaded a fresh login form. Avoid a
  // concurrent navigation while that form's CAPTCHA request is in flight.
  // For other login/reopen paths first finish navigating, then explicitly
  // refresh the CAPTCHA on the new document and use only that response.
  if(!alreadyAtLogin)await page.goto(base);
  await page.getByRole('heading',{name:'登录',exact:true}).waitFor();
  const image=page.getByRole('img',{name:'登录验证码'});
  await image.waitFor({state:'visible'});
  await page.waitForFunction(()=>{const img=document.querySelector('img[alt="登录验证码"]');return Boolean(img?.complete&&img.naturalWidth>0);});
  step('CAPTCHA_REFRESH_'+user);
  const pending=page.waitForResponse(r=>r.url().includes('/jeecg-boot/sys/randomImage/')&&r.request().method()==='GET'&&r.status()===200);
  await page.getByRole('button',{name:'刷新',exact:true}).click();
  const response=await pending;
  const captchaImage=(await response.json()).result;
  assert.equal(typeof captchaImage,'string');
  await page.waitForFunction(expected=>{const img=document.querySelector('img[alt="登录验证码"]');return img?.getAttribute('src')===expected&&img.complete&&img.naturalWidth>0;},captchaImage);
  const key = new URL(response.url()).pathname.split('/').at(-1);
  const prefix = createHash('md5').update(key + process.env.WCP_SIGNATURE_SECRET).digest('hex');
  const keys = execFileSync('docker', ['exec', 'wcp-mvp-redis', 'redis-cli', '--scan', '--pattern', prefix + '*'], { encoding: 'utf8' }).trim().split('\n');
  assert.equal(keys.length, 1);
  const code = keys[0].slice(prefix.length);
  assert.match(code, /^[a-z0-9]{4}$/);
  step('CAPTCHA_READY_'+user);
  await page.getByRole('img', { name: '登录验证码' }).waitFor();
  assert.equal(await page.getByRole('img', { name: '登录验证码' }).evaluate(i => i.complete && i.naturalWidth > 0), true);
  await page.getByLabel('账号').fill(user);
  await page.getByLabel('密码').fill(process.env.WCP_PROBE_PASSWORD);
  await page.getByLabel('企业 ID').fill(tenant);
  await page.getByLabel('验证码', { exact: true }).fill(code);
  step('SUBMIT_LOGIN_'+user);
  const submitted=page.waitForResponse(r=>r.url().includes('/jeecg-boot/sys/login')&&r.request().method()==='POST');
  await page.getByRole('button', { name: '登录', exact: true }).click();
  const loginResponse=await submitted;
  const loginBody=await loginResponse.json();
  assert.equal(loginResponse.status(),200);
  assert.equal(loginBody.success,true);
  step('WAIT_PROJECT_LIST_'+user);
  await page.getByRole('heading', { name: '项目列表' }).waitFor();
  pass('LOGIN_' + user);
}


const context=await browser.newContext({viewport:{width:1440,height:960}});
const page=await context.newPage();page.setDefaultTimeout(20000);
const projectName='Synthetic browser project', sectionName='Synthetic browser coastal section';
async function open(p) {
  await p.getByRole('row').filter({has:p.getByRole('cell',{name:projectName,exact:true})}).getByRole('button',{name:'打开项目'}).click();
  await p.getByLabel('自动保存',{exact:true}).uncheck();
  await p.getByRole('option',{name:sectionName,exact:true}).waitFor({state:'attached'});
  await p.getByRole('combobox',{name:'单位工程',exact:true}).selectOption({label:sectionName});
  await p.getByLabel('工程量 1',{exact:true}).waitFor();
}
async function status(p,value){await p.getByRole('status').filter({hasText:value}).waitFor();}
async function saved(p){await status(p,'已保存');}
async function value(p){return p.getByLabel('工程量 1',{exact:true}).inputValue();}
async function set(p,v){await p.getByLabel('工程量 1',{exact:true}).fill(v);}
async function journal(p){return p.evaluate(()=>{const keys=Object.keys(localStorage);return keys.length===1&&keys[0].startsWith('wcp:draft:v1:')?JSON.parse(localStorage.getItem(keys[0])):null;});}
function sql(statement){execFileSync('docker',['exec','-i','-e','MYSQL_PWD','wcp-mvp-mysql','mysql','-uroot','jeecg-boot'],{input:statement,stdio:['pipe','ignore','pipe']});}
let second,grant=false,nativeConfirmCount=0;
page.on('dialog',d=>{if(d.type()==='confirm'||d.type()==='alert'||d.type()==='prompt')nativeConfirmCount++;void d.dismiss();});
async function cancelDialog(trigger,title,capture=true){
  await trigger.click();
  const dialog=page.getByRole('dialog',{name:title,exact:true});await dialog.waitFor({state:'visible'});
  assert.equal(await dialog.getByRole('button',{name:'取消',exact:true}).evaluate(el=>el===document.activeElement),true);
  if(capture&&title==='确认离开工作台')await captureVisual(page,dialog,'book-confirm-1440');
  await page.keyboard.press('Escape');await dialog.waitFor({state:'detached'});
  assert.equal(await trigger.evaluate(el=>el===document.activeElement),true);
}
const revoke="DELETE FROM wcp_project_grant WHERE tenant_id=91001 AND user_id='wcp_mvp_other' AND project_id IN (SELECT id FROM wcp_project WHERE tenant_id=91001 AND name='Synthetic browser project')";
try {
  await signIn(page,'wcp_mvp_a','91001');await open(page);
  assert.equal(await value(page),'250');
  // Simulate storage failure only for this synthetic draft. Cancel preserves
  // the volatile edit; restore storage before exercising the old offline flow.
  await page.evaluate(()=>{
    const original=Storage.prototype.setItem;
    Storage.prototype.setItem=function(key,value){
      if(String(key).startsWith('wcp:draft:v1:'))throw new Error('SYNTHETIC_STORAGE_FAILURE');
      return original.call(this,key,value);
    };
    window.wcpRestoreTestStorage=()=>{Storage.prototype.setItem=original;delete window.wcpRestoreTestStorage;};
  });
  try{
    await set(page,'251');await status(page,'本地草稿存储失败');
    await cancelDialog(page.getByRole('button',{name:'关闭工作台',exact:true}),'确认离开工作台');
    assert.equal(await value(page),'251');
    await cancelDialog(page.getByRole('button',{name:'清除本地会话',exact:true}),'确认清除本地会话');
    assert.equal(await value(page),'251');assert.equal(await journal(page),null);
    const mainNav=page.getByRole('navigation',{name:'主导航',exact:true});
    await cancelDialog(mainNav.getByRole('button',{name:'项目管理',exact:true}),'确认离开工作台',false);
    await cancelDialog(mainNav.getByRole('button',{name:'基础数据中心',exact:true}),'确认离开工作台',false);
    assert.equal(await value(page),'251');assert.equal(await journal(page),null);
    assert.equal(await page.getByTestId('project-manager-page').count(),0);
    assert.equal(await mainNav.getByRole('button',{name:'计价工作台',exact:true}).getAttribute('aria-current'),'page');
    pass('APPLICATION_NAV_VOLATILE_DRAFT_CANCEL_PRESERVES_WORKBENCH');
    pass('VOLATILE_DRAFT_CANCEL_AND_FOCUS');
  }finally{await page.evaluate(()=>window.wcpRestoreTestStorage?.());}
  await set(page,'250');assert.equal(await journal(page),null);
  await context.setOffline(true);await set(page,'300');
  await page.getByRole('button',{name:'保存输入'}).click();await status(page,'未完成');
  const pending=await journal(page);assert.equal(pending.revision,'3');assert.ok(pending.commandId);
  assert.deepEqual(Object.keys(pending).sort(),['changes','commandId','revision']);pass('OFFLINE_SAVE_JOURNAL');
  await context.setOffline(false);
  const exit=page.getByRole('button',{name:'清除本地会话',exact:true});
  await cancelDialog(exit,'确认清除本地会话');
  assert.deepEqual(await journal(page),pending);assert.equal(await page.getByRole('button',{name:'重试原命令'}).count(),1);
  await exit.click();const exitDialog=page.getByRole('dialog',{name:'确认清除本地会话',exact:true});
  await exitDialog.getByRole('button',{name:'确认退出',exact:true}).click();
  await page.getByRole('heading',{name:'登录',exact:true}).waitFor();
  assert.deepEqual(await journal(page),pending);pass('SESSION_EXIT_PRESERVES_PENDING_JOURNAL');
  // Same browser origin, same granted project, different verified account: no draft restore.
  sql("INSERT INTO wcp_project_grant(tenant_id,project_id,user_id) SELECT tenant_id,id,'wcp_mvp_other' FROM wcp_project WHERE tenant_id=91001 AND name='Synthetic browser project'");grant=true;
  await signIn(page,'wcp_mvp_other','91001',true);step('OPEN_OTHER_ACCOUNT_PROJECT');await open(page);
  assert.equal(await value(page),'250');assert.equal(await page.getByRole('button',{name:'重试原命令'}).count(),0);
  assert.equal((await journal(page)).commandId,pending.commandId);pass('OTHER_ACCOUNT_DRAFT_ISOLATION');
  await closeWorkbench(page);
  sql(revoke);grant=false;
  await signIn(page,'wcp_mvp_a','91001');step('REOPEN_PENDING_PROJECT');await open(page);
  assert.equal(await value(page),'300');assert.equal((await journal(page)).commandId,pending.commandId);pass('REOPEN_PENDING_DRAFT');
  await page.getByRole('button',{name:'重试原命令'}).click();await saved(page);
  assert.equal(await value(page),'300');assert.equal(await journal(page),null);pass('RETRY_SAVED');
  await set(page,'400');
  let committed=false;
  const pattern='**/api/v1/sections/*/inputs';
  const handler=async route=>{
    if(route.request().method()!=='PATCH'){await route.continue();return;}
    const response=await route.fetch({maxRetries:0});
    committed=response.status()===200;await route.abort('failed');
  };
  await page.route(pattern,handler);await page.getByRole('button',{name:'保存输入'}).click();await status(page,'未完成');
  assert.equal(committed,true);const lost=await journal(page);assert.ok(lost.commandId);await page.unroute(pattern,handler);
  await closeWorkbench(page);
  await signIn(page,'wcp_mvp_a','91001');await open(page);
  await page.getByRole('heading',{name:'草稿修订冲突'}).waitFor();
  assert.equal((await journal(page)).commandId,lost.commandId);
  await page.getByRole('button',{name:'重试原命令'}).click();await saved(page);
  assert.equal(await value(page),'400');assert.equal(await journal(page),null);pass('LOST_RESPONSE_EXACT_REPLAY');
  second=await browser.newContext();const peer=await second.newPage();peer.setDefaultTimeout(20000);
  // Existing draft on the first client outlives its lease. The peer can
  // acquire only after expiry, publish, then explicitly hand off.
  await context.setOffline(true);await set(page,'600');
  await page.getByRole('button',{name:'保存输入'}).click();await status(page,'未完成');
  assert.ok((await journal(page)).commandId);await expireOpenedLease(page);
  await signIn(peer,'wcp_mvp_a','91001');await open(peer);await set(peer,'700');
  await peer.getByRole('button',{name:'保存输入'}).click();await saved(peer);
  await closeWorkbench(peer);
  await context.setOffline(false);
  await page.getByRole('alert').filter({hasText:'服务端编辑资格未确认'}).waitFor();
  assert.ok((await journal(page)).commandId);
  await page.getByRole('button',{name:'从数据库重新读取'}).click();
  await page.getByRole('heading',{name:'草稿修订冲突'}).waitFor();
  // Reacquired edit qualification does not authorize an old input revision.
  await page.getByRole('button',{name:'重试原命令'}).click();
  await status(page,'REVISION_CONFLICT');
  await page.getByRole('button',{name:'重试原命令'}).waitFor({state:'detached'});
  await page.getByRole('heading',{name:'草稿修订冲突'}).waitFor();assert.equal(await value(page),'700');
  const conflict=await journal(page);assert.equal(conflict.changes[0].value,'600');assert.equal(conflict.commandId,null);
  assert.equal(await page.getByRole('button',{name:'保存输入'}).isEnabled(),false);pass('REVISION_CONFLICT_NO_OVERWRITE');
  step('CONFLICT_CONFIRM_CANCEL');
  const discard=page.getByRole('button',{name:'放弃本地草稿',exact:true});
  await cancelDialog(discard,'确认放弃本地草稿');
  assert.deepEqual(await journal(page),conflict);assert.equal(await value(page),'700');
  const reapply=page.getByRole('button',{name:'核对后重新应用草稿',exact:true});
  await cancelDialog(reapply,'确认重新应用草稿');
  assert.deepEqual(await journal(page),conflict);assert.equal(await value(page),'700');
  assert.equal(await page.getByRole('button',{name:'保存输入'}).isDisabled(),true);
  pass('CONFLICT_CONFIRM_CANCEL_AND_FOCUS');
  await reapply.click();const reapplyDialog=page.getByRole('dialog',{name:'确认重新应用草稿',exact:true});
  await reapplyDialog.getByRole('button',{name:'确认重新应用',exact:true}).click();
  await reapplyDialog.waitFor({state:'detached'});
  assert.equal(await value(page),'600');await page.getByRole('button',{name:'保存输入'}).click();await saved(page);
  assert.equal(await journal(page),null);pass('EXPLICIT_REAPPLY');
  assert.equal(nativeConfirmCount,0);pass('NO_NATIVE_CONFIRM_ALERT_PROMPT');
  await closeWorkbench(page);
  console.log('WCP-DRAFT TOTAL',count,'assertions');
} catch(e){
  const sourceLine=String(e.stack??'').match(/draft-smoke\.mjs:(\d+):(\d+)/);
  console.error('WCP-DRAFT FAIL after',count,'assertions:',e.name,'stage='+stage,'line='+(sourceLine?.[1]??'unknown'));
  process.exitCode=1;
}
finally{if(grant)sql(revoke);if(second)await second.close();await browser.close();}
