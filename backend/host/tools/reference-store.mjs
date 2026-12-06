// Offline operator only. No HTTP write route. Real import requires pinned original bytes.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { importPinned, SOURCE_REVISION } from './reference-import.mjs';

function run(args, input) {
  const p=spawnSync('docker',args,{input,encoding:'utf8',timeout:30000,maxBuffer:65536});
  if(p.error||p.status!==0) throw new Error('REFERENCE_STORAGE_COMMAND_FAILED');
  return p.stdout.trim();
}
const hex=value=>"CONVERT(X'"+Buffer.from(value,'utf8').toString('hex')+"' USING utf8mb4)";
function prepareSnapshot(report,kind) {
  const code=kind==='REFERENCE_ONLY'?'10248':'TEST-REF-001';
  if(report.status!=='REFERENCE_ONLY'||report.adoptionAllowed!==false||report.calculationAllowed!==false||
      report.quota?.code!==code||report.quota.unit!=='100m²'||report.resources?.length!==2||
      report.resources[0]?.typeCode!=='0'||report.resources[1]?.typeCode!=='2'||
      report.excludedRows?.length!==1||report.excludedRows[0]?.typeCode!=='3'||report.excludedRows[0].reason!=='BASE_PRICE_PSEUDO_ROW')
    throw new Error('INVALID_REFERENCE_SNAPSHOT');
  if(kind==='REFERENCE_ONLY'&&(report.sourceRepository!=='ripotala2024/wcp-docs'||report.sourceRevision!==SOURCE_REVISION))
    throw new Error('INVALID_REFERENCE_SOURCE');
  const payload=JSON.stringify(report);
  if(Buffer.byteLength(payload)>32768) throw new Error('REFERENCE_SNAPSHOT_LIMIT');
  const digest=createHash('sha256').update(payload).digest('hex');
  return { code, payload, digest };
}

export function preflightPinned(directory) {
  const { code, digest } = prepareSnapshot(importPinned(directory),'REFERENCE_ONLY');
  return {status:'REFERENCE_ONLY',quotaCode:code,payloadSha256:digest,
    adoptionAllowed:false,calculationAllowed:false};
}

function persist(container,tenant,report,kind) {
  if(!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/.test(container)||!/^[1-9][0-9]{0,8}$/.test(tenant)) throw new Error('INVALID_STORAGE_SCOPE');
  if(!process.env.MYSQL_PWD) throw new Error('MIGRATION_CREDENTIAL_REQUIRED');
  if(run(['inspect','--format','{{index .Config.Labels "wcp.disposable"}}',container])!=='true') throw new Error('NON_DISPOSABLE_CONTAINER');
  const { code, payload, digest } = prepareSnapshot(report,kind);
  // A duplicate with identical payload digest is a no-op. A different payload
  // deliberately violates NOT NULL; mysql batch aborts and rolls back on error.
  // All nonconstant data is either strictly numeric/allowlisted or UTF-8 hex.
  const sql=`START TRANSACTION;
INSERT INTO wcp_reference_snapshot(tenant_id,configuration_id,quota_code,evidence_kind,payload_sha256,payload)
VALUES((SELECT id FROM sys_tenant WHERE id=${tenant} AND status=1 AND del_flag=0),
'REF-COASTAL-BUDGET-01','${code}','${kind}','${digest}',${hex(payload)})
ON DUPLICATE KEY UPDATE payload_sha256=IF(payload_sha256='${digest}' AND evidence_kind='${kind}',payload_sha256,NULL);
COMMIT;
SELECT COUNT(*) FROM wcp_reference_snapshot WHERE tenant_id=${tenant} AND configuration_id='REF-COASTAL-BUDGET-01' AND quota_code='${code}' AND payload_sha256='${digest}';`;
  if(run(['exec','-i','-e','MYSQL_PWD',container,'mysql','-uroot','--batch','--skip-column-names','--default-character-set=utf8mb4','jeecg-boot'],sql)!=='1')
    throw new Error('REFERENCE_STORAGE_NOT_CONFIRMED');
  return {status:'STORED_REFERENCE_ONLY',evidenceKind:kind,quotaCode:code,payloadSha256:digest};
}
export function storePinned(container,tenant,directory) {
  return persist(container,tenant,importPinned(directory),'REFERENCE_ONLY');
}
// Used solely by the disposable runtime test; never accepts a source file or
// claims real source provenance. Test evidence stays explicitly distinct.
export function storeSyntheticTest(container,tenant,report) {
  if(report.sourceRepository!=='synthetic-test'||report.sourceRevision!=='fixture-v1')throw new Error('INVALID_TEST_SOURCE');
  return persist(container,tenant,report,'SYNTHETIC_TEST');
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    if(process.argv.length===4&&process.argv[2]==='--preflight') {
      console.log(JSON.stringify(preflightPinned(process.argv[3])));
    } else {
      if(process.argv.length!==5)throw new Error('USAGE: reference-store.mjs --preflight <authorized-source-directory> | <disposable-container> <authorized-tenant-id> <authorized-source-directory>');
      console.log(JSON.stringify(storePinned(process.argv[2],process.argv[3],process.argv[4])));
    }
  }catch(e){
    // Never emit source payload, credential, raw SQL, or child process stderr.
    console.error(JSON.stringify({status:'BLOCKED',code:e.code||(/^[A-Z_]+$/.test(e.message)?e.message:'REFERENCE_STORAGE_FAILED'),sourceRef:e.sourceRef,field:e.field}));
    process.exitCode=1;
  }
}
