// Offline authorized source only. Reuse the exact V011 projection and its
// validator, then pass raw cells to a bounded native Java archive bridge.
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {importPinnedRateReference,validateRateReference} from '../host/tools/coastal-rate-reference-store.mjs';

const SHA=/^[0-9a-f]{64}$/;
const REF=/^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,127}$/;
const FLAGS={adoptionAllowed:false,calculationAllowed:false,issueAllowed:false,industryAcceptance:false};
function require(b,code){if(!b)throw new Error(code);}
const sha=v=>createHash('sha256').update(v).digest('hex');
const keyFields=['standardId','rateProjectId','feeCode','feeType','feeRateName','distanceBand','regionCode','otherCondition'];

export function payloadIdentity(report){
  require(report?.evidenceKind==='REFERENCE_ONLY'||report?.evidenceKind==='SYNTHETIC_TEST','RATE_CATALOG_EVIDENCE_KIND');
  validateRateReference(report,report.evidenceKind);
  const payload=JSON.stringify(report);
  require(Buffer.byteLength(payload,'utf8')<=2*1024*1024,'RATE_REFERENCE_LIMIT');
  return {payloadSha256:sha(payload),cellCount:report.cells.length};
}
export function prepareCatalog(report,componentVersion,expectedPayloadSha256){
  const identity=payloadIdentity(report);
  require(typeof componentVersion==='string'&&REF.test(componentVersion),'RATE_CATALOG_COMPONENT_VERSION_REQUIRED');
  require(typeof expectedPayloadSha256==='string'&&SHA.test(expectedPayloadSha256)
    &&expectedPayloadSha256===identity.payloadSha256,'RATE_CATALOG_SOURCE_PAYLOAD_MISMATCH');
  // Ordinary CI's authored fixture has a textual revision label, not a Git
  // revision. Its explicitly synthetic derived identity is never available
  // as a source override through the production-facing offline CLI.
  const revision=report.evidenceKind==='SYNTHETIC_TEST'
    ?sha('SYNTHETIC-REFERENCE-REVISION:'+report.sourceRevision).slice(0,40):report.sourceRevision;
  const catalogIdentity={repository:report.sourceRepository,revision,standardId:report.standardId,
    componentVersion,sourcePayloadSha256:identity.payloadSha256};
  const payload=[['WCP-RATE-CATALOG-INPUT-1',catalogIdentity.repository,catalogIdentity.revision,
      catalogIdentity.standardId,componentVersion,identity.payloadSha256,String(identity.cellCount)],
    ...report.cells.map(c=>['CELL',c.sourceId,...keyFields.map(k=>c.key[k]),c.percentage])]
    .map(fields=>fields.join('\t')).join('\n')+'\n';
  require(Buffer.byteLength(payload,'utf8')<=4*1024*1024,'RATE_CATALOG_BRIDGE_BUDGET');
  return {catalogIdentity,cellCount:identity.cellCount,payload};
}
export function nativeCatalogFreeze(plan,storeDirectory,classpath){
  require(typeof storeDirectory==='string'&&resolve(storeDirectory)===storeDirectory
    &&typeof classpath==='string'&&classpath.length>0,'RATE_PRIVATE_STORE_ABSOLUTE_REQUIRED');
  const p=spawnSync('java',['-cp',classpath,'wcp.expression.FeeRateCatalogCli',storeDirectory],
    {input:plan.payload,encoding:'utf8',timeout:30000,maxBuffer:64*1024,windowsHide:true});
  const m=/^WCP-RATE-CATALOG-FROZEN ([0-9]+) ([0-9a-f]{64}) ([0-9a-f]{64}) (STORED|ALREADY_PRESENT)\s*$/.exec(p.stdout??'');
  require(!p.error&&p.status===0&&m&&Number(m[1])===plan.cellCount
    &&m[2]===plan.catalogIdentity.sourcePayloadSha256,'RATE_NATIVE_FREEZE_BLOCKED');
  return {catalogSha256:m[3],archiveDisposition:m[4]};
}
function run(args){
  const [cmd,dir,version,expected,store,cp]=args;
  require((cmd==='preview'&&args.length===2)||(cmd==='freeze'&&args.length===6),'RATE_CATALOG_USAGE');
  require(typeof dir==='string'&&resolve(dir)===dir,'AUTHORIZED_SOURCE_ABSOLUTE_REQUIRED');
  const report=importPinnedRateReference(dir);
  const identity=payloadIdentity(report);
  if(cmd==='preview')return {status:'PINNED_RATE_PROJECTION_ONLY',sourceRepository:report.sourceRepository,
    sourceRevision:report.sourceRevision,standardId:report.standardId,...identity,...FLAGS};
  const plan=prepareCatalog(report,version,expected);
  return {status:'MECHANICAL_RATE_CATALOG_FROZEN_ONLY',catalogIdentity:plan.catalogIdentity,
    cellCount:plan.cellCount,...nativeCatalogFreeze(plan,store,cp),...FLAGS};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{console.log(JSON.stringify(run(process.argv.slice(2)),null,2));}
  catch(e){
    console.error(JSON.stringify({status:'BLOCKED',code:/^[A-Z_]+$/.test(e.message??'')?e.message:'RATE_CATALOG_FREEZE_FAILED',...FLAGS}));
    process.exitCode=1;
  }
}
