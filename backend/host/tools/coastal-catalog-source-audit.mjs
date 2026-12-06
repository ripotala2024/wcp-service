// Offline, fixed-source structural audit. No adoption, DB import or pricing.
import {constants,lstatSync,fstatSync,openSync,closeSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseCsv,SOURCE_REVISION} from './reference-import.mjs';

export const COASTAL_CATALOG_SOURCE=Object.freeze({
  "定额库.csv": {
    "bytes": 1043,
    "sha": "55d32f0b29eadedeccb6dd8d3ea26025f7706e6f"
  },
  "定额章节.csv": {
    "bytes": 210837,
    "sha": "e98c6d9bc07a619201791ed4b31e2c1f4f80b6c7"
  },
  "定额目录.csv": {
    "bytes": 2052853,
    "sha": "01652a0e03d7ed6f37f4b27b7dcc20a7fe8febee"
  },
  "工料机库.csv": {
    "bytes": 327,
    "sha": "9e947e605e8210b1890bdcb05d46d8b21dd5e5d2"
  },
  "工料机.csv": {
    "bytes": 1425380,
    "sha": "98733c4ff0feb249d6692dc25a6ab01424275d8e"
  },
  "工料机类型.csv": {
    "bytes": 1636,
    "sha": "057bfea0859eee4aeb388cd416cc8e6779ea9a46"
  },
  "标准消耗.csv": {
    "bytes": 8294537,
    "sha": "37ba1796c460115a8cc8b588636381791d1788df"
  }
});

export function inspectCoastalCatalog(input) {
  const library='CN-19Water-Coastal-SGJZ-DE',resourceLibrary='CN-19Water-Coastal-GLJK';
  const schema={
    '定额库.csv':['库标识','库名称','工料机库标识','发布状态'],
    '定额章节.csv':['库标识','章节编号','上级章节编号','章节名称','来源ID','发布状态'],
    '定额目录.csv':['库标识','定额编号','章节编号','定额名称','定额单位','定额基价','来源ID','发布状态'],
    '工料机库.csv':['工料机库标识','库名称','发布状态'],
    '工料机.csv':['工料机库标识','工料机编号','名称','单位','类型','基价','来源ID','发布状态'],
    '工料机类型.csv':['工料机库标识','类型编号','上级类型编号','类型名称','来源ID','发布状态'],
    '标准消耗.csv':['库标识','定额编号','工料机库标识','工料机编号','消耗量','仅计量','来源ID','发布状态']
  };
  const all=Object.fromEntries(Object.entries(schema).map(([file,columns])=>[file,parseCsv(input[file],columns)]));
  const selected=Object.fromEntries(Object.entries(all).map(([file,rows])=>[file,rows.filter(row=>
    ['工料机库.csv','工料机.csv','工料机类型.csv'].includes(file)?row['工料机库标识']===resourceLibrary:row['库标识']===library)]));
  const lib=selected['定额库.csv'],rlib=selected['工料机库.csv'],chapters=selected['定额章节.csv'],
    quotas=selected['定额目录.csv'],resources=selected['工料机.csv'],types=selected['工料机类型.csv'],consumptions=selected['标准消耗.csv'];
  const blank=v=>typeof v!=='string'||v.trim()==='';
  const active=r=>r['发布状态']==='可发布';
  const duplicate=(rows,field)=>rows.length-new Set(rows.map(row=>row[field])).size;
  const keys=(rows,field)=>new Map(rows.map(row=>[row[field],row]));
  const chapterById=keys(chapters,'章节编号'),quotaById=keys(quotas,'定额编号'),
    resourceById=keys(resources,'工料机编号'),typeById=keys(types,'类型编号');
  // Root markers of the chapter source are only empty or 0. For resource
  // type hierarchy, retain raw parent-shape diagnostics, not a new semantics.
  const chapterRoots=r=>r['上级章节编号']===''||r['上级章节编号']==='0';
  let chapterMissingAncestors=0,chapterCycleRows=0;
  for(const row of chapters){
    const seen=new Set([row['章节编号']]);let cursor=row;
    while(!chapterRoots(cursor)){
      const id=cursor['上级章节编号'];
      if(seen.has(id)){chapterCycleRows++;break;}
      const parent=chapterById.get(id);
      if(!parent){chapterMissingAncestors++;break;}
      seen.add(id);cursor=parent;
    }
  }
  const checks={
    libraryIdentityCount:lib.length,resourceLibraryIdentityCount:rlib.length,
    libraryResourceLinkMatches:lib.length===1&&lib[0]['工料机库标识']===resourceLibrary?1:0,
    duplicateChapterKeys:duplicate(chapters,'章节编号'),
    duplicateQuotaKeys:duplicate(quotas,'定额编号'),
    duplicateResourceKeys:duplicate(resources,'工料机编号'),
    duplicateResourceTypeKeys:duplicate(types,'类型编号'),
    duplicateConsumptionSourceIds:duplicate(consumptions,'来源ID'),
    missingChapterKeysOrNames:chapters.filter(r=>['章节编号','章节名称','来源ID'].some(k=>blank(r[k]))).length,
    missingQuotaIdentity:quotas.filter(r=>['定额编号','章节编号','定额名称','来源ID'].some(k=>blank(r[k]))).length,
    missingResourceIdentity:resources.filter(r=>['工料机编号','名称','类型','来源ID'].some(k=>blank(r[k]))).length,
    missingResourceTypeIdentity:types.filter(r=>['类型编号','类型名称','来源ID'].some(k=>blank(r[k]))).length,
    missingConsumptionIdentity:consumptions.filter(r=>['定额编号','工料机库标识','工料机编号','来源ID'].some(k=>blank(r[k]))).length,
    chapterMissingAncestors,chapterCycleRows,
    orphanQuotaChapters:quotas.filter(r=>!chapterById.has(r['章节编号'])).length,
    orphanResourceTypes:resources.filter(r=>!typeById.has(r['类型'])).length,
    orphanConsumptionQuotas:consumptions.filter(r=>!quotaById.has(r['定额编号'])).length,
    wrongConsumptionResourceLibrary:consumptions.filter(r=>r['工料机库标识']!==resourceLibrary).length,
    orphanConsumptionResources:consumptions.filter(r=>!resourceById.has(r['工料机编号'])).length,
    publishableQuotaWithUnavailableChapter:quotas.filter(r=>active(r)&&chapterById.has(r['章节编号'])&&!active(chapterById.get(r['章节编号']))).length,
    publishableResourceWithUnavailableType:resources.filter(r=>active(r)&&typeById.has(r['类型'])&&!active(typeById.get(r['类型']))).length,
    publishableConsumptionWithUnavailableParent:consumptions.filter(r=>active(r)&&((quotaById.has(r['定额编号'])&&!active(quotaById.get(r['定额编号'])))||(resourceById.has(r['工料机编号'])&&!active(resourceById.get(r['工料机编号']))))).length
  };
  const numeric=v=>blank(v)?'missing':! /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(v)||v.length>128?'invalid': /^-?0(?:\.0+)?$/.test(v)?'zero':v.startsWith('-')?'negative':'positive';
  const numericCounts=(rows,value)=>{const counts={missing:0,invalid:0,zero:0,negative:0,positive:0};for(const row of rows)counts[numeric(value(row))]++;return counts;};
  const ordinaryCodes=new Set(['0','1','2']);
  const ordinary=consumptions.filter(r=>active(r)&&r['仅计量']==='0'&&ordinaryCodes.has(resourceById.get(r['工料机编号'])?.['类型']));
  const pseudo=consumptions.filter(r=>active(r)&&resourceById.get(r['工料机编号'])?.['类型']==='3');
  const measuredOnly=consumptions.filter(r=>active(r)&&r['仅计量']==='1');
  const referencedOrdinary=new Set(ordinary.map(r=>r['工料机编号']));
  const activeOrdinaryResources=resources.filter(r=>active(r)&&referencedOrdinary.has(r['工料机编号']));
  const quotaAny=new Set(consumptions.filter(active).map(r=>r['定额编号'])),quotaOrdinary=new Set(ordinary.map(r=>r['定额编号']));
  const diagnostics={
    quotaUnitMissing:quotas.filter(r=>active(r)&&blank(r['定额单位'])).length,
    quotaReportedBase:numericCounts(quotas.filter(active),r=>r['定额基价']),
    ordinaryConsumption:numericCounts(ordinary,r=>r['消耗量']),
    referencedOrdinaryBasePrice:numericCounts(activeOrdinaryResources,r=>r['基价']),
    referencedOrdinaryResourceUnitMissing:activeOrdinaryResources.filter(r=>blank(r['单位'])).length,
    publishableQuotaWithoutConsumption:quotas.filter(r=>active(r)&&!quotaAny.has(r['定额编号'])).length,
    publishableQuotaWithoutOrdinaryPriceBearingRows:quotas.filter(r=>active(r)&&!quotaOrdinary.has(r['定额编号'])).length,
    basePseudoRows:pseudo.length,measurementOnlyRows:measuredOnly.length,
    otherOrUnresolvedResourceTypeRows:consumptions.filter(r=>active(r)&&!ordinaryCodes.has(resourceById.get(r['工料机编号'])?.['类型'])&&resourceById.get(r['工料机编号'])?.['类型']!=='3').length,
    unknownMeasurementFlagRows:consumptions.filter(r=>active(r)&&!['0','1'].includes(r['仅计量'])).length,
    resourceTypeParentNotInCatalog:types.filter(r=>r['上级类型编号']!==''&&r['上级类型编号']!=='0'&&!typeById.has(r['上级类型编号'])).length,
    nonPublishableCounts:Object.fromEntries(Object.entries(selected).map(([file,rows])=>[file,rows.filter(r=>!active(r)).length]))
  };
  const structuralOk=lib.length===1&&rlib.length===1&&active(lib[0])&&active(rlib[0])&&checks.libraryResourceLinkMatches===1&&
    [chapters,quotas,resources,types,consumptions].every(rows=>rows.length>0)&&
    Object.entries(checks).filter(([key])=>!['libraryIdentityCount','resourceLibraryIdentityCount','libraryResourceLinkMatches'].includes(key)).every(([,count])=>count===0);
  // These are diagnostic review signals, not an applicability or release rule.
  const ordinaryRequiredValueIssues=diagnostics.ordinaryConsumption.missing+diagnostics.ordinaryConsumption.invalid+
    diagnostics.referencedOrdinaryBasePrice.missing+diagnostics.referencedOrdinaryBasePrice.invalid+diagnostics.referencedOrdinaryResourceUnitMissing;
  return {mode:'COASTAL_CATALOG_STRUCTURE_ONLY',status:structuralOk?'STRUCTURE_OK':'STRUCTURE_BLOCKED',
    library,resourceLibrary,counts:{allFiles:Object.fromEntries(Object.entries(all).map(([file,rows])=>[file,rows.length])),
      selectedFiles:Object.fromEntries(Object.entries(selected).map(([file,rows])=>[file,rows.length])),
      chapterRoots:chapters.filter(chapterRoots).length,ordinaryPriceBearingRows:ordinary.length,referencedOrdinaryResources:activeOrdinaryResources.length},
    checks,diagnostics,ordinaryRequiredValueIssues,adoptionAllowed:false,calculationAllowed:false,issueAllowed:false,
    reviewRequired:true,limitations:['RAW_TYPES_ARE_NOT_APPROVED_PRICING_ROLES','NO_MARKET_PRICE_OR_FEE_SELECTION','NO_BASIS_OR_ROUNDING_INFERENCE','NO_IMPORT_OR_DATABASE_WRITE','G05_INDEPENDENT_GOLDEN_REQUIRED']};
}

/** Explicit fixed-file guard. Tests use tiny authored fixtures; the actual
 * catalog entry point below always supplies the committed source pins. */
export function readCatalogSourceFile(path,expected){
  const before=lstatSync(path);
  if(!before.isFile()||before.size!==expected.bytes)throw new Error('SOURCE_SIZE_OR_TYPE_MISMATCH');
  const fd=openSync(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  try{
    const identity=s=>[s.dev,s.ino,s.size,s.mtimeMs,s.ctimeMs].join(':');
    const opened=fstatSync(fd);
    if(!opened.isFile()||identity(opened)!==identity(before))throw new Error('SOURCE_CHANGED_DURING_READ');
    const bytes=readFileSync(fd);
    if(bytes.length!==expected.bytes||identity(fstatSync(fd))!==identity(before)||identity(lstatSync(path))!==identity(before))
      throw new Error('SOURCE_CHANGED_DURING_READ');
    const digest=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
    if(digest!==expected.sha)throw new Error('SOURCE_BLOB_MISMATCH');
    return new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  }finally{closeSync(fd);}
}
export function readPinnedCoastalCatalog(directory){
  const input=Object.fromEntries(Object.entries(COASTAL_CATALOG_SOURCE).map(([file,expected])=>[file,readCatalogSourceFile(join(directory,file),expected)]));
  return {...inspectCoastalCatalog(input),sourceRevision:SOURCE_REVISION,sourceBlobs:COASTAL_CATALOG_SOURCE};
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    if(process.argv.length!==3)throw new Error('AUTHORIZED_DIRECTORY_REQUIRED');
    const result=readPinnedCoastalCatalog(process.argv[2]);
    console.log(JSON.stringify(result,null,2));
    if(result.status!=='STRUCTURE_OK'||result.ordinaryRequiredValueIssues!==0)process.exitCode=1;
  }catch(error){
    console.error(JSON.stringify({mode:'COASTAL_CATALOG_STRUCTURE_ONLY',status:'STRUCTURE_BLOCKED',adoptionAllowed:false,calculationAllowed:false,issueAllowed:false,code:/^[A-Z_]+$/.test(error.message??'')?error.message:'SOURCE_AUDIT_FAILED'}));process.exitCode=1;
  }
}
