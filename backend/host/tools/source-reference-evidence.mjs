// Private local evidence from a disposable host, not a G05 observation or
// signature. Exact DB artifacts and separate actual HTTP response bodies.
import {createHash,randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {openSync,closeSync,readSync,writeFileSync,fsyncSync,fstatSync,lstatSync,
  realpathSync,linkSync,unlinkSync,chmodSync,constants} from 'node:fs';
import {resolve,relative,isAbsolute,sep,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {isDeepStrictEqual} from 'node:util';

export const VERSION='WCP-SOURCE-REFERENCE-EVIDENCE-1';
export const REPORT_EVIDENCE_VERSION='WCP-SOURCE-REFERENCE-EVIDENCE-2';
const REPORT_VERSION='WCP-ORDINARY-REFERENCE-XLSX-1',REPORT_MIME='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const ROOT=fileURLToPath(new URL('../../../',import.meta.url));
const SHA=/^[0-9a-f]{64}$/,REV=/^[0-9a-f]{40}$/;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MAX_RESPONSE=524288,MAX_PACKAGE=16*1024*1024;
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const need=(ok,code)=>{if(!ok)throw new Error(code);};
const eq=(a,b,code)=>need(isDeepStrictEqual(a,b),code);
const flags=v=>v?.adoptionAllowed===false&&v.calculationAllowed===false&&v.issueAllowed===false;
const exact=(v,fields)=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===fields.length&&fields.every(k=>Object.hasOwn(v,k));
// Whitelist all names used in SQL. No SQL fragments from user input.
const ARTIFACTS=Object.freeze([
  ['scenario','scenario_bytes','scenario_sha256',262144],
  ['plan','plan_bytes','plan_artifact_sha256',1048576],
  ['input','input_bytes','input_artifact_sha256',1048576],
  ['receipt','receipt_bytes','receipt_sha256',2097152],
  ['ratePayload','rate_payload_bytes','rate_payload_sha256',2097152],
  ['rateCatalog','rate_catalog_bytes','rate_catalog_sha256',2097152],
  ['rateProof','rate_proof_bytes','rate_proof_sha256',262144]
]);
function expectedHashes(d){
  return {scenario:d.run.scenarioSha256,plan:d.planArtifactSha256,input:d.inputArtifactSha256,
    receipt:d.run.receiptSha256,ratePayload:d.sourceEvidence.sourcePayloadSha256,
    rateCatalog:d.sourceEvidence.catalogSha256,rateProof:d.sourceEvidence.rateProofSha256};
}
function artifact(bytes,limit){
  need(Buffer.isBuffer(bytes)&&bytes.length>0&&bytes.length<=limit,'EVIDENCE_ARTIFACT_SIZE');
  return {sha256:sha(bytes),byteLength:bytes.length,base64:bytes.toString('base64')};
}
function decode(a,limit){
  need(exact(a,['sha256','byteLength','base64'])&&typeof a.sha256==='string'&&SHA.test(a.sha256)
    &&Number.isInteger(a.byteLength)&&a.byteLength>0&&a.byteLength<=limit
    &&typeof a.base64==='string'&&a.base64.length===4*Math.ceil(a.byteLength/3),'EVIDENCE_ARTIFACT_FORMAT');
  const bytes=Buffer.from(a.base64,'base64');
  need(bytes.length===a.byteLength&&bytes.toString('base64')===a.base64&&sha(bytes)===a.sha256,'EVIDENCE_ARTIFACT_DIGEST');
  return bytes;
}
function json(bytes){
  const text=bytes.toString('utf8');need(Buffer.from(text,'utf8').equals(bytes),'EVIDENCE_UTF8');
  try{return JSON.parse(text);}catch{throw new Error('EVIDENCE_JSON');}
}
function envelope(a){
  const bytes=decode(a,MAX_RESPONSE),v=json(bytes);
  // These are actual service Jackson responses, rather than arbitrary JSON.
  need(exact(v,['data','requestId'])&&UUID.test(v.requestId)&&v.data&&flags(v.data),'EVIDENCE_RESPONSE_ENVELOPE');
  return v;
}
function detail(d,kind,candidate){
  need(d?.mode==='ORDINARY_REFERENCE_ARCHIVE_ONLY'&&flags(d)&&d.rateOrigin==='FIXED_SOURCE_SELECTION_ONLY'
    &&d.run?.rateOrigin===d.rateOrigin&&d.run.evidenceKind===kind&&UUID.test(d.run.id)&&d.run.executorRevision===candidate
    &&typeof d.run.createdAt==='string'&&Number.isFinite(Date.parse(d.run.createdAt))&&SHA.test(d.run.planSha256)
    &&SHA.test(d.inputSha256)&&d.sourceEvidence?.policyVersion==='REFERENCE-EXPLICIT-V1'
    &&d.sourceEvidence.catalogIdentity?.sourcePayloadSha256===d.sourceEvidence.sourcePayloadSha256
    &&d.sourceEvidence.catalogIdentity?.standardId==='CN-19Water-Coastal-FL'
    &&flags(d.preview)&&flags(d.preview.source)&&flags(d.preview.direct)&&flags(d.preview.fee)&&flags(d.trace)
    &&d.preview.source.quota?.evidenceKind===kind&&d.trace.planSha256===d.run.planSha256
    &&d.trace.inputSha256===d.inputSha256&&d.trace.fees?.length===16&&d.preview.fee.steps?.length===16
    &&Array.isArray(d.sourceEvidence.rates),'EVIDENCE_RUN_IDENTITY');
  const q=d.preview.source.quota,c=d.sourceEvidence.catalogIdentity;
  if(kind==='REFERENCE_ONLY'){
    need(q.id==='10248'&&q.sourceRepository==='ripotala2024/wcp-docs'
      &&q.sourceRevision==='d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc'
      &&c.repository===q.sourceRepository&&c.revision===q.sourceRevision,'EVIDENCE_REAL_SOURCE_IDENTITY');
  }else need(kind==='SYNTHETIC_TEST'&&q.sourceRepository==='synthetic-test'&&c.repository==='synthetic-test','EVIDENCE_FIXTURE_IDENTITY');
  for(const h of Object.values(expectedHashes(d)))need(typeof h==='string'&&SHA.test(h),'EVIDENCE_RUN_HASH');
}
export async function readHttpResponse(r){
  // Only for existing loopback probe calls. Retain exact UTF-8 response bytes,
  // no headers containing tokens/cookies, and no printed response on error.
  const chunks=[];let n=0;
  for await(const part of r.body??[]){
    n+=part.length;need(n<=MAX_RESPONSE,'EVIDENCE_RESPONSE_LIMIT');chunks.push(Buffer.from(part));
  }
  const raw=Buffer.concat(chunks);let parsed={};
  try{parsed=json(raw);}catch{}
  return {status:r.status,json:parsed,cache:r.headers.get('cache-control'),raw};
}
function captureResponse(response){
  need(response?.status===200&&response.cache==='no-store','EVIDENCE_HTTP_STATUS');
  return artifact(response.raw,MAX_RESPONSE);
}
export function readDisposableArchive(id){
  need(UUID.test(id),'EVIDENCE_RUN_IDENTITY');
  const args=['inspect','--format','{{index .Config.Labels "wcp.disposable"}}','wcp-mvp-mysql'];
  need(execFileSync('docker',args,{encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:10000}).trim()==='true','EVIDENCE_DISPOSABLE_REQUIRED');
  const query='SELECT '+ARTIFACTS.flatMap(([,column,digest])=>['HEX('+column+')',digest]).join(',')+
    " FROM wcp_ordinary_reference_run WHERE tenant_id=91001 AND id='"+id+"' AND rate_origin='FIXED_SOURCE_SELECTION_ONLY';";
  const result=execFileSync('docker',['exec','-i','-e','MYSQL_PWD','wcp-mvp-mysql','mysql','-uroot',
    '--batch','--skip-column-names','--default-character-set=utf8mb4','jeecg-boot'],
    {input:query,encoding:'utf8',stdio:['pipe','pipe','pipe'],timeout:20000,maxBuffer:24*1024*1024}).trim().split('\t');
  need(result.length===ARTIFACTS.length*2,'EVIDENCE_DB_ROW');
  return Object.fromEntries(ARTIFACTS.map(([name,,,max],i)=>{
    const hex=result[i*2],h=result[i*2+1];
    need(typeof hex==='string'&&hex.length>0&&hex.length<=max*2&&hex.length%2===0&&/^[0-9A-F]+$/.test(hex),'EVIDENCE_DB_BYTES');
    const a=artifact(Buffer.from(hex,'hex'),max);need(a.sha256===h,'EVIDENCE_DB_DIGEST');return [name,a];
  }));
}
function checkReportEvidence(report,d){
  need(exact(report,['version','runId','receiptSha256','artifact'])&&report.version===REPORT_VERSION
    &&report.runId===d.run.id&&report.receiptSha256===d.run.receiptSha256,'EVIDENCE_REFERENCE_REPORT_IDENTITY');
  const bytes=decode(report.artifact,524288);
  const input=JSON.stringify({base64:bytes.toString('base64'),sha256:report.artifact.sha256,detail:d});
  let output;
  try{
    output=execFileSync('python3',[fileURLToPath(new URL('./ordinary-reference-report-check.py',import.meta.url))],
      {input,encoding:'utf8',stdio:['pipe','pipe','pipe'],timeout:15000,maxBuffer:65536,env:{PATH:process.env.PATH}});
  }catch{throw new Error('EVIDENCE_REFERENCE_REPORT_ROWS');}
  const r=json(Buffer.from(output,'utf8'));
  need(r.status==='REFERENCE_REPORT_ROWS_MATCH_ONLY'&&r.sheetCount===7&&r.industryAcceptance===false
    &&r.officialReportProduced===false,'EVIDENCE_REFERENCE_REPORT_ROWS');
  return r.rowCount;
}
export function captureEvidence({kind,candidateSha,authorizedScenario,created,reopened,replayed,artifacts,referenceReport}){
  const bundle={schemaVersion:referenceReport?REPORT_EVIDENCE_VERSION:VERSION,evidenceKind:kind,candidateSha,
    authorizedScenario:authorizedScenario?artifact(authorizedScenario,32768):null,
    responses:{created:captureResponse(created),reopened:captureResponse(reopened),replayed:captureResponse(replayed)},artifacts,
    referenceOnly:true,industryAcceptance:false,officialReportProduced:false};
  if(referenceReport){
    const d=created.json.data,h=referenceReport.headers;
    const a=artifact(referenceReport.raw,524288);
    need(referenceReport.status===200&&h.get('content-type')===REPORT_MIME&&h.get('cache-control')==='no-store'
      &&h.get('x-wcp-reference-report-version')===REPORT_VERSION&&h.get('x-wcp-reference-run-id')===d.run.id
      &&h.get('x-wcp-reference-receipt-sha256')===d.run.receiptSha256&&h.get('x-wcp-reference-report-sha256')===a.sha256,
      'EVIDENCE_REFERENCE_REPORT_HTTP');
    bundle.referenceReport={version:REPORT_VERSION,runId:d.run.id,receiptSha256:d.run.receiptSha256,artifact:a};
  }
  validateEvidence(bundle,candidateSha);
  return bundle;
}
export function validateEvidence(bundle,expectedCandidate){
  const hasReport=bundle?.schemaVersion===REPORT_EVIDENCE_VERSION;
  const fields=['schemaVersion','evidenceKind','candidateSha','authorizedScenario','responses','artifacts',
    'referenceOnly','industryAcceptance','officialReportProduced',...(hasReport?['referenceReport']:[])];
  need(exact(bundle,fields)&&(hasReport||bundle.schemaVersion===VERSION)&&REV.test(expectedCandidate)
    &&bundle.candidateSha===expectedCandidate&&bundle.referenceOnly===true&&bundle.industryAcceptance===false
    &&bundle.officialReportProduced===false&&['REFERENCE_ONLY','SYNTHETIC_TEST'].includes(bundle.evidenceKind),'EVIDENCE_FORMAT');
  need(exact(bundle.responses,['created','reopened','replayed'])&&exact(bundle.artifacts,ARTIFACTS.map(a=>a[0])),'EVIDENCE_CLOSURE');
  const {created,reopened,replayed}=Object.fromEntries(Object.entries(bundle.responses).map(([k,a])=>[k,envelope(a)]));
  const d=created.data;
  for(const response of [created,reopened,replayed])detail(response.data,bundle.evidenceKind,expectedCandidate);
  need(new Set([created.requestId,reopened.requestId,replayed.requestId]).size===3,'EVIDENCE_RESPONSE_REUSE');
  need(d.replayed===false&&reopened.data.replayed===false&&replayed.data.replayed===true,'EVIDENCE_REPLAY_STATE');
  eq(reopened.data,d,'EVIDENCE_REOPEN_DIFFERENCE');eq(replayed.data,{...d,replayed:true},'EVIDENCE_REPLAY_DIFFERENCE');
  const hashes=expectedHashes(d),raw={};
  for(const [name,,,max] of ARTIFACTS){
    const a=bundle.artifacts[name];raw[name]=decode(a,max);need(a.sha256===hashes[name],'EVIDENCE_RUN_ARTIFACT_BINDING');
  }
  const s=json(raw.scenario),p=json(raw.ratePayload),q=d.preview.source.quota;
  need(s.format==='WCP-ORDINARY-SOURCE-HOST-SCENARIO-1'&&s.kind===bundle.evidenceKind&&s.inputSha===d.inputSha256
    &&s.proofSha===d.sourceEvidence.rateProofSha256,'EVIDENCE_FROZEN_SCENARIO');
  eq(s.preview,d.preview,'EVIDENCE_FROZEN_PREVIEW');
  const scenario=s.request?.scenario;
  need(s.request?.expectedPlanSha256===d.run.planSha256&&s.request?.expectedCatalogSha256===hashes.rateCatalog
    &&scenario?.expectedRatePayloadSha256===hashes.ratePayload&&scenario?.expectedPayloadSha256===q.payloadSha256
    &&scenario?.expectedViewSha256===d.preview.source.viewSha256&&p.evidenceKind===bundle.evidenceKind
    &&p.sourceRepository===q.sourceRepository&&Array.isArray(p.cells),'EVIDENCE_SOURCE_BINDING');
  const feeCodes=new Set(['Aqwm','Lssg','Dyjye','Cldy','Sgfz','Sgjtc','Whgctc','Qygl','Lr','ShbxZfgjj','Sj']);
  const rateRows=scenario.rates,selections=s.request.selections;
  need(Array.isArray(rateRows)&&rateRows.length===11&&new Set(rateRows.map(x=>x.feeCode)).size===11
    &&rateRows.every(x=>feeCodes.has(x.feeCode)&&['APPLIED','NOT_COUNTED'].includes(x.state))
    &&Array.isArray(selections),'EVIDENCE_RATE_SCOPE');
  const applied=rateRows.filter(x=>x.state==='APPLIED');
  need(applied.length===selections.length&&applied.length===d.sourceEvidence.rates.length
    &&new Set(selections.map(x=>x.feeCode)).size===applied.length
    &&new Set(d.sourceEvidence.rates.map(x=>x.slotId)).size===applied.length,'EVIDENCE_RATE_CLOSURE');
  for(const row of rateRows){
    const step=d.preview.fee.steps.find(x=>x.feeCode===row.feeCode),trace=d.trace.fees.find(x=>x.feeCode===row.feeCode);
    need(step&&trace&&step.rateState===row.state&&trace.rateDisposition===row.state&&step.amount===trace.amount,'EVIDENCE_RATE_STEP');
    if(row.state==='NOT_COUNTED')need(step.percentage===null&&step.ratio===null&&
      !d.sourceEvidence.rates.some(x=>x.slotId==='rate_'+row.feeCode)&&
      !trace.dependencies.some(x=>x.role==='RATE_RATIO'),'EVIDENCE_NOT_COUNTED_RATE');
    else{
      const e=d.sourceEvidence.rates.find(x=>x.slotId==='rate_'+row.feeCode);
      need(e&&e.requested.feeCode===row.feeCode&&step.percentage===e.selected.percentage&&step.ratio===e.selected.ratio
        &&trace.dependencies.some(x=>x.role==='RATE_RATIO'&&x.id===e.slotId&&x.decimal===e.selected.ratio
          &&x.evidenceSha256===e.evidenceSha256),'EVIDENCE_RATE_TRACE');
      eq(row.key,Object.fromEntries(Object.keys(row.key).map(k=>[k,e.requested[k]])),'EVIDENCE_REQUESTED_RATE_KEY');
    }
  }
  for(const e of d.sourceEvidence.rates){
    const cell=p.cells.find(x=>x.sourceId===e.selected.sourceId);
    need(cell&&cell.percentage===e.selected.percentage,'EVIDENCE_SELECTED_CELL');eq(cell.key,e.selected.key,'EVIDENCE_SELECTED_KEY');
    const decision=s.request.selections.find(x=>x.feeCode===e.requested.feeCode);
    need(decision?.sourceId===cell.sourceId&&decision.choice===e.choice&&decision.reviewRef===e.reviewRef
      &&decision.candidateSha256===e.candidateSha256,'EVIDENCE_SELECTED_DECISION');
  }
  if(bundle.evidenceKind==='REFERENCE_ONLY'){
    const m=json(decode(bundle.authorizedScenario,32768));
    need(m.schemaVersion==='WCP-AUTHORIZED-SOURCE-RATE-SCENARIO-1'&&m.sourceRevision===q.sourceRevision
      &&m.expectedQuotaPayloadSha256===q.payloadSha256&&m.expectedRatePayloadSha256===hashes.ratePayload
      &&typeof m.authorizationRef==='string'&&m.authorizationRef.length>0&&typeof m.scopeReviewRef==='string'&&m.scopeReviewRef.length>0,
      'EVIDENCE_AUTHORIZED_SCENARIO_BINDING');
    const {rates,...common}=m.scenario;
    eq(common,Object.fromEntries(Object.keys(common).map(k=>[k,scenario[k]])),'EVIDENCE_AUTHORIZED_INPUT');
    need(rates.length===11&&scenario.rates.length===11,'EVIDENCE_AUTHORIZED_RATE_SCOPE');
    for(const row of rates){
      const expected=scenario.rates.find(x=>x.feeCode===row.feeCode);
      need(expected?.state===row.state&&typeof row.reviewRef==='string'&&row.reviewRef.length>0,'EVIDENCE_AUTHORIZED_RATE_STATE');
      if(row.state==='APPLIED'){
        eq(expected.key,row.key,'EVIDENCE_AUTHORIZED_RATE_KEY');
        const choice=s.request.selections.find(x=>x.feeCode===row.feeCode);
        need(choice?.sourceId===row.sourceId&&choice.choice===row.choice&&choice.reviewRef===row.reviewRef,'EVIDENCE_AUTHORIZED_RATE_CHOICE');
      }else need(row.state==='NOT_COUNTED','EVIDENCE_AUTHORIZED_RATE_STATE');
    }
  }else need(bundle.authorizedScenario===null,'EVIDENCE_FIXTURE_CANNOT_CLAIM_AUTHORIZATION');
  const reportRows=hasReport?checkReportEvidence(bundle.referenceReport,d):null;
  return {status:'REFERENCE_EVIDENCE_VALID_ONLY',evidenceKind:bundle.evidenceKind,artifactCount:ARTIFACTS.length,
    responseCount:3,referenceReportCaptured:hasReport,referenceReportRows:reportRows,referenceOnly:true,industryAcceptance:false,officialReportProduced:false};
}
function dirInfo(dir){
  need(typeof dir==='string'&&isAbsolute(dir)&&resolve(dir)===dir&&realpathSync(dir)===dir,'EVIDENCE_CANONICAL_DIRECTORY');
  const rel=relative(ROOT,dir);need(rel==='..'||rel.startsWith('..'+sep)||isAbsolute(rel),'EVIDENCE_OUTSIDE_REPOSITORY');
  const st=lstatSync(dir);need(st.isDirectory()&&(st.mode&0o777)===0o700&&st.uid===process.getuid(),'EVIDENCE_PRIVATE_DIRECTORY');
  return st;
}
function stableFile(path,limit){
  const st=lstatSync(path);
  need(st.isFile()&&st.size>0&&st.size<=limit&&(st.mode&0o777)===0o400&&st.uid===process.getuid(),'EVIDENCE_PRIVATE_FILE');
  const fd=openSync(path,constants.O_RDONLY|constants.O_NOFOLLOW);
  try{
    const opened=fstatSync(fd);need(opened.dev===st.dev&&opened.ino===st.ino&&opened.size===st.size,'EVIDENCE_FILE_CHANGED');
    const buffer=Buffer.alloc(st.size+1);
    let n=0;
    while(n<buffer.length){
      const count=readSync(fd,buffer,n,buffer.length-n,null);
      if(count===0)break;n+=count;
    }
    const raw=buffer.subarray(0,n);
    const after=fstatSync(fd),now=lstatSync(path);
    need(raw.length===st.size&&after.dev===st.dev&&after.ino===st.ino&&after.size===st.size
      &&after.mtimeMs===st.mtimeMs&&after.ctimeMs===st.ctimeMs&&now.dev===st.dev&&now.ino===st.ino&&now.size===st.size,'EVIDENCE_FILE_CHANGED');
    return raw;
  }finally{closeSync(fd);}
}
export function verifyEvidenceFile(path,expectedDigest,expectedCandidate){
  need(typeof path==='string'&&isAbsolute(path)&&resolve(path)===path&&realpathSync(path)===path&&SHA.test(expectedDigest),'EVIDENCE_CANONICAL_FILE');
  dirInfo(resolve(path,'..'));
  const bytes=stableFile(path,MAX_PACKAGE);need(sha(bytes)===expectedDigest,'EVIDENCE_PACKAGE_DIGEST');
  const bundle=json(bytes);
  need(Buffer.from(JSON.stringify(bundle)+'\n','utf8').equals(bytes),'EVIDENCE_PACKAGE_NON_CANONICAL');
  return validateEvidence(bundle,expectedCandidate);
}
export function publishEvidence(dir,bundle,expectedCandidate){
  validateEvidence(bundle,expectedCandidate);
  const before=dirInfo(dir),bytes=Buffer.from(JSON.stringify(bundle)+'\n','utf8');
  need(bytes.length<=MAX_PACKAGE,'EVIDENCE_PACKAGE_LIMIT');
  const digest=sha(bytes),target=join(dir,digest+'.json'),temp=join(dir,'.capture-'+randomUUID());
  let fd,disposition;
  try{
    fd=openSync(temp,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);
    writeFileSync(fd,bytes);chmodSync(temp,0o400);fsyncSync(fd);closeSync(fd);fd=undefined;
    const now=dirInfo(dir);need(now.dev===before.dev&&now.ino===before.ino,'EVIDENCE_DIRECTORY_CHANGED');
    try{linkSync(temp,target);disposition='STORED';}
    catch(e){if(e.code!=='EEXIST')throw e;disposition='ALREADY_PRESENT';}
    need(stableFile(target,MAX_PACKAGE).equals(bytes),'EVIDENCE_EXISTING_CONFLICT');
  }finally{if(fd!==undefined)closeSync(fd);try{unlinkSync(temp);}catch(e){if(e.code!=='ENOENT')throw e;}}
  const dirFd=openSync(dir,constants.O_RDONLY|constants.O_DIRECTORY);
  try{fsyncSync(dirFd);}finally{closeSync(dirFd);}
  const after=dirInfo(dir);need(after.dev===before.dev&&after.ino===before.ino,'EVIDENCE_DIRECTORY_CHANGED');
  verifyEvidenceFile(target,digest,expectedCandidate);
  return {status:'REFERENCE_EVIDENCE_RETAINED_ONLY',sha256:digest,disposition,artifactCount:ARTIFACTS.length,responseCount:3,
    referenceOnly:true,industryAcceptance:false,officialReportProduced:false};
}
export function checkoutRevision(){
  const id=execFileSync('git',['-C',ROOT,'rev-parse','HEAD'],{encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:10000}).trim();
  need(REV.test(id),'EVIDENCE_CANDIDATE_REQUIRED');return id;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    const [cmd,path,digest,candidate]=process.argv.slice(2);need(cmd==='verify'&&process.argv.length===6,'EVIDENCE_USAGE');
    console.log(JSON.stringify(verifyEvidenceFile(path,digest,candidate)));
  }catch(e){console.error(JSON.stringify({status:'BLOCKED',code:/^[A-Z_]+$/.test(e.message??'')?e.message:'EVIDENCE_VERIFICATION_FAILED'}));process.exitCode=1;}
}
