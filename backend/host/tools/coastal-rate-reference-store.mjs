// Offline, explicit authorized source only. No public write route or automatic CI source retrieval.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCsv,SOURCE_REVISION } from './reference-import.mjs';
import { inspectCoastalFeeSources,readPinnedCoastalInput } from './coastal-fee-source-audit.mjs';

const STANDARD='CN-19Water-Coastal-FL',CONFIG='REF-COASTAL-BUDGET-01';
const MODE='RATE_CANDIDATE_REFERENCE_ONLY',SCHEMA='WCP-RATE-REFERENCE-1';
const required=s=>typeof s==='string'&&s!==''&&s.length<=128&&s.trim()===s&&!/[\x00-\x1f\x7f-\x9f]/.test(s);
const dimension=s=>s===''||required(s);
const percent=s=>typeof s==='string'&&/^(0|[1-9][0-9]{0,15})(\.[0-9]{1,8})?$/.test(s);
const compare=(a,b)=>a<b?-1:a>b?1:0;
export function mapCoastalRateReference(input){
  const audit=inspectCoastalFeeSources(input),d=audit.candidateDiagnostics;
  if(audit.status!=='STRUCTURE_OK'||d.duplicateSourceIds||d.invalidRawKeyShape||d.incompatibleReferencePercentage)throw new Error('RATE_SOURCE_STRUCTURE_BLOCKED');
  const scoped=file=>parseCsv(input[file],['费率标准标识']).filter(r=>r['费率标准标识']===STANDARD);
  const projects=scoped('费率项目.csv').map(r=>({id:r['项目标识'],feeCode:r['费用代号'],leaf:r['是否叶子']==='1'})).sort((a,b)=>compare(a.id,b.id));
  const categories=scoped('工程类别.csv').map(r=>r['类别标识']).sort(compare);
  const cells=scoped('费率单元.csv').map(r=>({sourceId:r['来源ID'],key:{standardId:STANDARD,rateProjectId:r['费率项目标识'],feeCode:r['费用代号'],
    feeType:r['工程类别'],feeRateName:r['费率名称'],distanceBand:r['工程等级或距离'],regionCode:r['所在地'],otherCondition:r['其他条件']},percentage:r['费率']}))
    .sort((a,b)=>compare(a.sourceId,b.sourceId));
  if(projects.length!==15||categories.length!==42||cells.length!==1428)throw new Error('PINNED_RATE_COUNTS_MISMATCH');
  return {projects,categories,cells};
}
export function importPinnedRateReference(directory){
  return {schemaVersion:SCHEMA,mode:MODE,adoptionAllowed:false,calculationAllowed:false,issueAllowed:false,
    evidenceKind:'REFERENCE_ONLY',sourceRepository:'ripotala2024/wcp-docs',sourceRevision:SOURCE_REVISION,standardId:STANDARD,
    ...mapCoastalRateReference(readPinnedCoastalInput(directory))};
}
export function validateRateReference(report,kind){
  const fields=['schemaVersion','mode','adoptionAllowed','calculationAllowed','issueAllowed','evidenceKind','sourceRepository','sourceRevision','standardId','projects','categories','cells'];
  if(!report||Object.keys(report).sort().join('|')!==fields.sort().join('|')||
    report.schemaVersion!==SCHEMA||report.mode!==MODE||report.adoptionAllowed!==false||report.calculationAllowed!==false||
    report.issueAllowed!==false||report.evidenceKind!==kind||report.standardId!==STANDARD)throw new Error('INVALID_RATE_REFERENCE');
  if(kind==='REFERENCE_ONLY'?(report.sourceRepository!=='ripotala2024/wcp-docs'||report.sourceRevision!==SOURCE_REVISION):
      (kind!=='SYNTHETIC_TEST'||report.sourceRepository!=='synthetic-test'||report.sourceRevision!=='rate-fixture-v1'))throw new Error('INVALID_RATE_REFERENCE_SOURCE');
  if(!Array.isArray(report.projects)||report.projects.length<1||report.projects.length>100||
    !Array.isArray(report.categories)||report.categories.length<1||report.categories.length>100||
    !Array.isArray(report.cells)||report.cells.length<1||report.cells.length>3000)throw new Error('RATE_REFERENCE_LIMIT');
  const projects=new Map(),categories=new Set(),ids=new Set();
  for(const row of report.projects){
    if(!row||Object.keys(row).sort().join('|')!=='feeCode|id|leaf'||!required(row.id)||!required(row.feeCode)||
      typeof row.leaf!=='boolean'||projects.has(row.id))throw new Error('INVALID_RATE_PROJECT');
    projects.set(row.id,row);
  }
  for(const v of report.categories){if(!required(v)||categories.has(v))throw new Error('INVALID_RATE_CATEGORY');categories.add(v);}
  for(const row of report.cells){
    const k=row?.key,p=projects.get(k?.rateProjectId);
    if(!row||Object.keys(row).sort().join('|')!=='key|percentage|sourceId'||!k||
      Object.keys(k).sort().join('|')!=='distanceBand|feeCode|feeRateName|feeType|otherCondition|rateProjectId|regionCode|standardId'||
      !required(row.sourceId)||ids.has(row.sourceId)||!percent(row.percentage)||k.standardId!==STANDARD||
      !p||!p.leaf||p.feeCode!==k.feeCode||!categories.has(k.feeType)||!required(k.feeRateName)||
      ![k.distanceBand,k.regionCode,k.otherCondition].every(dimension))throw new Error('INVALID_RATE_REFERENCE_CELL');
    ids.add(row.sourceId);
  }
}
function run(args,input){
  const p=spawnSync('docker',args,{input,encoding:'utf8',timeout:30000,maxBuffer:65536});
  if(p.error||p.status!==0)throw new Error('RATE_REFERENCE_STORAGE_COMMAND_FAILED');
  return p.stdout.trim();
}
const hex=v=>"CONVERT(X'"+Buffer.from(v,'utf8').toString('hex')+"' USING utf8mb4)";
function persist(container,tenant,report,kind){
  if(!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/.test(container)||!/^[1-9][0-9]{0,8}$/.test(tenant))throw new Error('INVALID_STORAGE_SCOPE');
  if(!process.env.MYSQL_PWD)throw new Error('MIGRATION_CREDENTIAL_REQUIRED');
  if(run(['inspect','--format','{{index .Config.Labels "wcp.disposable"}}',container])!=='true')throw new Error('NON_DISPOSABLE_CONTAINER');
  validateRateReference(report,kind);
  const payload=JSON.stringify(report);
  if(Buffer.byteLength(payload)>2*1024*1024)throw new Error('RATE_REFERENCE_LIMIT');
  const digest=createHash('sha256').update(payload).digest('hex');
  const sql="START TRANSACTION;\n"+
    "INSERT INTO wcp_rate_reference_snapshot(tenant_id,configuration_id,evidence_kind,source_repository,source_revision,payload_sha256,payload) "+
    "VALUES((SELECT id FROM sys_tenant WHERE id="+tenant+" AND status=1 AND del_flag=0),'"+CONFIG+"','"+kind+"',"+
    hex(report.sourceRepository)+","+hex(report.sourceRevision)+",'"+digest+"',"+hex(payload)+") "+
    "ON DUPLICATE KEY UPDATE payload_sha256=IF(payload_sha256='"+digest+"' AND SHA2(payload,256)='"+digest+"' AND source_repository="+hex(report.sourceRepository)+
    " AND source_revision="+hex(report.sourceRevision)+",payload_sha256,NULL);\nCOMMIT;\n"+
    "SELECT COUNT(*) FROM wcp_rate_reference_snapshot WHERE tenant_id="+tenant+" AND configuration_id='"+CONFIG+"' AND evidence_kind='"+kind+
    "' AND payload_sha256='"+digest+"' AND SHA2(payload,256)=payload_sha256;";
  if(run(['exec','-i','-e','MYSQL_PWD',container,'mysql','-uroot','--batch','--skip-column-names','--default-character-set=utf8mb4','jeecg-boot'],sql)!=='1')throw new Error('RATE_REFERENCE_STORAGE_NOT_CONFIRMED');
  return {mode:MODE,evidenceKind:kind,payloadSha256:digest,cellCount:report.cells.length};
}
export function storePinnedRateReference(container,tenant,directory){return persist(container,tenant,importPinnedRateReference(directory),'REFERENCE_ONLY');}
export function storeSyntheticRateReference(container,tenant,report){return persist(container,tenant,report,'SYNTHETIC_TEST');}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    if(process.argv.length!==5)throw new Error('AUTHORIZED_DIRECTORY_REQUIRED');
    console.log(JSON.stringify(storePinnedRateReference(process.argv[2],process.argv[3],process.argv[4])));
  }catch(error){
    // No source content, paths, SQL, child output or credentials in errors.
    console.error(JSON.stringify({status:'BLOCKED',code:/^[A-Z_]+$/.test(error.message??'')?error.message:'RATE_REFERENCE_STORAGE_FAILED'}));
    process.exitCode=1;
  }
}
