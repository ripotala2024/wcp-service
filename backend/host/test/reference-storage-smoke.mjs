import assert from 'node:assert/strict';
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
