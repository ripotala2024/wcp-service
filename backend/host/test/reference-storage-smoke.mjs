import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { storeSyntheticTest } from '../tools/reference-store.mjs';
// Authored synthetic sample. No actual standard package or industry values.
const source=(file,sourceId)=>({file,sourceId});
const line=(n,typeCode)=>({resourceLibrary:'TEST-LIB',resourceCode:'TEST-'+n,name:'Synthetic reference '+n,unit:'unit',
  typeCode,typeName:'Synthetic type '+typeCode,resourceSource:source('fixture',n),consumptionSource:source('fixture','C'+n),typeSource:source('fixture','T'+typeCode)});
const report={status:'REFERENCE_ONLY',adoptionAllowed:false,calculationAllowed:false,
  sourceRepository:'synthetic-test',sourceRevision:'fixture-v1',
  quota:{library:'TEST-LIB',code:'TEST-REF-001',chapter:'fixture',name:'Synthetic reference quota',unit:'100m²',reportedBasePrice:'5.00',sourceRef:source('fixture','Q1')},
  resources:[{...line('A','0'),consumptionPerBasis:'1',basePrice:'2'},{...line('B','2'),consumptionPerBasis:'1',basePrice:'3'}],
  excludedRows:[{...line('C','3'),reason:'BASE_PRICE_PSEUDO_ROW',reportedSubtotal:'5.00'}]};
const container='wcp-mvp-mysql';
const stored=storeSyntheticTest(container,'91001',report);
assert.equal(stored.evidenceKind,'SYNTHETIC_TEST');
assert.deepEqual(storeSyntheticTest(container,'91001',report),stored);
assert.throws(()=>storeSyntheticTest(container,'91001',{...report,quota:{...report.quota,name:'changed'}}),/REFERENCE_STORAGE_COMMAND_FAILED/);
assert.throws(()=>storeSyntheticTest(container,'999999999',report),/REFERENCE_STORAGE_COMMAND_FAILED/);
console.log('WCP-REFERENCE-STORAGE IMMUTABLE_REPLAY_AND_CONFLICT PASS');
// Direct DB negative probes: bypass the operator mapper only in the disposable
// test to ensure the CHECK rejects absent, enabled or misclassified payloads.
for(const expression of [
  "JSON_REMOVE(payload,'$.adoptionAllowed')",
  "JSON_SET(payload,'$.calculationAllowed',CAST('true' AS JSON))",
  "JSON_SET(payload,'$.resources[0].typeCode','3')",
  "JSON_REMOVE(payload,'$.excludedRows')"
]){
  const result=spawnSync('docker',['exec','-i','-e','MYSQL_PWD',container,'mysql','-uroot','--batch','--skip-column-names','jeecg-boot'],{
    input:`INSERT INTO wcp_reference_snapshot(tenant_id,configuration_id,quota_code,evidence_kind,payload_sha256,payload)
      SELECT 91002,configuration_id,quota_code,evidence_kind,payload_sha256,${expression}
      FROM wcp_reference_snapshot WHERE tenant_id=91001 AND quota_code='TEST-REF-001';`,
    encoding:'utf8',timeout:10000
  });
  assert.equal(result.status,1);
  assert.match(result.stderr,/ERROR 3819[^\n]*ck_wcp_reference_payload/);
}
console.log('WCP-REFERENCE-STORAGE DB_CHECK_NEGATIVES PASS');

