// Authored fixture, never a real rate source. Deliberate missing and ambiguous cases.
const standardId='CN-19Water-Coastal-FL';
export function key(feeType,feeRateName,distanceBand,regionCode,otherCondition=''){
  return {standardId,rateProjectId:'TEST-P1',feeCode:'TEST-FEE',feeType,feeRateName,distanceBand,regionCode,otherCondition};
}
const cell=(sourceId,key,percentage)=>({sourceId,key,percentage});
export const report={schemaVersion:'WCP-RATE-REFERENCE-1',mode:'RATE_CANDIDATE_REFERENCE_ONLY',
  adoptionAllowed:false,calculationAllowed:false,issueAllowed:false,evidenceKind:'SYNTHETIC_TEST',
  sourceRepository:'synthetic-test',sourceRevision:'rate-fixture-v1',standardId,
  projects:[{id:'TEST-P0',feeCode:'TEST-PARENT',leaf:false},{id:'TEST-P1',feeCode:'TEST-FEE',leaf:true},{id:'TEST-P2',feeCode:'TEST-MANUAL',leaf:true}],
  categories:['TEST-CAT','TEST-OTHER'],
  cells:[
    cell('test-exact',key('TEST-CAT','计','band-A','north'),'2.50'),
    cell('test-generic',key('TEST-CAT','计','','north'),'1.2'),
    cell('test-zero',key('TEST-CAT','不计','',''),'0'),
    cell('test-unique',key('TEST-CAT','计','band-B','south'),'3'),
    cell('test-other',key('TEST-OTHER','计','band-B','south'),'4'),
    cell('test-amb-a',key('TEST-CAT','计','band-C','south'),'5'),
    cell('test-amb-b',key('TEST-CAT','计','band-C','south'),'6')
  ]};
