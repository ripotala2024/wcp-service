// Candidate-only synthetic screenshot evidence. No visual/industry approval.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {constants,closeSync,fstatSync,lstatSync,mkdirSync,openSync,readSync,readdirSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const repo=fileURLToPath(new URL('../../../',import.meta.url));
const baselinePath='docs/prototypes/wcp/prototype-baseline.json';
const baselineBlob='ff6d2e1cef2f7ee328ce49a1d1521a385f90d329';
const captureVersion='WCP-SYNTHETIC-VISUAL-CAPTURE-1';
const manifestVersion='WCP-SYNTHETIC-VISUAL-MANIFEST-1';
const maxPng=16*1024*1024;
const hash=(algorithm,bytes)=>createHash(algorithm).update(bytes).digest('hex');
const sha=s=>typeof s==='string'&&/^[0-9a-f]{40}$/.test(s);
const digest=s=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s);
const positive=s=>typeof s==='string'&&/^[1-9][0-9]{0,19}$/.test(s);
const canonical=value=>JSON.stringify(value,null,2)+'\n';
const fields=(value,keys)=>assert.deepEqual(Object.keys(value).sort(),[...keys].sort());
const role=(key,role,name,expect='visible')=>({key,role,name,expect});
const id=(key,testId,expect='visible')=>({key,testId,expect});
const label=(key,label,expect='visible')=>({key,label,expect});
const text=(key,text,expect='visible')=>({key,text,expect});
const css=(key,selector,expect='visible')=>({key,selector,expect});
const spec=(state,checks,width=1440,height=960)=>({state,viewport:{width,height},checks});
const bookDetail=[id('selected-item','selected-item'),id('resources','selected-resources'),css('quota-library','.quota-library'),css('three-drawer-panes','.drawer-grid .drawer-pane',3)];
const nativeBook=[role('book-table','table','造价书子目明细'),...bookDetail];
const fee=[role('fee-heading','heading','施工取费'),label('fee-state','计取状态'),label('fee-value','费率')];
export const CAPTURES=Object.freeze({
  'project-list-1440':spec('STATE-projects-populated',[role('project-heading','heading','项目列表'),role('create','button','创建项目 / 重试'),role('fixture-project','cell','Synthetic browser project'),label('project-search','搜索项目名称'),label('stage-filter','项目阶段'),label('project-sort','项目排序')]),
  'project-sections-1440':spec('STATE-projects-populated',[role('expanded-project','button','折叠单位工程 Synthetic browser project'),role('section-list','region','单位工程列表 Synthetic browser project'),id('section-row','project-section-row'),role('direct-open','button','进入造价书 Synthetic browser coastal section')]),
  'project-empty-1440':spec('STATE-projects-empty',[id('empty-project-list','project-list-empty','text:没有找到项目，请清除筛选或新建项目。'),role('clear-filter','button','清除筛选','enabled'),role('create','button','创建项目 / 重试','enabled'),css('no-project-rows','table[aria-label="已授权项目列表"] tbody tr','absent')]),
  'book-empty-1440':spec('STATE-book-empty',[role('book-heading','heading','造价书'),text('empty-book','还没有定额子目，请从右侧定额库套用。'),role('adopt','button','套用定额 SYNTH-ARITH-001'),id('no-current','current-total','text:—')]),
  'book-1440':spec('STATE-book-populated',nativeBook),
  'book-1280':spec('STATE-book-populated',nativeBook,1280,900),
  'book-900':spec('STATE-book-populated',nativeBook,900,900),
  'professional-book-1440':spec('STATE-book-populated',[id('professional-grid','professional-book-grid'),...bookDetail]),
  'professional-tree-1440':spec('STATE-book-populated',[id('tree','professional-book-tree'),id('tree-scope','book-tree-scope'),...bookDetail]),
  'resource-price-1440':spec('STATE-glj-populated',[role('price-table','table','工料机单价明细'),label('material-price','采用价格 1 MATERIAL'),role('apply-base','button','采用全部标准基价')]),
  'professional-price-1440':spec('STATE-glj-populated',[id('professional-price','professional-price-grid'),label('resource-select','专业表格资源'),label('price-editor','专业表格采用价格')]),
  'fee-1440':spec('STATE-fee-populated',fee),
  'professional-fee-1440':spec('STATE-fee-populated',[...fee,id('professional-fee','professional-fee-grid')]),
  'section-report-1440':spec('STATE-section-report-preview',[id('report','section-report-preview'),id('report-total','report-total','text:396.00'),role('export','button','导出 Excel','enabled')]),
  'section-report-invalid-1440':spec('STATE-section-report-invalid',[text('invalid-message','请先保存并取得当前有效计算结果。'),role('export-disabled','button','导出 Excel','disabled'),id('no-report','section-report-preview','absent')]),
  'book-confirm-1440':spec('STATE-book-confirm',[role('confirm-title','heading','确认离开工作台'),role('cancel-focus','button','取消','focused'),role('confirm-action','button','确认离开')]),
  'xs-adoption-1440':spec('STATE-book-adjust',[id('xs-state','xs-adoption-state'),role('xs-preview','region','合成换算试算'),id('restored-total','current-total','text:539.00')]),
  'project-summary-1440':spec('STATE-project-report-preview',[id('selected-total','project-summary-total','text:1155.00'),role('freeze','button','冻结所选工程费'),role('section-archive','button','下载所选单位工程 Excel 包')]),
  'project-associated-versions-1440':spec('STATE-files-populated',[role('association-table','table','当前关联版本'),id('two-plan-rows','associated-plan-row',2),id('association-count','association-count','text:已读取 1 个单位工程 · 2 条关联版本'),role('refresh-associations','button','重新读取关联文件')]),
  'project-frozen-1440':spec('STATE-project-report-preview',[id('batch-id','project-frozen-id'),id('frozen-total','project-frozen-total','text:1155.00'),role('export','button','导出冻结 Excel')]),
  // Supplemental states deliberately do not claim a matching approved prototype state.
  'project-report-review-1440':spec('STATE-project-report-check',[role('review-title','heading','核对批量报表导出范围'),role('review-cancel','button','取消','focused'),role('review-confirm','button','确认下载研发报表'),css('review-members','.confirmation-scope li',2)]),
  'project-fee-reference-1440':spec('STATE-part23-populated',[role('fee-reference-heading','heading','二三部分费用参考试算'),label('first-reference-value','参考值 1'),label('reserve-value','基本预备费参考值'),id('fee-reference-result','fee-reference-result'),id('fee-reference-total','fee-reference-total','text:1313.55')]),
  'project-summary-unselected-1440':spec(null,[id('ineligible-note','summary-ineligible-note'),role('preview-disabled','button','预览所选工程费','disabled'),id('no-total','project-summary-total','absent'),role('pending-disabled','checkbox','纳入 Synthetic summary Pending','disabled'),role('a-unchecked','checkbox','纳入 Synthetic summary A','unchecked')]),
  'base-data-configurations-1440':spec('STATE-basedata-populated',[role('config-table','table','计价配置版本目录'),id('config-rows','configuration-row',2),id('config-count','configuration-count','text:已读取 2 项计价配置'),role('config-refresh','button','重新读取计价配置')]),
  'rate-reference-1440':spec(null,[id('rate-source','rate-reference-source'),role('raw-key-selection','region','原始键选择'),role('query-disabled','button','查询原始候选','disabled'),id('no-result','rate-reference-result','absent')]),
  'ordinary-reference-1440':spec(null,[id('fee-reference','ordinary-fee-result'),id('reference-history','ordinary-history-detail'),id('old-total','ordinary-history-total','text:32.05')]),
  'ordinary-source-history-1440':spec(null,[id('source-evidence','ordinary-history-source-evidence'),id('source-kind','ordinary-history-rate-origin','text:固定来源费率'),id('source-total','ordinary-history-total','text:32.05'),id('no-live-source','ordinary-reference-source','absent')])
});
function readBounded(path,max){
  const fd=openSync(path,constants.O_RDONLY|constants.O_NOFOLLOW);
  try{
    const st=fstatSync(fd);
    assert.ok(st.isFile()&&st.size>0&&st.size<=max,'INVALID_EVIDENCE_FILE');
    const data=Buffer.alloc(st.size+1);let pos=0;
    while(pos<data.length){const n=readSync(fd,data,pos,data.length-pos,null);if(n===0)break;pos+=n;}
    assert.equal(pos,st.size,'EVIDENCE_FILE_CHANGED');
    assert.equal(fstatSync(fd).size,st.size,'EVIDENCE_FILE_CHANGED');
    return data.subarray(0,pos);
  }finally{closeSync(fd);}
}
function readCanonical(path,max=512*1024){
  const raw=readBounded(path,max).toString('utf8'),value=JSON.parse(raw);
  assert.equal(raw,canonical(value),'NONCANONICAL_EVIDENCE_JSON');return value;
}
export function readBaseline(){
  const bytes=readBounded(join(repo,baselinePath),512*1024);
  assert.equal(hash('sha1',Buffer.concat([Buffer.from('blob '+bytes.length+'\0'),bytes])),baselineBlob,'PROTOTYPE_BASELINE_CHANGED');
  const value=JSON.parse(bytes.toString('utf8'));
  const states=value.states.map(x=>x.id);
  assert.equal(new Set(states).size,states.length);assert.ok(states.length>0);
  for(const s of Object.values(CAPTURES))if(s.state!==null)assert.ok(states.includes(s.state),'UNKNOWN_PROTOTYPE_STATE');
  return {blob:baselineBlob,version:value.prototypeVersion,states};
}
function identityShape(value){
  fields(value,['candidate','checkout','base','event','runId','attempt','baselineBlob','prototypeVersion']);
  assert.ok(sha(value.candidate)&&sha(value.checkout));
  assert.equal(value.baselineBlob,baselineBlob);
  assert.ok(typeof value.prototypeVersion==='string'&&value.prototypeVersion.length<=512);
  assert.ok(['local','push','pull_request'].includes(value.event));
  if(value.event==='local'){assert.equal(value.runId,null);assert.equal(value.attempt,null);}
  else assert.ok(positive(value.runId)&&positive(value.attempt),'INVALID_CI_RUN');
  if(value.event==='pull_request')assert.ok(sha(value.base));
  else {assert.equal(value.base,null);assert.equal(value.checkout,value.candidate);}
}
export function currentIdentity(){
  const checkout=execFileSync('git',['rev-parse','HEAD'],{cwd:repo,encoding:'utf8'}).trim();
  const event=process.env.GITHUB_EVENT_NAME||'local';
  let candidate=checkout,base=null,runId=null,attempt=null;
  if(event!=='local'){
    assert.equal(checkout,process.env.GITHUB_SHA,'CI_CHECKOUT_MISMATCH');
    runId=process.env.GITHUB_RUN_ID;attempt=process.env.GITHUB_RUN_ATTEMPT;
    if(event==='pull_request'){
      const e=JSON.parse(readBounded(process.env.GITHUB_EVENT_PATH,16*1024*1024).toString('utf8'));
      candidate=e.pull_request.head.sha;base=e.pull_request.base.sha;
      // GitHub's default PR checkout is the merge test commit, not the
      // branch HEAD. Preserve both and check the actual parents.
      if(checkout!==candidate){
        const parents=execFileSync('git',['rev-list','--parents','-n','1',checkout],{cwd:repo,encoding:'utf8'}).trim().split(/\s+/);
        // The default shallow checkout may hide parent traversal; inspect
        // the actual commit object, whose parent lines remain available.
        const raw=execFileSync('git',['cat-file','-p',checkout],{cwd:repo,encoding:'utf8'});
        const declared=raw.split('\n\n')[0].split('\n').filter(x=>x.startsWith('parent ')).map(x=>x.slice(7));
        assert.deepEqual(declared,[base,candidate],'PR_MERGE_PARENTS_MISMATCH');
        if(parents.length>1)assert.deepEqual(parents,[checkout,base,candidate]);
      }
    }else assert.equal(event,'push','UNSUPPORTED_CI_EVENT');
  }
  const baseline=readBaseline(),value={candidate,checkout,base,event,runId,attempt,baselineBlob:baseline.blob,prototypeVersion:baseline.version};
  identityShape(value);return value;
}
const crcTable=Uint32Array.from({length:256},(_,i)=>{
  let c=i;for(let n=0;n<8;n++)c=(c&1)?(0xedb88320^(c>>>1)):(c>>>1);return c>>>0;
});
function crc32(bytes){let c=0xffffffff;for(const b of bytes)c=crcTable[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0;}
export function pngFacts(bytes){
  assert.ok(Buffer.isBuffer(bytes)&&bytes.length>=45&&bytes.length<=maxPng,'PNG_SIZE');
  assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a','PNG_SIGNATURE');
  let p=8,width=0,height=0,header=false,idat=false,end=false,chunks=0;
  while(p<bytes.length){
    assert.ok(++chunks<=4096&&p+12<=bytes.length,'PNG_CHUNK_LIMIT');
    const n=bytes.readUInt32BE(p),type=bytes.toString('ascii',p+4,p+8),next=p+12+n;
    assert.ok(/^[A-Za-z]{4}$/.test(type)&&next<=bytes.length,'PNG_CHUNK_LENGTH');
    assert.equal(crc32(bytes.subarray(p+4,p+8+n)),bytes.readUInt32BE(p+8+n),'PNG_CHUNK_CRC');
    if(!header){assert.ok(type==='IHDR'&&n===13,'PNG_HEADER');width=bytes.readUInt32BE(p+8);height=bytes.readUInt32BE(p+12);
      assert.ok(width>0&&width<=2000&&height>0&&height<=16000&&width*height<=25_000_000,'PNG_DIMENSIONS');header=true;
    }else assert.notEqual(type,'IHDR','PNG_DUPLICATE_HEADER');
    if(type==='IDAT')idat=true;
    if(type==='IEND'){assert.ok(n===0&&idat&&next===bytes.length,'PNG_END');end=true;}
    p=next;
  }
  assert.ok(header&&idat&&end,'PNG_INCOMPLETE');
  return {width,height,bytes:bytes.length,sha256:hash('sha256',bytes)};
}
async function checkAnchors(root,s,name,phase){
  for(const check of s.checks){
    try{
    const x=check.role?root.getByRole(check.role,{name:check.name,exact:true}):check.testId?root.getByTestId(check.testId):check.label?root.getByLabel(check.label,{exact:true}):check.text?root.getByText(check.text,{exact:true}):root.locator(check.selector);
    if(check.expect==='absent'){assert.equal(await x.count(),0,check.key);continue;}
    if(typeof check.expect==='number'){
      assert.equal(await x.count(),check.expect,check.key);for(const el of await x.all())await el.waitFor({state:'visible'});continue;
    }
    await x.waitFor({state:'visible'});assert.equal(await x.count(),1,check.key);
    if(check.expect==='disabled')assert.equal(await x.isDisabled(),true,check.key);
    if(check.expect==='enabled')assert.equal(await x.isEnabled(),true,check.key);
    if(check.expect==='focused')assert.equal(await x.evaluate(el=>document.activeElement===el),true,check.key);
    if(check.expect==='unchecked')assert.equal(await x.isChecked(),false,check.key);
    if(check.expect.startsWith('text:'))assert.equal(await x.innerText(),check.expect.slice(5),check.key);
    }catch(err){
      console.error('WCP-VISUAL ANCHOR_FAILED',name,phase,check.key,err.name);
      throw err;
    }
  }
}
function directory(path){const st=lstatSync(path);assert.ok(st.isDirectory()&&!st.isSymbolicLink(),'INVALID_VISUAL_DIRECTORY');}
export async function captureVisual(page,root,name){
  const dir=process.env.WCP_VISUAL_DIR;if(!dir)return;
  const s=CAPTURES[name];assert.ok(s,'UNKNOWN_VISUAL_CAPTURE');
  const identity=currentIdentity(),viewport=page.viewportSize();
  assert.deepEqual(viewport,s.viewport,'VISUAL_VIEWPORT');
  await root.waitFor({state:'visible'});
  assert.equal(await page.locator('input[type=password]').count(),0,'NO_LOGIN_CAPTURE');
  await checkAnchors(root,s,name,'before');
  const bytes=await root.screenshot({animations:'disabled',scale:'css',type:'png'});
  await checkAnchors(root,s,name,'after');
  const image=pngFacts(bytes);assert.ok(image.width<=viewport.width+2,'VISUAL_HORIZONTAL_OVERFLOW');
  const browserVersion=page.context().browser()?.version();
  assert.ok(typeof browserVersion==='string'&&browserVersion.length>0&&browserVersion.length<=100);
  const record={schemaVersion:captureVersion,identity,name,prototypeState:s.state,viewport,browserVersion,checks:s.checks.map(x=>x.key),image};
  mkdirSync(dir,{recursive:true,mode:0o700});directory(dir);
  writeFileSync(join(dir,name+'.png'),bytes,{flag:'wx',mode:0o600});
  writeFileSync(join(dir,name+'.json'),canonical(record),{flag:'wx',mode:0o600});
  console.log('WCP-VISUAL CAPTURE',name,image.width+'x'+image.height,image.sha256);
}
export function buildManifest(dir,expected,withManifest=false){
  directory(dir);
  const baseline=readBaseline(),names=Object.keys(CAPTURES).sort();
  const expectedFiles=names.flatMap(name=>[name+'.png',name+'.json']);
  if(withManifest)expectedFiles.push('visual-manifest.json');
  assert.deepEqual(readdirSync(dir).sort(),expectedFiles.sort(),'VISUAL_FILE_SET_MISMATCH');
  let identity,browserVersion;const captures=[];
  for(const name of names){
    const s=CAPTURES[name],record=readCanonical(join(dir,name+'.json'));
    fields(record,['schemaVersion','identity','name','prototypeState','viewport','browserVersion','checks','image']);
    assert.equal(record.schemaVersion,captureVersion);assert.equal(record.name,name);
    identityShape(record.identity);
    assert.equal(record.identity.baselineBlob,baseline.blob);assert.equal(record.identity.prototypeVersion,baseline.version);
    assert.equal(record.identity.candidate,expected.candidate,'VISUAL_STALE_CANDIDATE');
    assert.equal(record.identity.checkout,expected.checkout,'VISUAL_STALE_CHECKOUT');
    if(expected.runId!==undefined)assert.equal(record.identity.runId,expected.runId);
    if(expected.attempt!==undefined)assert.equal(record.identity.attempt,expected.attempt);
    if(expected.event!==undefined)assert.deepEqual(record.identity,expected,'VISUAL_CI_IDENTITY_MISMATCH');
    identity??=record.identity;assert.deepEqual(record.identity,identity,'VISUAL_MIXED_RUN');
    browserVersion??=record.browserVersion;
    assert.ok(typeof record.browserVersion==='string'&&record.browserVersion.length>0&&record.browserVersion.length<=100);
    assert.equal(record.browserVersion,browserVersion,'VISUAL_MIXED_BROWSER');
    assert.equal(record.prototypeState,s.state);assert.deepEqual(record.viewport,s.viewport);
    assert.deepEqual(record.checks,s.checks.map(x=>x.key),'VISUAL_ANCHOR_SET');
    const image=pngFacts(readBounded(join(dir,name+'.png'),maxPng));
    assert.ok(image.width<=s.viewport.width+2,'VISUAL_HORIZONTAL_OVERFLOW');
    assert.deepEqual(record.image,image,'VISUAL_IMAGE_MISMATCH');
    captures.push({name,prototypeState:s.state,viewport:s.viewport,checks:record.checks,image});
  }
  return {schemaVersion:manifestVersion,status:'SYNTHETIC_CANDIDATE_CAPTURE_ONLY',identity,browserVersion,
    captures,prototypeStates:baseline.states.map(state=>{
      const files=captures.filter(x=>x.prototypeState===state).map(x=>x.name+'.png');
      return {state,status:files.length?'CANDIDATE_PARTIAL_CAPTURE_ONLY':'NOT_CAPTURED',files};
    }),prototypeComparison:'NOT_RUN',assistiveTechnology:'NOT_RUN',officeRendering:'NOT_RUN',visualAcceptance:false};
}
function cli(){
  const [command,path,candidate,checkout,runId,attempt]=process.argv.slice(2);
  assert.ok(path&&['collect','verify'].includes(command),'VISUAL_USAGE');
  const dir=resolve(path);
  let manifest;
  if(command==='collect'){
    assert.equal(candidate,undefined);
    const identity=currentIdentity();manifest=buildManifest(dir,identity);
    writeFileSync(join(dir,'visual-manifest.json'),canonical(manifest),{flag:'wx',mode:0o600});
    assert.deepEqual(buildManifest(dir,identity,true),readCanonical(join(dir,'visual-manifest.json'),2*1024*1024));
  }else{
    assert.ok(sha(candidate)&&sha(checkout),'EXPLICIT_VISUAL_REVISION_PINS_REQUIRED');
    assert.ok((runId===undefined&&attempt===undefined)||(positive(runId)&&positive(attempt)),'VISUAL_RUN_PINS_REQUIRED_TOGETHER');
    manifest=buildManifest(dir,{candidate,checkout,runId,attempt},true);
    assert.deepEqual(manifest,readCanonical(join(dir,'visual-manifest.json'),2*1024*1024),'VISUAL_MANIFEST_CHANGED');
  }
  console.log('WCP-VISUAL MANIFEST_VERIFIED',manifest.identity.candidate,manifest.identity.checkout,
    manifest.captures.length+' captures',manifest.prototypeStates.filter(s=>s.files.length).length+'/'+manifest.prototypeStates.length+' partial states',
    '(not visual or industry acceptance)');
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))cli();
