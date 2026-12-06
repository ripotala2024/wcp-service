import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import {closeWorkbench,expireOpenedLease} from './browser-lease-fixture.mjs';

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



const projectName='Synthetic browser project',sectionName='Synthetic capacity boundary section';
const context=await browser.newContext({viewport:{width:1440,height:960}});
const page=await context.newPage();page.setDefaultTimeout(20000);
let sectionId,stage='OPEN',peerContext;
const step=s=>{stage=s;console.log('WCP-AUTOSAVE STEP',s);};
const qty=(p,n)=>p.getByLabel('工程量 '+n,{exact:true});
const state=(p,expected)=>p.waitForFunction(v=>document.querySelector('[data-testid="calc-state"]')?.textContent===v,expected);
const status=(p,text)=>p.getByRole('status').filter({hasText:text}).waitFor();
async function open(p,manual=false){
  await p.getByRole('row').filter({has:p.getByRole('cell',{name:projectName,exact:true})}).getByRole('button',{name:'打开项目'}).click();
  if(manual)await p.getByLabel('自动保存',{exact:true}).uncheck();
  else assert.equal(await p.getByLabel('自动保存',{exact:true}).isChecked(),true);
  const select=p.getByRole('combobox',{name:'单位工程',exact:true});
  await p.getByRole('option',{name:sectionName,exact:true}).waitFor({state:'attached'});
  const selected=await select.selectOption({label:sectionName});
  assert.equal(selected.length,1);
  await qty(p,1).waitFor();
  assert.equal(await select.inputValue(),selected[0]);return selected[0];
}
async function journal(p){return p.evaluate(()=>{const keys=Object.keys(localStorage).filter(k=>k.startsWith('wcp:draft:v1:'));return keys.length===1?JSON.parse(localStorage.getItem(keys[0])):null;});}
async function waitClean(p,revision){
  await p.getByText('修订 '+revision,{exact:true}).waitFor();
  await p.waitForFunction(()=>!Object.keys(localStorage).some(k=>k.startsWith('wcp:draft:v1:')));
  await p.waitForFunction(()=>document.querySelector('[data-testid="autosave-state"]')?.textContent==='自动保存已开启');
}
try{
  await signIn(page,'wcp_mvp_a','91001');sectionId=await open(page);
  const pattern='**/api/v1/sections/'+sectionId+'/inputs';
  let requests=[];
  page.on('request',req=>{if(req.method()==='PATCH'&&req.url().endsWith('/sections/'+sectionId+'/inputs'))requests.push(req.postDataJSON());});
  step('DEBOUNCE');
  const cdp=await context.newCDPSession(page);
  await qty(page,1).fill('1');await qty(page,1).selectText();
  // Real Chromium composition path, not a claim of OS-specific IME testing.
  await cdp.send('Input.imeSetComposition',{text:'12',selectionStart:2,selectionEnd:2});
  await page.waitForFunction(()=>document.querySelector('[data-testid="autosave-state"]')?.textContent==='输入法编辑中 · 暂停保存');
  assert.equal(await qty(page,1).inputValue(),'12');
  assert.equal(await page.getByRole('button',{name:'保存输入',exact:true}).isDisabled(),true);
  await page.waitForTimeout(1800);assert.equal(requests.length,0);
  await cdp.send('Input.insertText',{text:'12'});
  await page.waitForFunction(()=>document.querySelector('[data-testid="autosave-state"]')?.textContent!=='输入法编辑中 · 暂停保存');
  assert.equal(await qty(page,1).inputValue(),'12');
  pass('AUTO_REAL_CHROMIUM_COMPOSITION_HOLDS_SUBMISSION');
  await qty(page,2).fill('3');
  await waitClean(page,'101');
  assert.equal(requests.length,1);assert.equal(requests[0].expectedRevision,'100');assert.equal(requests[0].changes.length,2);
  assert.equal(await qty(page,1).inputValue(),'12');assert.equal(await qty(page,2).inputValue(),'3');
  pass('AUTO_COALESCED_EXACT_DRAFT');
  step('OFFLINE_UNSENT');
  await context.setOffline(true);await qty(page,1).fill('13');
  await page.waitForFunction(()=>document.querySelector('[data-testid="autosave-state"]')?.textContent==='离线 · 本地保留');
  await page.waitForTimeout(1800);assert.equal(requests.length,1);
  const unsent=await journal(page);assert.equal(unsent.revision,'101');assert.equal(unsent.commandId,null);
  await context.setOffline(false);await waitClean(page,'102');
  assert.equal(requests.length,2);assert.equal(requests[1].expectedRevision,'101');
  assert.equal(await qty(page,1).inputValue(),'13');pass('AUTO_OFFLINE_RECONNECT_CAS');
  step('LOST_RESPONSE');
  let committed=false;
  const handler=async route=>{
    if(route.request().method()!=='PATCH'){await route.continue();return;}
    const response=await route.fetch({maxRetries:0});committed=response.status()===200;await route.abort('failed');
  };
  await page.route(pattern,handler);await qty(page,1).fill('14');await status(page,'未完成');
  assert.equal(committed,true);assert.equal(requests.length,3);
  const pending=await journal(page);assert.ok(pending.commandId);assert.equal(pending.revision,'102');
  await page.unroute(pattern,handler);
  await page.waitForTimeout(1800);assert.equal(requests.length,3);
  await context.setOffline(true);
  await page.waitForFunction(()=>document.querySelector('[data-testid="autosave-state"]')?.textContent==='离线 · 本地保留');
  await context.setOffline(false);await waitClean(page,'103');
  assert.equal(requests.length,4);assert.deepEqual(requests[3],requests[2]);assert.equal(requests[3].commandId,pending.commandId);
  pass('AUTO_RECONNECT_EXACT_RECEIPT_REPLAY');
  step('INVALID_VALUE');
  await qty(page,1).fill('14x');
  await page.waitForFunction(()=>document.querySelector('[data-testid="autosave-state"]')?.textContent?.includes('未通过校验'));
  await page.waitForTimeout(1800);assert.equal(requests.length,4);assert.equal((await journal(page)).commandId,null);
  await qty(page,1).fill('14');assert.equal(await journal(page),null);
  pass('AUTO_INVALID_DRAFT_NOT_SENT');
  step('INTERRUPTED_COMPOSITION');
  // Inject an interrupted lifecycle (no compositionend) in a real browser.
  // The actual input value is journaled via the ordinary controlled editor.
  await qty(page,1).fill('15');
  await qty(page,1).dispatchEvent('compositionstart',{data:'15'});
  await page.waitForFunction(()=>document.querySelector('[data-testid="autosave-state"]')?.textContent==='输入法编辑中 · 暂停保存');
  // Switch the React tab without a normal focus handoff, exercising the
  // disconnected-node observer as well as the blur fallback.
  await page.getByRole('button',{name:'工料机单价',exact:true}).evaluate(el=>el.click());
  await page.getByLabel('采用价格 1 LABOR',{exact:true}).waitFor();
  await page.waitForFunction(()=>document.querySelector('[data-testid="autosave-state"]')?.textContent==='自动保存暂停 · 可手动保存');
  await page.waitForTimeout(1800);assert.equal(requests.length,4);
  const interrupted=await journal(page);
  assert.equal(interrupted.commandId,null);assert.equal(interrupted.changes[0].value,'15');
  await page.getByRole('button',{name:'造价书',exact:true}).click();
  assert.equal(await qty(page,1).inputValue(),'15');
  await qty(page,1).fill('14');assert.equal(await journal(page),null);
  pass('AUTO_INTERRUPTED_COMPOSITION_PRESERVES_DRAFT_AND_RECOVERS');
  await cdp.detach();
  step('CONFLICT');
  peerContext=await browser.newContext();const peer=await peerContext.newPage();peer.setDefaultTimeout(20000);
  // Same authenticated user in a different browser context has no local lock
  // collision; the real server lease must independently enforce read-only.
  await signIn(peer,'wcp_mvp_a','91001');assert.equal(await open(peer,true),sectionId);
  await peer.getByRole('alert').filter({hasText:'服务端编辑权已被其他客户端占用'}).waitFor();
  assert.equal(await qty(peer,1).isDisabled(),true);
  assert.equal(await peer.getByRole('button',{name:'保存输入',exact:true}).isDisabled(),true);
  assert.equal(await peer.getByRole('button',{name:'执行计算'}).isDisabled(),true);
  assert.equal(await peer.getByRole('button',{name:'套用定额 SYNTH-ARITH-001'}).isDisabled(),true);
  assert.equal(await qty(peer,1).inputValue(),'14');
  pass('REMOTE_LEASE_OTHER_BROWSER_READ_ONLY');
  await closeWorkbench(peer);
  await context.setOffline(true);await qty(page,1).fill('15');
  // A suspended browser's server lease expires while its local journal survives.
  await expireOpenedLease(page);
  assert.equal(await open(peer,true),sectionId);
  await qty(peer,1).fill('16');await peer.getByRole('button',{name:'保存输入',exact:true}).click();await status(peer,'已保存');
  await peer.getByText('修订 104',{exact:true}).waitFor();await closeWorkbench(peer);
  await context.setOffline(false);
  await page.getByRole('alert').filter({hasText:'服务端编辑资格未确认'}).waitFor();
  await page.waitForTimeout(1800);assert.equal(requests.length,4);
  assert.equal(await qty(page,1).isDisabled(),true);
  pass('AUTO_EXPIRED_LEASE_RECONNECT_PAUSES');
  await page.getByRole('button',{name:'从数据库重新读取'}).click();
  await page.getByRole('heading',{name:'草稿修订冲突'}).waitFor();
  assert.equal(await qty(page,1).inputValue(),'16');const conflict=await journal(page);
  assert.equal(conflict.revision,'103');assert.equal(conflict.commandId,null);assert.equal(conflict.changes[0].value,'15');
  await page.waitForTimeout(1800);assert.equal(requests.length,4);assert.equal(await page.getByRole('button',{name:'执行计算'}).isDisabled(),true);
  pass('AUTO_CONFLICT_NO_OVERWRITE_OR_LOOP');
  step('REAPPLY_HOLD');
  await page.getByRole('button',{name:'核对后重新应用草稿',exact:true}).click();
  await page.getByRole('dialog',{name:'确认重新应用草稿',exact:true}).getByRole('button',{name:'确认重新应用',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('[data-testid="autosave-state"]')?.textContent?.includes('自动保存暂停'));
  await page.waitForTimeout(1800);assert.equal(requests.length,4);assert.equal(await qty(page,1).inputValue(),'15');
  await page.getByRole('button',{name:'保存输入',exact:true}).click();await waitClean(page,'105');
  assert.equal(requests.length,5);assert.equal(await qty(page,1).inputValue(),'15');
  pass('AUTO_REAPPLIED_DRAFT_REQUIRES_EXPLICIT_SAVE');
  step('SIBLING_JOURNAL_PRESERVE');
  // Same-origin sibling writes a replacement journal while a real confirmed
  // PATCH is waiting to reach the first tab. Replay an existing command to
  // keep the original DB revision/receipt totals unchanged.
  const sibling=await context.newPage();
  await sibling.goto(base);
  await page.getByLabel('自动保存',{exact:true}).uncheck();
  await qty(page,1).fill('16');
  const draftBefore=await journal(page);
  assert.equal(draftBefore.revision,'105');
  const storageKey=await page.evaluate(()=>Object.keys(localStorage).find(k=>k.startsWith('wcp:draft:v1:')));
  // Restore the last real command into the journal, then reopen to replay it.
  const last=requests[4];
  const replay={revision:last.expectedRevision,changes:last.changes,commandId:last.commandId};
  await sibling.evaluate(({key,entry})=>localStorage.setItem(key,JSON.stringify(entry)),{key:storageKey,entry:replay});
  await page.getByRole('button',{name:'从数据库重新读取'}).click();
  await page.getByRole('button',{name:'重试原命令'}).waitFor();
  const replacement={revision:'105',changes:draftBefore.changes,commandId:null};
  const swap=async route=>{
    if(route.request().method()!=='PATCH'){await route.continue();return;}
    assert.deepEqual(route.request().postDataJSON(),last);
    const response=await route.fetch({maxRetries:0});
    assert.equal(response.status(),200);
    await sibling.evaluate(({key,entry})=>localStorage.setItem(key,JSON.stringify(entry)),{key:storageKey,entry:replacement});
    await route.fulfill({response});
  };
  await page.route(pattern,swap);
  await page.getByRole('button',{name:'重试原命令'}).click();
  await status(page,'已保存');
  await page.unroute(pattern,swap);
  assert.deepEqual(await journal(page),replacement);
  assert.equal(await qty(page,1).inputValue(),'16');
  assert.equal(requests.length,6);
  assert.equal(await page.getByRole('button',{name:'执行计算'}).isDisabled(),true);
  await sibling.close();
  pass('CONFIRMED_REPLAY_PRESERVES_REPLACEMENT_JOURNAL');
  step('SAME_BROWSER_SECTION_LEASE');
  const otherTab=await context.newPage();otherTab.setDefaultTimeout(20000);
  let otherWrites=0;
  otherTab.on('request',req=>{if(req.method()==='PATCH'&&req.url().endsWith('/sections/'+sectionId+'/inputs'))otherWrites++;});
  await signIn(otherTab,'wcp_mvp_a','91001');
  assert.equal(await open(otherTab,true),sectionId);
  await otherTab.getByRole('alert').filter({hasText:'本地编辑权不可用'}).waitFor();
  assert.equal(await qty(otherTab,1).inputValue(),'15');
  assert.equal(await qty(otherTab,1).isDisabled(),true);
  assert.equal(await otherTab.getByRole('button',{name:'保存输入',exact:true}).isDisabled(),true);
  assert.equal(await otherTab.getByRole('button',{name:'执行计算'}).isDisabled(),true);
  assert.equal(await otherTab.getByLabel('自动保存',{exact:true}).isDisabled(),true);
  assert.deepEqual(await journal(otherTab),replacement);
  pass('SIBLING_TAB_READ_ONLY_JOURNAL_UNCHANGED');
  await closeWorkbench(page);await page.close();
  await otherTab.waitForFunction(async()=>!(await navigator.locks.query()).held.some(v=>v.name.startsWith('wcp:journal-lease:')));
  await otherTab.getByRole('button',{name:'从数据库重新读取'}).click();
  await otherTab.waitForFunction(()=>!document.querySelector('input[aria-label="工程量 1"]')?.disabled);
  assert.equal(await qty(otherTab,1).inputValue(),'16');
  assert.deepEqual(await journal(otherTab),replacement);
  assert.equal(otherWrites,0);
  await closeWorkbench(otherTab);await otherTab.close();
  pass('TAB_CLOSE_RELEASE_AND_EXPLICIT_DRAFT_RECOVERY');
  console.log('WCP-AUTOSAVE TOTAL',count,'assertions');
}catch(e){
  const line=String(e.stack??'').match(/autosave-smoke\.mjs:(\d+):(\d+)/);
  console.error('WCP-AUTOSAVE FAIL after',count,'assertions:',e.name,'stage='+stage,'line='+(line?.[1]??'unknown'));
  process.exitCode=1;
}finally{if(peerContext)await peerContext.close();await browser.close();}
