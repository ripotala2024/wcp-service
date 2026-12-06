// Authored synthetic sample. No actual standard package or industry values.
const source=(file,sourceId)=>({file,sourceId});
const line=(n,typeCode)=>({resourceLibrary:'TEST-LIB',resourceCode:'TEST-'+n,name:'Synthetic reference '+n,unit:'unit',
  typeCode,typeName:'Synthetic type '+typeCode,resourceSource:source('fixture',n),consumptionSource:source('fixture','C'+n),typeSource:source('fixture','T'+typeCode)});
export const report={status:'REFERENCE_ONLY',adoptionAllowed:false,calculationAllowed:false,
  sourceRepository:'synthetic-test',sourceRevision:'fixture-v1',
  quota:{library:'TEST-LIB',code:'TEST-REF-001',chapter:'fixture',name:'Synthetic reference quota',unit:'100m²',reportedBasePrice:'5.00',sourceRef:source('fixture','Q1')},
  resources:[{...line('A','0'),consumptionPerBasis:'1',basePrice:'2'},{...line('B','2'),consumptionPerBasis:'1',basePrice:'3'}],
  excludedRows:[{...line('C','3'),reason:'BASE_PRICE_PSEUDO_ROW',reportedSubtotal:'5.00'}]};
