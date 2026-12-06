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
const pageErrors=[];page.on('pageerror',()=>pageErrors.push('PAGE_ERROR'));
async function screenshot(name){await captureVisual(page,page.getByRole('region',{name:'项目工作台',exact:true}),name);}
const projectName='Synthetic browser project', sectionName='Synthetic browser coastal section';
async function openProject() {
  await page.getByRole('row').filter({has:page.getByRole('cell',{name:projectName,exact:true})}).getByRole('button',{name:'打开项目'}).click();
  await page.getByLabel('自动保存',{exact:true}).uncheck();
  await page.getByLabel('单位工程名称').waitFor();
}
async function status(text) { await page.getByRole('status').filter({hasText:text}).waitFor(); }
async function total(expected) { await page.waitForFunction(v=>document.querySelector('[data-testid="current-total"]')?.textContent===v,expected); }
async function openQuantityCell(){
  const canvas=page.getByTestId('professional-book-grid').locator('canvas').first();
  await canvas.waitFor({state:'visible'});
  const bounds=await canvas.boundingBox();assert.ok(bounds&&bounds.width>772);
  // Frozen index/code columns and explicit 72+155+240+80+100+125 widths.
  await page.mouse.dblclick(bounds.x+709,bounds.y+44);
  const input=page.getByTestId('vtable-quantity-editor');await input.waitFor({state:'visible'});return input;
}
try {
  await signIn(page,'wcp_mvp_a','91001');
  await captureVisual(page,page.getByRole('main'),'project-list-1440');
  await page.getByLabel('搜索项目名称',{exact:true}).fill('missing-visual-project-fixture');
  assert.equal(await page.getByRole('table',{name:'已授权项目列表',exact:true}).locator('tbody tr').count(),0);
  await captureVisual(page,page.getByRole('main'),'project-empty-1440');
  await page.getByRole('button',{name:'清除筛选',exact:true}).click();
  const expandProject=page.getByRole('button',{name:'展开单位工程 '+projectName,exact:true});
  const collapseProject=page.getByRole('button',{name:'折叠单位工程 '+projectName,exact:true});
  const disclosed=page.getByRole('region',{name:'单位工程列表 '+projectName,exact:true});
  let prematureLeases=0;
  const countPrematureLease=req=>{if(req.method()==='POST'&&req.url().includes('/edit-lease/acquire'))prematureLeases++;};
  page.on('request',countPrematureLease);
  await expandProject.click();await disclosed.getByText('此项目暂无已读取单位工程，请打开项目创建。',{exact:true}).waitFor();
  assert.equal(await collapseProject.getAttribute('aria-expanded'),'true');
  assert.equal(await disclosed.getByTestId('project-section-row').count(),0);
  await collapseProject.click();await disclosed.waitFor({state:'detached'});
  assert.equal(prematureLeases,0);page.off('request',countPrematureLease);
  pass('PROJECT_SECTION_DISCLOSURE_EMPTY_NO_LEASE');
  await openProject();
  assert.equal(await page.getByTestId('project-manager-page').count(),0);
  assert.equal(await page.getByRole('navigation',{name:'主导航',exact:true}).getByRole('button',{name:'计价工作台',exact:true}).getAttribute('aria-current'),'page');
  await page.getByLabel('单位工程名称').fill(sectionName);
  await page.getByRole('button',{name:'创建单位工程',exact:true}).click();
  await page.getByRole('button',{name:'套用定额 SYNTH-ARITH-001'}).waitFor();pass('REAL_SECTION');
  await screenshot('book-empty-1440');
  await page.getByRole('button',{name:'套用定额 SYNTH-ARITH-001'}).click();await status('已套额');
  await page.getByLabel('工程量 1',{exact:true}).fill('249');pass('REAL_ADOPTION');
  await page.getByRole('button',{name:'专业表格',exact:true}).click();
  let cell=await openQuantityCell();assert.equal(await cell.inputValue(),'249');
  await cell.fill('250');
  // Let an actual 30-second heartbeat renew on the host, while deliberately
  // holding its HTTP response. A healthy lease must not close the editor.
  const renewPattern='**/api/v1/sections/*/edit-lease/renew';
  let resumeRenew,observedRenew,rejectRenew,renewTimeout;
  const renewGate=new Promise(resolve=>{resumeRenew=resolve;});
  const seenRenew=new Promise((resolve,reject)=>{observedRenew=resolve;rejectRenew=reject;});
  seenRenew.catch(()=>{});
  const holdRenew=async route=>{
    try{
      const response=await route.fetch({maxRetries:0});
      assert.equal(response.status(),200);
      const original=route.request().postDataJSON(),renewed=(await response.json()).data;
      assert.equal(renewed.leaseId,original.leaseId);assert.equal(renewed.fence,original.fence);
      observedRenew();
      await renewGate;
      await route.fulfill({response});
    }catch(err){rejectRenew(err);await route.abort('failed').catch(()=>{});}
  };
  await page.route(renewPattern,holdRenew);
  try{
    await Promise.race([seenRenew,new Promise((_,reject)=>{renewTimeout=setTimeout(()=>reject(new Error('HEARTBEAT_NOT_OBSERVED')),40000);})]);
    await page.waitForTimeout(150);
    assert.equal(await cell.isEnabled(),true);
    assert.equal(await cell.inputValue(),'250');
    assert.equal(await cell.evaluate(el=>document.activeElement===el),true);
    const delivered=page.waitForResponse(r=>r.url().endsWith('/edit-lease/renew')&&r.request().method()==='POST');
    resumeRenew();assert.equal((await delivered).status(),200);
    assert.equal(await cell.isEnabled(),true);assert.equal(await cell.inputValue(),'250');
    pass('BACKGROUND_LEASE_RENEW_PRESERVES_ACTIVE_EDITOR');
  }finally{clearTimeout(renewTimeout);resumeRenew();await page.unroute(renewPattern,holdRenew);}
  await cell.press('Enter');await cell.waitFor({state:'detached'});
  assert.equal(await page.getByLabel('专业表格工程量',{exact:true}).inputValue(),'250');
  const journal=await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('wcp:draft:v1:')).map(k=>JSON.parse(localStorage.getItem(k))));
  assert.equal(journal.length,1);assert.ok(journal[0].changes.some(c=>c.type==='SET_QUANTITY'&&c.value==='250'));
  await page.getByRole('button',{name:'可访问表格',exact:true}).click();
  assert.equal(await page.getByLabel('工程量 1',{exact:true}).inputValue(),'250');pass('VTABLE_DIRECT_EDIT_JOURNAL_BEFORE_REAL_SAVE');
  await page.getByRole('button',{name:'工料机单价',exact:true}).click();
  await page.getByRole('button',{name:'采用全部标准基价'}).click();
  await page.getByRole('button',{name:'施工取费',exact:true}).click();
  await page.getByLabel('计取状态').selectOption('ENABLED');
  await page.getByRole('button',{name:'专业取费表',exact:true}).click();
  const feeCanvas=page.getByTestId('professional-fee-grid').locator('canvas').first();
  await feeCanvas.waitFor({state:'visible'});
  async function openFeeCell(){
    const bounds=await feeCanvas.boundingBox();assert.ok(bounds&&bounds.width>625);
    await page.mouse.dblclick(bounds.x+562,bounds.y+44);
    const input=page.getByTestId('vtable-rate-editor');await input.waitFor({state:'visible'});return input;
  }
  let feeCell=await openFeeCell();await feeCell.fill('1.01');assert.equal(await feeCell.getAttribute('aria-invalid'),'true');
  await feeCell.fill('0.10');await feeCell.press('Enter');await feeCell.waitFor({state:'detached'});
  assert.equal(await page.getByLabel('费率',{exact:true}).inputValue(),'0.10');
  const rateJournal=await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('wcp:draft:v1:')).map(k=>JSON.parse(localStorage.getItem(k))));
  assert.ok(rateJournal[0].changes.some(c=>c.type==='SET_RATE'&&c.state==='ENABLED'&&c.value==='0.10'));
  pass('VTABLE_FEE_RATE_DIRECT_EDIT_JOURNAL');
  await page.getByRole('button',{name:'可访问取费表',exact:true}).click();
  await page.getByRole('button',{name:'保存输入'}).click();await status('已保存');pass('REAL_SAVE');
  await page.getByRole('button',{name:'执行计算'}).click();await total('385.00');pass('REAL_CALC_385');
  await page.getByRole('button',{name:'工料机单价',exact:true}).click();
  await page.getByRole('button',{name:'专业价格表',exact:true}).click();
  const priceCanvas=page.getByTestId('professional-price-grid').locator('canvas').first();
  await priceCanvas.waitFor({state:'visible'});
  const priceBounds=await priceCanvas.boundingBox();assert.ok(priceBounds&&priceBounds.width>817);
  const resourceSelect=page.getByLabel('专业表格资源',{exact:true});
  const resourceOptions=await resourceSelect.locator('option').allTextContents();
  const materialIndex=resourceOptions.findIndex(v=>v.includes('MATERIAL'));assert.ok(materialIndex>=0);
  async function openPriceCell(row){
    const bounds=await priceCanvas.boundingBox();assert.ok(bounds&&bounds.width>817);
    await page.mouse.dblclick(bounds.x+754,bounds.y+44+28*row);
    const input=page.getByTestId('vtable-price-editor');await input.waitFor({state:'visible'});return input;
  }
  let priceCell=await openPriceCell(materialIndex);
  assert.equal(await priceCell.inputValue(),'30');
  await priceCell.fill('32');await priceCell.press('Enter');await priceCell.waitFor({state:'detached'});
  assert.equal(await page.getByLabel('专业表格采用价格',{exact:true}).inputValue(),'32');
  const priceJournal=await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('wcp:draft:v1:')).map(k=>JSON.parse(localStorage.getItem(k))));
  assert.equal(priceJournal.length,1);assert.ok(priceJournal[0].changes.some(c=>c.type==='SET_PRICE'&&c.value==='32'));
  await page.getByRole('button',{name:'可访问价格表',exact:true}).click();
  assert.equal(await page.getByLabel('采用价格 1 MATERIAL',{exact:true}).inputValue(),'32');pass('VTABLE_PRICE_DIRECT_EDIT_JOURNAL');
  await page.getByRole('button',{name:'保存输入'}).click();await status('已保存');await total('—');pass('STALE_AFTER_SAVE');
  await page.getByRole('button',{name:'执行计算'}).click();await total('396.00');pass('REAL_RECALC_396');
  await page.getByRole('button',{name:'专业价格表',exact:true}).click();
  await screenshot('professional-price-1440');
  await resourceSelect.selectOption({index:0});
  const priceGrid=page.getByTestId('professional-price-grid');await priceGrid.focus();await page.keyboard.press('ArrowDown');
  assert.equal(await resourceSelect.evaluate(el=>el.selectedIndex),1);
  await page.keyboard.press('F2');let keyboardPrice=page.getByTestId('vtable-price-editor');await keyboardPrice.waitFor({state:'visible'});
  assert.equal(await keyboardPrice.inputValue(),await page.getByLabel('专业表格采用价格',{exact:true}).inputValue());
  await keyboardPrice.press('Escape');await keyboardPrice.waitFor({state:'detached'});await total('396.00');pass('VTABLE_KEYBOARD_RESOURCE_NAVIGATION');
  // Browser clipboard: paste into the real in-cell editor, not direct React state.
  await context.grantPermissions(['clipboard-read','clipboard-write']);
  const initialPrices=[];
  const resourceIds=await resourceSelect.locator('option').evaluateAll(options=>options.map(o=>o.value));
  assert.equal(resourceIds.length,3);
  for(let n=0;n<resourceOptions.length;n++){
    await resourceSelect.selectOption({index:n});
    initialPrices.push(await page.getByLabel('专业表格采用价格',{exact:true}).inputValue());
  }
  priceCell=await openPriceCell(0);
  // Explicit interrupted/composing lifecycle: a synthetic paste event cannot
  // bypass the same controlled editor and apply a batch behind the IME.
  assert.match(await priceCell.getAttribute('aria-label'),/LABOR|MATERIAL|MACHINE/);
  await priceCell.dispatchEvent('compositionstart',{data:''});
  const composingPastePrevented=await priceCell.evaluate(el=>{
    const clipboardData=new DataTransfer();clipboardData.setData('text/plain','1\n2\n3');
    return !el.dispatchEvent(new ClipboardEvent('paste',{clipboardData,bubbles:true,cancelable:true}));
  });
  assert.equal(composingPastePrevented,true);
  await page.getByTestId('vtable-paste-error').filter({hasText:'请先完成输入法编辑'}).waitFor();
  assert.equal(await priceCell.inputValue(),initialPrices[0]);await total('396.00');
  assert.equal(await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('wcp:draft:v1:')).length),0);
  await priceCell.dispatchEvent('compositionend',{data:''});
  pass('VTABLE_COMPOSING_BATCH_PASTE_REJECTED');
  await page.evaluate(()=>navigator.clipboard.writeText('1\ninvalid\n3'));
  await priceCell.press('Control+v');
  await page.getByTestId('vtable-paste-error').waitFor({state:'visible'});
  assert.equal(await priceCell.inputValue(),initialPrices[0]);await total('396.00');
  assert.equal(await page.getByRole('button',{name:'保存输入'}).isEnabled(),false);
  await page.evaluate(()=>navigator.clipboard.writeText('1\t2\n3\t4'));
  await priceCell.press('Control+v');
  await page.getByTestId('vtable-paste-error').waitFor({state:'visible'});
  assert.equal(await priceCell.inputValue(),initialPrices[0]);await total('396.00');
  assert.equal(await page.getByRole('button',{name:'保存输入'}).isEnabled(),false);
  assert.equal(await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('wcp:draft:v1:')).length),0);
  pass('VTABLE_PRICE_INVALID_PASTE_ATOMIC_REJECT');
  await page.evaluate(()=>navigator.clipboard.writeText('0\n1.25\n2.00000001'));
  await priceCell.press('Control+v');await priceCell.waitFor({state:'detached'});await total('—');
  const batch=await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('wcp:draft:v1:')).map(k=>JSON.parse(localStorage.getItem(k))));
  assert.equal(batch.length,1);assert.deepEqual(batch[0].changes.filter(c=>c.type==='SET_PRICE').map(c=>[c.resourceInstanceId,c.value]),resourceIds.map((id,i)=>[id,['0','1.25','2.00000001'][i]]));
  assert.equal(await priceGrid.evaluate(el=>document.activeElement===el),true);
  pass('VTABLE_PRICE_REAL_CLIPBOARD_BATCH_DRAFT');
  // Restore original prices through the same real clipboard path; no extra DB write.
  priceCell=await openPriceCell(0);
  await page.evaluate(v=>navigator.clipboard.writeText(v),initialPrices.join('\n'));
  await priceCell.press('Control+v');await priceCell.waitFor({state:'detached'});await total('396.00');
  await page.getByRole('button',{name:'可访问价格表',exact:true}).click();
  assert.equal(await page.getByLabel('采用价格 1 MATERIAL',{exact:true}).inputValue(),'32');
  assert.equal(await page.getByRole('button',{name:'保存输入'}).isEnabled(),false);pass('VTABLE_PRICE_BATCH_RESTORE_AND_FALLBACK');
  const nativePriceTable=page.getByRole('table',{name:'工料机单价明细',exact:true});
  await nativePriceTable.waitFor();assert.equal(await nativePriceTable.getByRole('columnheader').count(),10);
  const nativePrice=nativePriceTable.getByLabel('采用价格 1 MATERIAL',{exact:true});
  const described=(await nativePrice.getAttribute('aria-describedby')).split(' ');
  assert.equal(described.length,2);assert.ok(await page.locator('[id='+JSON.stringify(described[0])+']').innerText());
  assert.match(await page.locator('[id='+JSON.stringify(described[1])+']').innerText(),/空值表示未填写/);
  await nativePrice.fill('1e2');assert.equal(await nativePrice.getAttribute('aria-invalid'),'true');await total('—');
  await nativePrice.fill('');assert.equal(await nativePrice.getAttribute('aria-invalid'),'false');await total('—');
  await nativePrice.fill('32');assert.equal(await nativePrice.getAttribute('aria-invalid'),'false');await total('396.00');
  assert.equal(await page.getByRole('button',{name:'保存输入'}).isEnabled(),false);
  pass('NATIVE_PRICE_ACCESSIBLE_CONTEXT_AND_EXACT_VALIDATION');
  await page.getByRole('button',{name:'计算历史',exact:true}).click();
  await page.getByRole('button',{name:'查看修订 2 过程'}).click();
  await page.waitForFunction(()=>document.querySelector('[data-testid="trace-total"]')?.textContent==='385.00');pass('FROZEN_TRACE');
  await closeWorkbench(page);
  await signIn(page,'wcp_mvp_a','91001');
  console.log('WCP-WORKBENCH STEP REOPEN_PROJECT');
  await openProject();
  console.log('WCP-WORKBENCH STEP REOPEN_SECTION_OPTION');
  await page.getByRole('option',{name:sectionName,exact:true}).waitFor({state:'attached'});
  console.log('WCP-WORKBENCH STEP REOPEN_SECTION_SELECT');
  // The native select has an accessible combobox name; getByLabel exact text also
  // includes nested option text in Playwright. Exercise the same user selection.
  const selection=await page.getByRole('combobox',{name:'单位工程',exact:true}).selectOption({label:sectionName});
  assert.equal(selection.length,1);assert.ok(selection[0]);
  console.log('WCP-WORKBENCH STEP REOPEN_RESULT');
  await total('396.00');pass('REOPEN_RESULT_FROM_DB');
  await page.getByRole('button',{name:'造价书',exact:true}).click();
  assert.equal(await page.getByLabel('工程量 1',{exact:true}).inputValue(),'250');pass('REOPEN_INPUT_FROM_DB');
  const currentRead=page.getByRole('button',{name:'读取当前计算明细',exact:true});
  const currentDirect=page.getByTestId('book-current-direct-1');
  const detailPattern='**/api/v1/calculations/*/report';
  assert.match(await page.getByTestId('book-section-heading').innerText(),/Synthetic browser coastal section/);
  assert.match(await page.getByTestId('book-part-heading').innerText(),/第一部分/);
  assert.equal(await currentDirect.innerText(),'—');
  const wrongDetail=async route=>{
    const response=await route.fetch({maxRetries:0});assert.equal(response.status(),200);
    const body=await response.json();assert.equal(body.data.items.length,1);
    body.data.items[0]={...body.data.items[0],itemId:'foreign-detail-row'};
    await route.fulfill({response,json:body});
  };
  await page.route(detailPattern,wrongDetail);
  try{
    await currentRead.click();await status('CURRENT_CALCULATION_DETAIL_MISMATCH');
    assert.equal(await currentDirect.innerText(),'—');
  }finally{await page.unroute(detailPattern,wrongDetail);}
  const wrongAmount=async route=>{
    const response=await route.fetch({maxRetries:0});assert.equal(response.status(),200);
    const body=await response.json();body.data.resources[0].amount='9999999999999999999999999.00000000000000000001';
    await route.fulfill({response,json:body});
  };
  await page.route(detailPattern,wrongAmount);
  try{await currentRead.click();await status('CURRENT_CALCULATION_DETAIL_MISMATCH');assert.equal(await currentDirect.innerText(),'—');}
  finally{await page.unroute(detailPattern,wrongAmount);}
  const actualDetailResponse=page.waitForResponse(r=>r.url().endsWith('/report')&&r.status()===200);
  await currentRead.click();const detailBody=(await (await actualDetailResponse).json()).data;
  await status('已读取当前计算明细');
  assert.equal(await currentDirect.innerText(),detailBody.items[0].direct);
  assert.equal(await page.getByTestId('book-direct-total').innerText(),detailBody.run.direct);
  const nativeDraftQuantity=page.getByLabel('工程量 1',{exact:true});
  await nativeDraftQuantity.fill('01');await total('—');
  assert.equal(await currentDirect.innerText(),'—');
  assert.equal(await page.getByTestId('book-direct-total').innerText(),'—');
  assert.equal(await currentRead.isDisabled(),true);
  await nativeDraftQuantity.fill('250');await total('396.00');
  assert.equal(await currentDirect.innerText(),detailBody.items[0].direct);
  await page.getByRole('button',{name:'工料机单价',exact:true}).click();
  for(const row of detailBody.resources){
    assert.equal(await page.getByTestId('price-current-effective-'+row.instanceId).innerText(),row.consumptionPerBasis);
    assert.equal(await page.getByTestId('price-current-quantity-'+row.instanceId).innerText(),row.amountQuantity);
    assert.equal(await page.getByTestId('price-current-amount-'+row.instanceId).innerText(),row.amount);
  }
  await page.getByLabel('采用价格 1 MATERIAL',{exact:true}).fill('');
  assert.deepEqual(await page.getByTestId(/^price-current-amount-/).allTextContents(),detailBody.resources.map(()=>'—'));
  await page.getByLabel('采用价格 1 MATERIAL',{exact:true}).fill('32');await total('396.00');
  assert.equal(await page.getByRole('button',{name:'保存输入'}).isEnabled(),false);
  await page.getByRole('button',{name:'造价书',exact:true}).click();
  pass('CURRENT_DETAIL_REOPEN_SCOPE_REJECT_RESTORE_AND_EXACT_RESOURCE_COLUMNS');
  const select=page.getByRole('button',{name:'查看子目 1 明细',exact:true});
  await select.focus();await page.keyboard.press('Enter');
  assert.equal(await select.getAttribute('aria-pressed'),'true');
  assert.match(await page.getByTestId('selected-item').innerText(),/SYNTH-ARITH-001/);
  assert.equal(await page.getByTestId('selected-resources').getByRole('row').count(),3);pass('BOOK_KEYBOARD_DETAIL_LINK');
  await page.getByLabel('查额').fill('missing');await page.getByRole('button',{name:'搜索',exact:true}).click();
  await page.getByText('没有匹配的定额',{exact:true}).waitFor();
  assert.match(await page.getByTestId('selected-item').innerText(),/Synthetic ordinary quota/);
  assert.equal(await page.getByTestId('selected-resources').getByRole('row').count(),3);
  assert.equal(await page.getByLabel('工程量 1',{exact:true}).inputValue(),'250');pass('SEARCH_DOES_NOT_ERASE_ADOPTED_METADATA');
  await page.getByLabel('查额').fill('');await page.getByRole('button',{name:'搜索',exact:true}).click();
  await page.getByRole('button',{name:'套用定额 SYNTH-ARITH-001'}).waitFor();
  await screenshot('book-1440');
  // State-level structural layout, not pixel equivalence to the source prototype.
  const layoutOk=stacked=>{
    const sheet=document.querySelector('.workspace-grid .sheet')?.getBoundingClientRect();
    const library=document.querySelector('.workspace-grid .quota-library')?.getBoundingClientRect();
    const panes=Array.from(document.querySelectorAll('.drawer-grid .drawer-pane'),el=>el.getBoundingClientRect());
    if(!sheet||!library||panes.length!==3)return false;
    if(document.documentElement.scrollWidth>document.documentElement.clientWidth+1)return false;
    const drawer=document.querySelector('.item-drawer')?.getBoundingClientRect();
    if(!drawer)return false;
    return stacked
      ?library.top>=sheet.bottom-1&&drawer.top>=library.bottom-1&&panes[1].top>=panes[0].bottom-1&&panes[2].top>=panes[1].bottom-1
      :library.left>=sheet.right-1&&Math.abs(library.top-sheet.top)<2&&
        Math.abs(drawer.left-sheet.left)<2&&Math.abs(drawer.width-sheet.width)<2&&drawer.top>=sheet.bottom-1&&
        panes[1].left>=panes[0].right-1&&Math.abs(panes[1].top-panes[0].top)<2&&
        panes[2].top>=Math.max(panes[0].bottom,panes[1].bottom)-1&&Math.abs(panes[2].left-panes[0].left)<2&&
        Math.abs(panes[2].right-panes[1].right)<2;
  };
  await page.waitForFunction(layoutOk,false);
  await page.setViewportSize({width:1280,height:900});await page.waitForFunction(layoutOk,false);
  await screenshot('book-1280');
  await page.setViewportSize({width:900,height:900});await page.waitForFunction(layoutOk,true);
  await screenshot('book-900');
  await page.setViewportSize({width:1440,height:960});await page.waitForFunction(layoutOk,false);
  pass('WORKBENCH_DESKTOP_LAYOUT_AND_NARROW_FALLBACK');
  await page.getByRole('button',{name:'专业表格',exact:true}).click();
  const grid=page.getByRole('region',{name:'VTable 专业造价书',exact:true});
  const description=await grid.getAttribute('aria-describedby');assert.ok(description);
  assert.match(await page.locator('[id='+JSON.stringify(description)+']').innerText(),/F2.*Escape/);
  const canvas=grid.locator('canvas').first();await canvas.waitFor({state:'visible'});
  const bounds=await canvas.boundingBox();assert.ok(bounds&&bounds.width>400&&bounds.height>100);
  await page.mouse.click(bounds.x+80,bounds.y+44);
  assert.match(await page.getByTestId('selected-item').innerText(),/SYNTH-ARITH-001/);
  assert.equal(await page.getByTestId('selected-resources').getByRole('row').count(),3);
  pass('VTABLE_CANVAS_AND_DETAIL');
  await screenshot('professional-book-1440');
  await grid.focus();await page.keyboard.press('F2');
  cell=page.getByTestId('vtable-quantity-editor');await cell.waitFor({state:'visible'});
  assert.equal(await cell.inputValue(),'250');await cell.fill('249');await total('—');await cell.press('Escape');await cell.waitFor({state:'detached'});await total('396.00');
  assert.equal(await grid.evaluate(el=>document.activeElement===el),true);pass('VTABLE_KEYBOARD_F2_ESCAPE_FOCUS');
  // Actual Chromium composition in the canvas overlay, with auto-save on.
  // The explicitly tracked lifecycle also rejects a prematurely non-composing
  // key event; after compositionend the open overlay still owns the draft.
  const autoToggle=page.getByLabel('自动保存',{exact:true});
  await autoToggle.check();
  let overlayWrites=0;
  const watchOverlay=req=>{if(req.method()==='PATCH'&&/\/api\/v1\/sections\/[^/]+\/inputs$/.test(new URL(req.url()).pathname))overlayWrites++;};
  page.on('request',watchOverlay);
  const ime=await context.newCDPSession(page);
  const autoState=value=>page.waitForFunction(v=>document.querySelector('[data-testid="autosave-state"]')?.textContent===v,value);
  try{
    cell=await openQuantityCell();await cell.selectText();
    await ime.send('Input.imeSetComposition',{text:'250.5',selectionStart:5,selectionEnd:5});
    await autoState('输入法编辑中 · 暂停保存');assert.equal(await cell.inputValue(),'250.5');
    assert.equal(await page.getByRole('button',{name:'保存输入',exact:true}).isDisabled(),true);
    for(const key of ['Enter','Escape']){
      await cell.dispatchEvent('keydown',{key,code:key,isComposing:false,bubbles:true,cancelable:true});
      assert.equal(await cell.inputValue(),'250.5');
    }
    await page.waitForTimeout(1800);assert.equal(overlayWrites,0);
    await ime.send('Input.insertText',{text:'250.5'});
    await page.waitForFunction(()=>document.querySelector('[data-testid="autosave-state"]')?.textContent!=='输入法编辑中 · 暂停保存');
    assert.equal(await cell.inputValue(),'250.5');await total('—');
    await page.waitForTimeout(1800);assert.equal(overlayWrites,0);
    await cell.press('Escape');await cell.waitFor({state:'detached'});await total('396.00');
    assert.equal(await grid.evaluate(el=>document.activeElement===el),true);
    assert.equal(await page.getByRole('button',{name:'保存输入'}).isDisabled(),true);
    pass('VTABLE_REAL_CHROMIUM_COMPOSITION_AND_OPEN_EDITOR_HOLD_SAVE');

    // An interrupted lifecycle without compositionend must not silently
    // publish a partial value. Switch to the native table without a blur.
    cell=await openQuantityCell();await cell.fill('249');
    await cell.dispatchEvent('compositionstart',{data:'249'});
    await autoState('输入法编辑中 · 暂停保存');
    await page.getByRole('button',{name:'可访问表格',exact:true}).evaluate(el=>el.click());
    await cell.waitFor({state:'detached'});
    await autoState('自动保存暂停 · 可手动保存');
    assert.equal(await page.getByLabel('工程量 1',{exact:true}).inputValue(),'249');
    await page.waitForTimeout(1800);assert.equal(overlayWrites,0);
    const interruptedOverlay=await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('wcp:draft:v1:')).map(k=>JSON.parse(localStorage.getItem(k))));
    assert.equal(interruptedOverlay.length,1);assert.equal(interruptedOverlay[0].commandId,null);
    assert.ok(interruptedOverlay[0].changes.some(c=>c.type==='SET_QUANTITY'&&c.value==='249'));
    await page.getByLabel('工程量 1',{exact:true}).fill('250');await total('396.00');
    assert.equal(await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('wcp:draft:v1:')).length),0);
    pass('VTABLE_INTERRUPTED_COMPOSITION_NATIVE_FALLBACK_NO_WRITE');
  }finally{await ime.detach();page.off('request',watchOverlay);await autoToggle.uncheck();}
  await page.getByRole('button',{name:'专业表格',exact:true}).click();
  cell=await openQuantityCell();assert.equal(await cell.inputValue(),'250');
  await cell.fill('0');await total('—');assert.equal(await cell.getAttribute('aria-invalid'),'false');
  await cell.fill('abc');assert.equal(await cell.getAttribute('aria-invalid'),'true');
  const errorHint=await cell.getAttribute('aria-describedby');assert.ok(errorHint);
  assert.match(await page.locator('[id='+JSON.stringify(errorHint)+']').innerText(),/非负十进制数/);
  await cell.press('Escape');await cell.waitFor({state:'detached'});await total('396.00');
  assert.equal(await page.getByLabel('专业表格工程量',{exact:true}).inputValue(),'250');
  assert.equal(await page.getByRole('button',{name:'保存输入'}).isEnabled(),false);pass('VTABLE_ESCAPE_RESTORES_EXACT_DRAFT');
  cell=await openQuantityCell();await cell.fill('251');await cell.press('Enter');await cell.waitFor({state:'detached'});await total('—');
  assert.equal(await page.getByLabel('专业表格工程量',{exact:true}).inputValue(),'251');pass('VTABLE_ENTER_COMMITS_TO_SHARED_DRAFT');
  const quantity=page.getByLabel('专业表格工程量',{exact:true});
  assert.equal(await quantity.inputValue(),'251');
  await quantity.fill('251');await total('—');
  assert.equal(await page.getByRole('button',{name:'保存输入'}).isEnabled(),true);
  await page.getByRole('button',{name:'可访问表格',exact:true}).click();
  const nativeBook=page.getByRole('table',{name:'造价书子目明细',exact:true});
  await nativeBook.waitFor();assert.equal(await nativeBook.getByRole('columnheader').count(),7);
  const nativeQuantity=nativeBook.getByLabel('工程量 1',{exact:true});
  assert.equal(await nativeQuantity.inputValue(),'251');
  await nativeQuantity.fill('01');assert.equal(await nativeQuantity.getAttribute('aria-invalid'),'true');
  const qtyHint=await nativeQuantity.getAttribute('aria-describedby');assert.match(await page.locator('[id='+JSON.stringify(qtyHint)+']').innerText(),/最多16位/);
  await nativeQuantity.fill('0');assert.equal(await nativeQuantity.getAttribute('aria-invalid'),'false');await total('—');
  await nativeQuantity.fill('250');assert.equal(await nativeQuantity.getAttribute('aria-invalid'),'false');await total('396.00');
  pass('NATIVE_QUANTITY_VALIDATION_AND_HEADERS');
  assert.equal(await page.getByRole('button',{name:'保存输入'}).isEnabled(),false);
  pass('VTABLE_SHARED_DRAFT_AND_ACCESSIBLE_FALLBACK');
  await page.getByRole('button',{name:'专业表格',exact:true}).click();
  await page.getByLabel('专业表格子目',{exact:true}).selectOption('');
  await page.getByRole('button',{name:'工程树表',exact:true}).click();
  const treeCanvas=page.getByTestId('professional-book-tree').locator('canvas').first();await treeCanvas.waitFor({state:'visible'});
  assert.match(await page.getByTestId('book-tree-scope').innerText(),/Synthetic browser coastal section.*1 条真实子目/);
  const visibleTreeRows=async n=>page.waitForFunction(v=>document.querySelector('[data-testid="book-tree-visible-rows"]')?.textContent===v,String(n));
  await visibleTreeRows(3);
  await page.getByRole('button',{name:'折叠工程树',exact:true}).click();await visibleTreeRows(1);
  await page.getByRole('button',{name:'展开工程树',exact:true}).click();await visibleTreeRows(3);
  const treeBounds=await treeCanvas.boundingBox();assert.ok(treeBounds&&treeBounds.width>500);
  await page.mouse.click(treeBounds.x+180,treeBounds.y+100);
  assert.equal(await page.getByTestId('selected-resources').getByRole('row').count(),3);await total('396.00');
  await screenshot('professional-tree-1440');pass('VTABLE_TREE_SCOPE_AND_DETAIL');
  const treeSelect=page.getByRole('combobox',{name:'工程树表子目',exact:true});
  assert.ok(await treeSelect.inputValue());
  await treeSelect.selectOption('');
  await page.waitForFunction(()=>document.querySelector('[data-testid="selected-item"]')?.textContent==='请选择定额子目');
  await treeSelect.selectOption({index:1});
  assert.equal(await page.getByTestId('selected-resources').getByRole('row').count(),3);
  pass('TREE_NATIVE_SELECTION_ACCESSIBLE_DETAIL');
  const xs=page.getByRole('region',{name:'合成换算试算'});
  await xs.getByLabel('定额总系数',{exact:true}).fill('1.5');
  await xs.getByLabel('人工系数',{exact:true}).fill('2');
  await xs.getByLabel('材料系数',{exact:true}).fill('0.5');
  await xs.getByRole('button',{name:'试算换算耗量',exact:true}).click();
  await xs.getByTestId('xs-reference-result').waitFor();
  assert.equal(await xs.getByTestId('xs-value-LABOR').innerText(),'1.2');
  assert.equal(await xs.getByTestId('xs-value-MATERIAL').innerText(),'1.5');
  assert.equal(await xs.getByTestId('xs-value-MACHINE').innerText(),'0.3');
  await total('396.00');assert.equal(await page.getByRole('button',{name:'保存输入'}).isEnabled(),false);
  pass('XS_BROWSER_ACTUAL_REFERENCE_REPLAY_NO_MUTATION');
  await xs.getByLabel('人工系数',{exact:true}).fill('1');
  assert.equal(await xs.getByTestId('xs-reference-result').count(),0);
  await xs.getByRole('button',{name:'试算换算耗量',exact:true}).click();
  await xs.getByTestId('xs-reference-result').waitFor();
  assert.equal(await xs.getByTestId('xs-value-LABOR').innerText(),'0.6');await total('396.00');
  await treeSelect.selectOption('');
  await xs.waitFor({state:'detached'});
  await treeSelect.selectOption({index:1});
  await xs.waitFor();assert.equal(await xs.getByTestId('xs-reference-result').count(),0);
  pass('XS_BROWSER_PARAMETER_AND_ITEM_RESET');
  await page.getByRole('button',{name:'可访问表格',exact:true}).click();
  await page.getByRole('button',{name:'工料机单价',exact:true}).click();
  assert.equal(await page.locator('.workspace-grid .quota-library').count(),0);
  assert.equal(await page.locator('.workspace-grid .item-drawer').count(),0);
  await page.waitForFunction(()=>{const a=document.querySelector('.workspace-grid')?.getBoundingClientRect(),b=document.querySelector('.workspace-grid .sheet')?.getBoundingClientRect();return !!a&&!!b&&Math.abs(a.width-b.width)<2;});
  await screenshot('resource-price-1440');
  await page.getByRole('button',{name:'施工取费',exact:true}).click();
  assert.equal(await page.locator('.workspace-grid .quota-library').count(),0);
  assert.equal(await page.locator('.workspace-grid .item-drawer').count(),0);
  pass('NON_BOOK_SCOPE_USES_FULL_SHEET_WITHOUT_QUOTA_LIBRARY');
  const activeTab=page.getByRole('button',{name:'施工取费',exact:true});await activeTab.hover();
  const colors=await activeTab.evaluate(el=>({fg:getComputedStyle(el).color,bg:getComputedStyle(el).backgroundColor}));
  assert.equal(colors.fg,'rgb(255, 255, 255)');assert.equal(colors.bg,'rgb(27, 80, 184)');
  pass('ACTIVE_TAB_HOVER_CONTRAST');
  await page.getByRole('table',{name:'当前施工取费明细',exact:true}).waitFor();
  assert.equal(await page.getByTestId('fee-composition-total').innerText(),'396.00');assert.equal(await page.getByTestId('fee-composition-fee').innerText(),'36');
  const feeSettingsBounds=await page.getByRole('region',{name:'施工取费设置',exact:true}).boundingBox(),feeMatrixBounds=await page.locator('.fee-matrix').boundingBox();
  assert.ok(feeSettingsBounds&&feeMatrixBounds&&feeSettingsBounds.x>=feeMatrixBounds.x+feeMatrixBounds.width-2);
  pass('FEE_NATIVE_MATRIX_SETTINGS_AND_SERVER_COMPOSITION');await screenshot('fee-1440');
  await page.getByRole('button',{name:'专业取费表',exact:true}).click();await screenshot('professional-fee-1440');
  assert.equal(await page.getByLabel('费率',{exact:true}).inputValue(),'0.1');
  feeCell=await openFeeCell();await feeCell.fill('0');assert.equal(await feeCell.getAttribute('aria-invalid'),'false');await total('—');
  assert.equal(await page.getByTestId('fee-composition-total').innerText(),'—');assert.equal(await page.getByTestId('fee-composition-fee').innerText(),'—');
  await feeCell.press('Escape');await feeCell.waitFor({state:'detached'});await total('396.00');
  assert.equal(await page.getByLabel('费率',{exact:true}).inputValue(),'0.1');
  await page.getByLabel('计取状态').selectOption('DISABLED');
  const noEdit=await feeCanvas.boundingBox();assert.ok(noEdit);
  await page.mouse.dblclick(noEdit.x+562,noEdit.y+44);
  assert.equal(await page.getByTestId('vtable-rate-editor').count(),0);
  assert.equal(await page.getByLabel('费率',{exact:true}).getAttribute('aria-invalid'),'false');
  await page.getByLabel('计取状态').selectOption('ENABLED');await total('396.00');
  pass('VTABLE_FEE_ZERO_ESCAPE_DISABLED_GUARD');
  const nativeRate=page.getByLabel('费率',{exact:true});
  await nativeRate.fill('');assert.equal(await nativeRate.getAttribute('aria-invalid'),'true');
  await nativeRate.fill('1.01');assert.equal(await nativeRate.getAttribute('aria-invalid'),'true');await total('—');
  const feeHint=await nativeRate.getAttribute('aria-describedby');assert.match(await page.locator('[id='+JSON.stringify(feeHint)+']').innerText(),/计取状态下必须明确填写/);
  await nativeRate.fill('0');assert.equal(await nativeRate.getAttribute('aria-invalid'),'false');
  await nativeRate.fill('0.1');assert.equal(await nativeRate.getAttribute('aria-invalid'),'false');await total('396.00');
  assert.equal(await page.getByRole('button',{name:'保存输入'}).isEnabled(),false);
  pass('NATIVE_FEE_ENABLED_REQUIRED_AND_ZERO_VALID');
  await page.getByRole('button',{name:'可访问取费表',exact:true}).click();
  await page.getByRole('button',{name:'单位工程报表',exact:true}).click();
  const sectionDirectory=page.getByRole('navigation',{name:'单位工程报表目录',exact:true});
  const summaryJump=sectionDirectory.getByRole('button',{name:'定位 计算汇总',exact:true});
  const resourceJump=sectionDirectory.getByRole('button',{name:'定位 工料机明细',exact:true});
  assert.equal(await summaryJump.isDisabled(),true);assert.equal(await resourceJump.isDisabled(),true);
  const wrongReportPattern='**/api/v1/calculations/*/report';
  const malformedReport=async route=>{
    const response=await route.fetch({maxRetries:0});assert.equal(response.status(),200);
    const body=await response.json();body.data.adjustments=[{itemId:'unexpected-adjustment'}];
    await route.fulfill({response,json:body});
  };
  await page.route(wrongReportPattern,malformedReport);
  try{
    await page.getByRole('button',{name:'预览计算明细',exact:true}).click();
    await page.getByRole('status').filter({hasText:'CURRENT_CALCULATION_DETAIL_MISMATCH'}).waitFor();
    assert.equal(await page.getByTestId('section-report-preview').count(),0);
    assert.equal(await page.getByRole('button',{name:'导出 Excel',exact:true}).isDisabled(),true);
    assert.equal(await resourceJump.isDisabled(),true);
  }finally{await page.unroute(wrongReportPattern,malformedReport);}
  console.log('WCP-REPORT STEP PREVIEW');
  const previewResponse=page.waitForResponse(r=>r.request().method()==='GET'&&/\/api\/v1\/calculations\/[0-9a-f-]{36}\/report$/.test(new URL(r.url()).pathname));
  await page.getByRole('button',{name:'预览计算明细'}).click();
  const previewStatus=(await previewResponse).status();
  console.log('WCP-REPORT PREVIEW_HTTP_STATUS',previewStatus);
  assert.equal(previewStatus,200);
  await page.waitForFunction(()=>document.querySelector('[data-testid="report-total"]')?.textContent==='396.00');
  const reportNavBounds=await sectionDirectory.boundingBox(),reportPaperBounds=await page.getByTestId('section-report-preview').boundingBox();
  assert.ok(reportNavBounds&&reportPaperBounds&&reportPaperBounds.x>=reportNavBounds.x+reportNavBounds.width-2);
  let jumpRequests=0;
  const watchJump=req=>{if(new URL(req.url()).pathname.startsWith('/api/v1/calculations/'))jumpRequests++;};
  page.on('request',watchJump);
  try{
    await resourceJump.click();assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute('data-report-target')),'resources');
    await summaryJump.click();assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute('data-report-target')),'summary');
    assert.equal(jumpRequests,0);
  }finally{page.off('request',watchJump);}
  pass('SECTION_REPORT_DIRECTORY_AND_INVALID_FROZEN_READBACK_REJECTED');
  await screenshot('section-report-1440');pass('REPORT_PREVIEW_FROZEN_CURRENT');
  console.log('WCP-REPORT STEP DOWNLOAD');
  const pendingDownload=page.waitForEvent('download');
  const exportResponse=page.waitForResponse(r=>r.request().method()==='GET'&&/\/api\/v1\/calculations\/[0-9a-f-]{36}\/report\.xlsx$/.test(new URL(r.url()).pathname));
  await page.getByRole('button',{name:'导出 Excel',exact:true}).click();
  const [dl,exported]=await Promise.all([pendingDownload,exportResponse]);
  console.log('WCP-REPORT XLSX_HTTP_STATUS',exported.status());
  assert.equal(exported.status(),200);assert.match(dl.suggestedFilename(),/^wcp-synthetic-[0-9a-f-]+\.xlsx$/);assert.equal(await dl.failure(),null);
  const chunks=[];for await(const chunk of await dl.createReadStream())chunks.push(chunk);
  const exportedBytes=Buffer.concat(chunks);
  assert.equal(exportedBytes.subarray(0,4).toString('hex'),'504b0304');
  assert.equal(createHash('sha256').update(exportedBytes).digest('hex'),exported.headers()['x-wcp-download-sha256']);
  pass('REPORT_REAL_XLSX_DOWNLOAD');
  const reportPattern='**/api/v1/calculations/*/report.xlsx';
  let unwantedDownloads=0;
  const onUnwanted=()=>{unwantedDownloads++;};
  page.on('download',onUnwanted);
  try{
    const corrupt=async route=>{
      const response=await route.fetch({maxRetries:0});assert.equal(response.status(),200);
      const raw=Buffer.from(await response.body());raw[raw.length-1]^=1;
      await route.fulfill({response,body:raw});
    };
    await page.route(reportPattern,corrupt);
    try{
      await page.getByRole('button',{name:'导出 Excel',exact:true}).click();
      await page.getByRole('status').filter({hasText:'DOWNLOAD_DIGEST_MISMATCH'}).waitFor();
      assert.equal(await page.getByTestId('section-report-preview').count(),0);
      assert.equal(await page.getByRole('button',{name:'导出 Excel',exact:true}).isDisabled(),true);
      assert.equal(unwantedDownloads,0);
    }finally{await page.unroute(reportPattern,corrupt);}
    await page.getByRole('button',{name:'预览计算明细'}).click();
    await page.getByTestId('report-total').waitFor();
    const retry=page.waitForEvent('download');
    await page.getByRole('button',{name:'导出 Excel',exact:true}).click();
    const verifiedRetry=await retry;assert.equal(await verifiedRetry.failure(),null);
    assert.equal(unwantedDownloads,1);
    pass('REPORT_BROWSER_CORRUPT_BYTES_REJECTED_AND_RETRY');
  }finally{page.off('download',onUnwanted);}
  await page.getByRole('button',{name:'造价书',exact:true}).click();
  await page.getByLabel('工程量 1',{exact:true}).fill('251');
  await page.getByRole('button',{name:'单位工程报表',exact:true}).click();
  assert.equal(await page.getByRole('button',{name:'导出 Excel',exact:true}).isEnabled(),false);
  assert.equal(await page.getByTestId('section-report-preview').count(),0);
  assert.equal(await resourceJump.isDisabled(),true);assert.equal(await page.getByRole('button',{name:'返回造价书',exact:true}).isEnabled(),true);
  await screenshot('section-report-invalid-1440');
  await page.getByRole('button',{name:'造价书',exact:true}).click();
  await page.getByLabel('工程量 1',{exact:true}).fill('250');await total('396.00');pass('REPORT_LOCAL_DRAFT_BLOCKS_EXPORT');
  assert.deepEqual(pageErrors,[]);pass('WORKBENCH_NO_UNCAUGHT_PAGE_ERRORS');
  await page.getByRole('button',{name:'计算历史',exact:true}).click();
  await page.getByRole('button',{name:'查看修订 2 过程'}).click();
  await page.waitForFunction(()=>document.querySelector('[data-testid="trace-total"]')?.textContent==='385.00');pass('REOPEN_HISTORY_FROM_DB');
  await page.getByRole('button',{name:'关闭计算过程',exact:true}).click();
  assert.equal(await page.getByTestId('trace-total').count(),0);await total('396.00');
  await page.getByRole('button',{name:'查看修订 2 过程'}).click();await page.waitForFunction(()=>document.querySelector('[data-testid="trace-total"]')?.textContent==='385.00');pass('TRACE_CLOSE_REOPEN_FROZEN');
  assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);pass('NO_PERSISTED_SESSION');
  // Even a clean read model is no longer a current result after its
  // editor loses qualification. Simulate expiry only in the fixture DB.
  await context.setOffline(true);
  await expireOpenedLease(page);
  await context.setOffline(false);
  await page.getByRole('alert').filter({hasText:'服务端编辑资格未确认'}).waitFor();
  await total('—');
  assert.equal(await page.getByRole('button',{name:'执行计算'}).isDisabled(),true);
  await page.getByRole('button',{name:'从数据库重新读取'}).click();
  await total('396.00');
  assert.equal(await page.getByRole('button',{name:'执行计算'}).isEnabled(),true);
  pass('LEASE_LOSS_INVALIDATES_CLEAN_CURRENT_RESULT');
  await closeWorkbench(page);
  const listPath='**/api/v1/projects/*/sections';
  let earlyLeases=0;
  const watchEarly=req=>{if(req.method()==='POST'&&req.url().includes('/edit-lease/acquire'))earlyLeases++;};
  page.on('request',watchEarly);
  const foreignList=async route=>{
    assert.equal(route.request().method(),'GET');
    const response=await route.fetch({maxRetries:0});assert.equal(response.status(),200);
    const body=await response.json();assert.equal(body.data.length,1);
    body.data[0]={...body.data[0],tenantId:'91002',name:'Synthetic forged foreign row'};
    await route.fulfill({response,json:body});
  };
  await page.route(listPath,foreignList);
  try{
    await expandProject.click();
    await disclosed.getByRole('alert').filter({hasText:'单位工程列表范围或身份不一致'}).waitFor();
    assert.equal(await disclosed.getByTestId('project-section-row').count(),0);
    assert.equal(await page.getByText('Synthetic forged foreign row',{exact:true}).count(),0);
    assert.equal(earlyLeases,0);
    pass('PROJECT_SECTION_DISCLOSURE_SCOPE_MISMATCH_REJECTED');
  }finally{await page.unroute(listPath,foreignList);}
  await disclosed.getByRole('button',{name:'重新读取单位工程',exact:true}).click();
  const direct=disclosed.getByRole('button',{name:'进入造价书 '+sectionName,exact:true});
  await direct.waitFor();assert.equal(await disclosed.getByTestId('project-section-row').count(),1);
  assert.match(await disclosed.getByTestId('project-section-row').innerText(),/修订 3.*已有计算结果/s);
  await captureVisual(page,page.getByRole('main'),'project-sections-1440');
  // A stale disclosed row is not an authorization token. The real workbench
  // list must re-confirm that precise section before any lease is attempted.
  const missingList=async route=>{
    const response=await route.fetch({maxRetries:0});assert.equal(response.status(),200);
    const body=await response.json();assert.equal(body.data.length,1);
    await route.fulfill({response,json:{...body,data:[]}});
  };
  await page.route(listPath,missingList);
  try{
    await direct.click();
    await page.getByRole('region',{name:'项目工作台',exact:true}).getByRole('status').filter({hasText:'所选单位工程已不在本次授权列表'}).waitFor();
    assert.equal(await page.getByTestId('current-total').count(),0);
    assert.equal(await page.getByRole('combobox',{name:'单位工程',exact:true}).inputValue(),'');
    assert.equal(earlyLeases,0);
    await closeWorkbench(page);
    pass('PROJECT_SECTION_DIRECT_OPEN_REVALIDATES_MEMBERSHIP');
  }finally{await page.unroute(listPath,missingList);page.off('request',watchEarly);}
  await expandProject.click();await direct.waitFor();
  await direct.click();await total('396.00');
  await page.waitForFunction(()=>document.querySelector('[data-testid="calc-state"]')?.textContent==='VALID');
  assert.equal(await page.getByLabel('工程量 1',{exact:true}).inputValue(),'250');
  assert.ok(await page.getByRole('combobox',{name:'单位工程',exact:true}).inputValue());
  await page.getByRole('button',{name:'执行计算',exact:true}).waitFor({state:'visible'});
  await page.waitForFunction(()=>Array.from(document.querySelectorAll('button')).some(b=>b.textContent==='执行计算'&&!b.disabled));
  assert.equal(await disclosed.count(),0);
  await closeWorkbench(page);
  assert.deepEqual(pageErrors,[]);
  pass('PROJECT_SECTION_DIRECT_OPEN_ACTUAL_REOPEN_AND_LEASE');
  let associationWrites=0;
  const watchAssociation=req=>{if(new URL(req.url()).pathname.startsWith('/api/v1/')&&req.method()!=='GET')associationWrites++;};
  page.on('request',watchAssociation);
  const association=page.getByRole('region',{name:'项目关联文件',exact:true});
  const associationButton=page.getByRole('button',{name:'关联文件 '+projectName,exact:true});
  const associationResponse=page.waitForResponse(r=>r.request().method()==='GET'&&/\/api\/v1\/projects\/[^/]+\/sections$/.test(new URL(r.url()).pathname)&&r.status()===200);
  await associationButton.click();
  const list=(await (await associationResponse).json()).data;assert.equal(list.length,1);
  const actual=list[0];assert.equal(actual.name,sectionName);assert.equal(actual.inputRevision,'3');
  await association.getByTestId('association-count').waitFor();
  assert.equal(await association.getByTestId('association-count').innerText(),'已读取 1 个单位工程 · 2 条关联版本');
  const planRows=association.getByTestId('associated-plan-row');
  assert.equal(await planRows.count(),2);
  assert.deepEqual(await association.getByTestId('associated-plan-version').allTextContents(),[actual.pricePlanVersionId,actual.ratePlanVersionId]);
  assert.equal(await planRows.nth(0).getAttribute('data-kind'),'PRICE');
  assert.equal(await planRows.nth(1).getAttribute('data-kind'),'RATE');
  assert.match(await planRows.nth(0).innerText(),/单位工程/);
  assert.equal(await association.getByRole('button',{name:/采用|修改|复制|共享|切换版本|保存/}).count(),0);
  const overview=association.getByRole('table',{name:'单位工程关联概况',exact:true});
  assert.equal(await overview.getByTestId('association-overview-row').count(),1);
  assert.equal(await overview.getByTestId('association-overview-price').innerText(),actual.pricePlanVersionId);
  assert.equal(await overview.getByTestId('association-overview-rate').innerText(),actual.ratePlanVersionId);
  assert.equal(await page.getByTestId('project-manager-page').count(),0);
  assert.equal(await page.getByRole('button',{name:'创建项目 / 重试',exact:true}).count(),0);
  assert.match(await page.getByTestId('application-scope').innerText(),/计价工作台.*关联文件/);
  await captureVisual(page,association,'project-associated-versions-1440');
  assert.equal(associationWrites,0);
  pass('PROJECT_ASSOCIATIONS_ACTUAL_INDEPENDENT_PRICE_RATE_REFERENCES');
  // A failed re-read removes previously displayed rows, rather than showing
  // an old adopted version as if it were freshly authorized.
  const deniedAssociation=async route=>{
    const response=await route.fetch({maxRetries:0});assert.equal(response.status(),200);
    await route.fulfill({response,status:403,json:{error:{code:'FORBIDDEN'}}});
  };
  await page.route(listPath,deniedAssociation);
  try{
    await association.getByRole('button',{name:'重新读取关联文件',exact:true}).click();
    await association.getByRole('alert').filter({hasText:'读取单位工程失败'}).waitFor();
    assert.equal(await planRows.count(),0);assert.equal(await association.getByTestId('association-count').count(),0);
    assert.equal(await overview.count(),0);assert.equal(await association.getByTestId('association-overview-row').count(),0);
  }finally{await page.unroute(listPath,deniedAssociation);}
  await association.getByRole('button',{name:'重新读取关联文件',exact:true}).click();
  await association.getByTestId('association-count').waitFor();
  assert.deepEqual(await association.getByTestId('associated-plan-version').allTextContents(),[actual.pricePlanVersionId,actual.ratePlanVersionId]);
  await association.getByRole('button',{name:'关闭关联文件',exact:true}).click();await association.waitFor({state:'detached'});
  assert.equal(await expandProject.isEnabled(),true);assert.equal(associationWrites,0);
  page.off('request',watchAssociation);
  pass('PROJECT_ASSOCIATIONS_DENIED_REFRESH_CLEARS_STALE_AND_RECOVERS');
  const nav=page.getByRole('navigation',{name:'主导航',exact:true});
  const workbenchNav=nav.getByRole('button',{name:'计价工作台',exact:true});
  assert.equal(await workbenchNav.isDisabled(),true);
  await page.getByRole('button',{name:'查看项目属性 '+projectName,exact:true}).click();
  assert.equal(await workbenchNav.isEnabled(),true);
  await workbenchNav.click();
  const openedWorkbench=page.getByRole('region',{name:'项目工作台',exact:true});
  await openedWorkbench.waitFor();
  await page.getByRole('option',{name:sectionName,exact:true}).waitFor({state:'attached'});
  await page.getByRole('combobox',{name:'单位工程',exact:true}).selectOption({label:sectionName});await total('396.00');
  await page.waitForFunction(()=>Array.from(document.querySelectorAll('button')).some(b=>b.textContent==='执行计算'&&!b.disabled));
  await nav.getByRole('button',{name:'基础数据中心',exact:true}).click();
  await page.getByRole('region',{name:'基础数据中心',exact:true}).getByTestId('configuration-count').waitFor();
  assert.equal(await openedWorkbench.count(),0);assert.equal(await page.getByTestId('project-manager-page').count(),0);
  assert.equal(await nav.getByRole('button',{name:'基础数据中心',exact:true}).getAttribute('aria-current'),'page');
  await nav.getByRole('button',{name:'项目管理',exact:true}).click();
  await page.getByTestId('project-manager-page').waitFor();
  await expandProject.click();await direct.waitFor();
  await direct.click();await total('396.00');
  await page.waitForFunction(()=>Array.from(document.querySelectorAll('button')).some(b=>b.textContent==='执行计算'&&!b.disabled));
  assert.equal(await page.getByLabel('工程量 1',{exact:true}).inputValue(),'250');
  await closeWorkbench(page);
  pass('APPLICATION_NAV_AUTHORIZED_SCOPE_EXIT_RELEASE_AND_REOPEN');
  console.log('WCP-WORKBENCH TOTAL',count,'assertions');
} catch(e) {
  console.error('WCP-WORKBENCH FAIL after',count,'assertions:',e.name);
  process.exitCode=1;
} finally {await browser.close();}
