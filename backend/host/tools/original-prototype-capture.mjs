// Authorized offline original prototype evidence; never run in ordinary CI.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {constants,closeSync,fstatSync,lstatSync,mkdirSync,openSync,readFileSync,realpathSync,writeFileSync} from 'node:fs';
import {dirname,isAbsolute,join,relative,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildManifest,readBaseline,pngFacts} from './visual-evidence.mjs';

export const ORIGINAL_BLOB='53a8ec81f9bb991b05afc16e5863c369a494d6df';
export const ORIGINAL_REVISION='d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc';
const repo=realpathSync(fileURLToPath(new URL('../../../',import.meta.url)));
const viewport=Object.freeze({width:1440,height:960});
const originalUrl='http://127.0.0.1:4189/wcp-pinned-prototype.html';
const sha=s=>typeof s==='string'&&/^[a-f0-9]{40}$/.test(s);
const positive=s=>typeof s==='string'&&/^[1-9][0-9]{0,19}$/.test(s);
const canonical=x=>JSON.stringify(x,null,2)+'\n';
const hash=(algorithm,bytes)=>createHash(algorithm).update(bytes).digest('hex');
const require=createRequire(import.meta.url);
const fail=code=>{throw new Error(code);};
function outsideRepo(p){
  const rel=relative(repo,p);
  assert.ok(rel==='..'||rel.startsWith('../'),'PRIVATE_PATH_OUTSIDE_REPOSITORY_REQUIRED');
}
function absoluteExisting(p){
  assert.ok(isAbsolute(p)&&resolve(p)===p&&realpathSync(p)===p,'CANONICAL_ABSOLUTE_PATH_REQUIRED');
  outsideRepo(p);return p;
}
function bounded(path,max){
  const fd=openSync(path,constants.O_RDONLY|constants.O_NOFOLLOW);
  try{
    const st=fstatSync(fd);
    assert.ok(st.isFile()&&st.size>0&&st.size<=max,'BOUNDED_REGULAR_FILE_REQUIRED');
    // Read at most the initial length plus one, not an unbounded growing file.
    const bytes=Buffer.alloc(st.size+1);
    let pos=0;
    while(pos<bytes.length){
      const n=readSyncBounded(fd,bytes,pos,bytes.length-pos);
      if(n===0)break;pos+=n;
    }
    const after=fstatSync(fd);
    assert.ok(pos===st.size&&after.size===st.size&&after.mtimeMs===st.mtimeMs,'FILE_CHANGED');
    return bytes.subarray(0,pos);
  }finally{closeSync(fd);}
}
// Kept separate to ensure the bounded file contract is explicit.
function readSyncBounded(fd,buf,pos,len){return readSync(fd,buf,pos,len,null);}
import {readSync} from 'node:fs';
export function checkOriginal(bytes){
  assert.ok(Buffer.isBuffer(bytes)&&bytes.length===1251160,'ORIGINAL_LENGTH_MISMATCH');
  const blob=hash('sha1',Buffer.concat([Buffer.from('blob '+bytes.length+'\0'),bytes]));
  assert.equal(blob,ORIGINAL_BLOB,'ORIGINAL_GIT_BLOB_MISMATCH');
  return {revision:ORIGINAL_REVISION,blob,bytes:bytes.length,sha256:hash('sha256',bytes)};
}
function privateOutput(p){
  assert.ok(isAbsolute(p)&&resolve(p)===p,'ABSOLUTE_OUTPUT_REQUIRED');
  outsideRepo(p);
  const parent=absoluteExisting(dirname(p));
  const st=lstatSync(parent);
  assert.ok(st.isDirectory()&&!(st.mode&0o077)&&st.uid===process.getuid(),'PRIVATE_OWNED_PARENT_REQUIRED');
  mkdirSync(p,{mode:0o700}); // existing directory rejected, no overwrite
  return p;
}
function writePrivate(dir,name,bytes){writeFileSync(join(dir,name),bytes,{flag:'wx',mode:0o600});}
export function pairStates(states,records,candidate){
  assert.equal(new Set(states).size,states.length);
  assert.deepEqual(records.map(r=>r.state),states,'ORIGINAL_STATE_SET_MISMATCH');
  assert.deepEqual(candidate.prototypeStates.map(r=>r.state),states,'CANDIDATE_STATE_SET_MISMATCH');
  return records.map(record=>{
    assert.ok(['ORIGINAL_CAPTURE_ONLY','NOT_CAPTURED'].includes(record.status));
    const files=candidate.captures.filter(c=>c.prototypeState===record.state&&c.viewport.width===viewport.width&&c.viewport.height===viewport.height)
      .map(c=>({file:c.name+'.png',image:c.image}));
    return {state:record.state,original:record,candidate:files,
      status:record.status==='ORIGINAL_CAPTURE_ONLY'&&files.length?'PAIR_READY_FOR_HUMAN_REVIEW':'NOT_PAIRED',
      comparison:'NOT_REVIEWED',captureScope:'ORIGINAL_VIEWPORT_VS_CANDIDATE_REGION',visualAcceptance:false};
  });
}
async function click(page,selector){await page.locator(selector).first().click();}
async function visible(page,selector){await page.locator(selector).first().waitFor({state:'visible'});}
async function textIs(page,selector,text){
  const x=page.locator(selector);await x.waitFor({state:'visible'});
  assert.equal((await x.innerText()).trim(),text,'ORIGINAL_ANCHOR_TEXT');
}
async function countVisible(page,selector,n){
  const x=page.locator(selector);
  assert.equal(await x.count(),n,'ORIGINAL_ANCHOR_COUNT');
  for(const el of await x.all())await el.waitFor({state:'visible'});
}
async function openSeedSection(page,condition){
  // Select a visible row, then use the real workbench navigation (not state injection).
  await click(page,'[data-go="projects"]');
  const n=await page.locator('#stage tr[data-ss]').count();
  assert.ok(n>0&&n<=32,'ORIGINAL_SEED_SECTION_COUNT');
  for(let i=0;i<n;i++){
    if(i>0)await click(page,'[data-go="projects"]');
    const row=page.locator('#stage tr[data-ss]').nth(i);
    await row.locator('td').nth(2).click();
    await visible(page,'#stage tr[data-ss].selected');
    await click(page,'[data-go="project"]');
    await visible(page,'[data-sv="book"].active');
    if(await condition())return;
  }
  fail('SEED_STATE_NOT_REACHABLE');
}
async function book(page){
  await visible(page,'[data-sv="book"].active');
  await visible(page,'#body tr[data-row]');
  await visible(page,'#libDock');
  await click(page,'#body tr[data-row] td.nm');
  await countVisible(page,'#drawer .dz-pane',3);
}
async function report(page,project,invalid){
  const tab=project?'[data-pv="report"]':'[data-sv="report"]';
  await openSeedSection(page,async()=>{
    // Valid preview needs an actual populated seed; invalid needs the true rendered error.
    if(!(await page.locator('#body tr[data-row]').count()))return false;
    await click(page,tab);
    await visible(page,tab+'.active');
    const exp=page.locator('#body [data-a="rpExport"]');
    if(invalid)return (await page.locator('#body .callout.bad').isVisible())&&(await exp.isDisabled());
    return (await page.locator('#body .rp-paper').isVisible())&&(await exp.isEnabled());
  });
  await visible(page,'#body .report-nav');
  await visible(page,invalid?'#body .callout.bad':'#body .rp-paper');
  assert.equal(await page.locator('#body [data-a="rpExport"]').isDisabled(),invalid);
  assert.equal(await page.locator('#body [data-a="rpBatch"]').isDisabled(),invalid);
}
const actions={
  'STATE-projects-empty':async p=>{
    await click(p,'[data-go="projects"]');
    await p.locator('#lQ').fill('WCP-PROTOTYPE-NO-MATCH-20261206');
    await textIs(p,'#stage .empty-state h3','没有找到项目');
    await visible(p,'#eClear');
    assert.equal(await p.locator('#stage tr[data-p]').count(),0);
  },
  'STATE-projects-populated':async p=>{
    await click(p,'[data-go="projects"]');
    await visible(p,'#stage tr[data-p]');await visible(p,'#stage tr[data-ss]');
    await visible(p,'#projDock');await visible(p,'#lQ');
  },
  'STATE-book-empty':async p=>{
    await openSeedSection(p,()=>p.locator('#body tr.empty').isVisible());
    await textIs(p,'#body .empty-state h3','还没有定额子目');
    await visible(p,'#libDock');
  },
  'STATE-book-populated':book,
  'STATE-book-adjust':async p=>{
    await book(p);await click(p,'#drawer [data-d="std"]');
    await visible(p,'#drawer [data-d="std"].active');
    await countVisible(p,'#drawer .dz-pane',3);
    await visible(p,'#dbConv');await visible(p,'#dbList');
  },
  'STATE-book-confirm':async p=>{
    await book(p);await click(p,'#resetBtn');
    await textIs(p,'#confirmDlg #cfTitle','重置演示数据');
    await visible(p,'#confirmDlg[open]');await visible(p,'#cfOk');
    // Capture before confirming; the reset action must never be executed.
  },
  'STATE-glj-populated':async p=>{
    await book(p);await click(p,'[data-sv="glj"]');
    await visible(p,'[data-sv="glj"].active');
    await visible(p,'#body table tbody tr');await visible(p,'[data-a="gljbatch"]');
  },
  'STATE-fee-populated':async p=>{
    await book(p);await click(p,'[data-sv="fee"]');
    await visible(p,'[data-sv="fee"].active');
    await visible(p,'#body tr[data-frow]');await visible(p,'#body [data-fr="xs"]');
  },
  'STATE-section-report-preview':p=>report(p,false,false),
  'STATE-section-report-invalid':p=>report(p,false,true),
  'STATE-part23-populated':async p=>{
    await book(p);await click(p,'[data-pv="part23"]');
    await visible(p,'[data-pv="part23"].active');
    await visible(p,'#body [data-t23]');await visible(p,'#body [data-a="t23pick"]');
  },
  'STATE-project-report-preview':p=>report(p,true,false),
  'STATE-project-report-check':async p=>{
    await report(p,true,false);await click(p,'#body [data-a="rpBatch"]');
    await textIs(p,'#rpDlgT','生成前校验');await visible(p,'#rpDlg[open]');
    await visible(p,'#rpDlg .rp-chk-sec');await visible(p,'#rpDlgA1');await visible(p,'#rpDlgA2');
    // Do not invoke draft or formal output, even in the original demo.
  },
  'STATE-project-report-invalid':p=>report(p,true,true),
  'STATE-files-populated':async p=>{
    await book(p);await click(p,'[data-pv="files"]');
    await visible(p,'[data-pv="files"].active');await visible(p,'#body .fl-nm');
  },
  'STATE-basedata-populated':async p=>{
    await click(p,'[data-go="basedata"]');
    await countVisible(p,'#stage .bd-grid > section',4);
    await visible(p,'[data-a="import"]');
  },
  'STATE-basedata-rejected':async p=>{
    await click(p,'[data-go="basedata"]');await click(p,'[data-a="import"]');
    await textIs(p,'#dlgTitle','导入定额库');await click(p,'#dlgOk');
    // The original uses a 400 ms timer to show its fixed rejection example.
    await p.getByText('导入校验未通过',{exact:true}).waitFor({state:'visible'});
    await textIs(p,'#dlgTitle','导入校验未通过');await visible(p,'#dlg textarea[name="x"]');
  },
};
async function capture(browser,html,dir,state){
  const context=await browser.newContext({viewport,deviceScaleFactor:1,serviceWorkers:'block',acceptDownloads:false,permissions:[]});
  let error=false,blocked=0,download=false,popup=false;
  try{
    await context.route('**/*',async route=>{
      const q=route.request();
      if(q.url()===originalUrl&&q.isNavigationRequest()&&q.resourceType()==='document'){
        await route.fulfill({status:200,contentType:'text/html; charset=utf-8',body:html,
          headers:{'Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'",'Cache-Control':'no-store'}});
      }else{blocked++;await route.abort();}
    });
    const page=await context.newPage();
    context.on('page',()=>{popup=true;});
    page.on('pageerror',()=>{error=true;});
    page.on('download',d=>{download=true;void d.cancel().catch(()=>{});});
    page.setDefaultTimeout(5000);
    await page.goto(originalUrl,{waitUntil:'load',timeout:15000});
    await visible(page,'#mainNav [data-go="projects"]');
    await actions[state](page);
    assert.ok(!error&&!download&&!popup,'ORIGINAL_BROWSER_FAULT');
    const bytes=await page.screenshot({animations:'disabled',scale:'css',type:'png',fullPage:false,timeout:10000});
    assert.ok(!error&&!download&&!popup,'ORIGINAL_BROWSER_FAULT');
    const image=pngFacts(bytes);
    assert.deepEqual({width:image.width,height:image.height},viewport);
    const file=state+'.png';
    writePrivate(dir,file,bytes);
    return {state,status:'ORIGINAL_CAPTURE_ONLY',file,image,blockedRequests:blocked};
  }catch(e){
    return {state,status:'NOT_CAPTURED',reason:e.message==='SEED_STATE_NOT_REACHABLE'?'SEED_STATE_NOT_REACHABLE':'UI_OR_BROWSER_CHECK_FAILED',blockedRequests:blocked};
  }finally{await context.close();}
}
async function main(){
  let phase='private-local-only';
  try{
    assert.ok(!process.env.CI&&!process.env.GITHUB_ACTIONS,'ORDINARY_CI_FORBIDDEN');
    phase='arguments';
    const args=process.argv.slice(2);
    assert.equal(args.length,7,'EXPECTED_SOURCE_OUT_CANDIDATE_DIR_SHA_CHECKOUT_RUN_ATTEMPT');
    const [source,out,candidateDir,candidate,checkout,runId,attempt]=args;
    assert.ok(sha(candidate)&&sha(checkout)&&positive(runId)&&positive(attempt));
    phase='fixed-original';
    const html=bounded(absoluteExisting(source),2*1024*1024),original=checkOriginal(html);
    phase='candidate-manifest';
    const cdir=absoluteExisting(candidateDir);
    const actual=buildManifest(cdir,{candidate,checkout,runId,attempt},true);
    assert.equal(bounded(join(cdir,'visual-manifest.json'),2*1024*1024).toString('utf8'),canonical(actual),'CANDIDATE_MANIFEST_CHANGED');
    const baseline=readBaseline();
    assert.deepEqual(Object.keys(actions).sort(),[...baseline.states].sort(),'ORIGINAL_STATE_CONTRACT_CHANGED');
    phase='private-output';
    const dir=privateOutput(out);
    phase='browser';
    const mod=process.env.WCP_PLAYWRIGHT_MODULE;
    assert.ok(typeof mod==='string'&&isAbsolute(mod),'PLAYWRIGHT_MODULE_REQUIRED');
    const {chromium}=require(mod);
    const browser=await chromium.launch({headless:true});
    let records=[],browserVersion;
    try{
      browserVersion=browser.version();
      for(const state of baseline.states){
        const record=await capture(browser,html,dir,state);
        records.push(record);
        console.log('WCP-ORIGINAL-PROTOTYPE',state,record.status);
      }
    }finally{await browser.close();}
    phase='pair-index';
    const pairs=pairStates(baseline.states,records,actual);
    writePrivate(dir,'prototype-pair-index.json',canonical({schemaVersion:'WCP-ORIGINAL-PROTOTYPE-PAIR-1',original,baseline,viewport,browserVersion,candidateIdentity:actual.identity,candidateBrowserVersion:actual.browserVersion,pairs,reviewStatus:'NOT_REVIEWED',assistiveTechnology:'NOT_RUN',officeRendering:'NOT_RUN',visualAcceptance:false,industryAcceptance:false}));
    console.log('WCP-ORIGINAL-PROTOTYPE PAIR_INDEX_ONLY',pairs.filter(x=>x.status==='PAIR_READY_FOR_HUMAN_REVIEW').length+'/'+pairs.length);
    if(records.some(x=>x.status==='NOT_CAPTURED'))process.exitCode=2;
  }catch(e){console.error('WCP-ORIGINAL-PROTOTYPE FAILED',phase,e.name);process.exitCode=1;}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))await main();
