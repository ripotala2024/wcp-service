// Bounded offline reference inspection. Never a DB seed or an adoption API.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SOURCE_REVISION = "d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc";
export const SOURCE_BLOBS = Object.freeze({
  "定额库.csv": "55d32f0b29eadedeccb6dd8d3ea26025f7706e6f",
  "定额目录.csv": "01652a0e03d7ed6f37f4b27b7dcc20a7fe8febee",
  "工料机.csv": "98733c4ff0feb249d6692dc25a6ab01424275d8e",
  "工料机类型.csv": "057bfea0859eee4aeb388cd416cc8e6779ea9a46",
  "标准消耗.csv": "37ba1796c460115a8cc8b588636381791d1788df"
});

function parseCsv(input, required) {
  if(typeof input!=='string') throw new Error('MISSING_SOURCE_FILE');
  const s=input.replace(/^\uFEFF/,'');
  const rows=[]; let row=[],field='',state=0;
  function finishField(){row.push(field);field='';state=0;}
  function finishRow(){finishField();if(row.length!==1||row[0]!=='')rows.push(row);row=[];}
  for(let i=0;i<s.length;i++){
    const c=s[i];
    if(state===1){if(c==='"'){if(s[i+1]==='"'){field+='"';i++;}else state=2;}else field+=c;continue;}
    if(c===','){finishField();continue;}
    if(c==='\r'||c==='\n'){if(c==='\r'&&s[i+1]==='\n')i++;finishRow();continue;}
    if(state===2)throw new Error('INVALID_CSV_QUOTING');
    if(c==='"'){if(field!=='')throw new Error('INVALID_CSV_QUOTING');state=1;}
    else field+=c;
  }
  if(state===1)throw new Error('UNCLOSED_CSV_QUOTE');
  if(row.length||field!==''||state===2)finishRow();
  const header=rows.shift();
  if(!header||new Set(header).size!==header.length||required.some(k=>!header.includes(k)))throw new Error('INVALID_SOURCE_HEADER');
  return rows.map(values=>{
    if(values.length!==header.length)throw new Error('INVALID_SOURCE_ROW_WIDTH');
    return Object.fromEntries(header.map((k,i)=>[k,values[i]]));
  });
}

function mapReference(input) {
  const library='CN-19Water-Coastal-SGJZ-DE', resourceLibrary='CN-19Water-Coastal-GLJK', quotaCode='10248';
  const src=(file,id)=>({file,sourceId:id});
  function fail(code,ref,field){throw Object.assign(new Error(code),{code,sourceRef:ref,field});}
  function unique(rows,predicate,ref){const found=rows.filter(predicate);if(found.length!==1)fail(found.length?'DUPLICATE_SOURCE_KEY':'MISSING_SOURCE_KEY',ref);return found[0];}
  function publish(row,ref){if(row['发布状态']!=='可发布')fail('SOURCE_ROW_NOT_PUBLISHABLE',ref,'发布状态');}
  function decimal(value,ref,field){if(value===''||value===undefined)fail('MISSING_DECIMAL',ref,field);if(!/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value)||value.length>64)fail('INVALID_DECIMAL',ref,field);return value;}
  function present(value,ref,field){if(!value||!value.trim())fail('MISSING_SOURCE_VALUE',ref,field);return value;}
  const lib=parseCsv(input['定额库.csv'],['库标识','工料机库标识','发布状态']);
  const quotas=parseCsv(input['定额目录.csv'],['库标识','定额编号','章节编号','定额名称','定额单位','定额基价','来源ID','发布状态']);
  const res=parseCsv(input['工料机.csv'],['工料机库标识','工料机编号','名称','单位','类型','基价','来源ID','发布状态']);
  const types=parseCsv(input['工料机类型.csv'],['工料机库标识','类型编号','类型名称','来源ID','发布状态']);
  const consumption=parseCsv(input['标准消耗.csv'],['库标识','定额编号','工料机库标识','工料机编号','消耗量','仅计量','来源ID','发布状态']);
  const l=unique(lib,r=>r['库标识']===library,src('定额库.csv',library));publish(l,src('定额库.csv',library));
  if(l['工料机库标识']!==resourceLibrary)fail('RESOURCE_LIBRARY_MISMATCH',src('定额库.csv',library));
  const q=unique(quotas,r=>r['库标识']===library&&r['定额编号']===quotaCode,src('定额目录.csv',quotaCode));
  const qref=src('定额目录.csv',q['来源ID']);publish(q,qref);
  if(q['来源ID']!=='59922')fail('QUOTA_SOURCE_ID_MISMATCH',qref);
  const base=decimal(q['定额基价'],qref,'定额基价');
  const selected=consumption.filter(r=>r['库标识']===library&&r['定额编号']===quotaCode);
  const expected=new Map([['317669','192000010001'],['317670','192020109020'],['317671','192000019999']]);
  if(selected.some(r=>!expected.has(r['来源ID'])))fail('UNEXPECTED_CONSUMPTION_ROW',qref);
  const resources=[],excludedRows=[];
  for(const [id,code] of expected){
    const ref=src('标准消耗.csv',id);
    const c=unique(selected,r=>r['来源ID']===id,ref);publish(c,ref);
    if(c['工料机库标识']!==resourceLibrary||c['工料机编号']!==code)fail('CONSUMPTION_RESOURCE_MISMATCH',ref);
    if(c['仅计量']!=='0')fail('UNSUPPORTED_MEASUREMENT_ONLY',ref,'仅计量');
    const resource=unique(res,r=>r['工料机库标识']===resourceLibrary&&r['工料机编号']===code,src('工料机.csv',code));
    const rr=src('工料机.csv',resource['来源ID']);publish(resource,rr);
    const expectedResourceId={'317669':'28781','317670':'31493','317671':'32094'}[id];
    if(resource['来源ID']!==expectedResourceId)fail('RESOURCE_SOURCE_ID_MISMATCH',rr);
    const type=unique(types,r=>r['工料机库标识']===resourceLibrary&&r['类型编号']===resource['类型'],src('工料机类型.csv',resource['类型']));
    const tr=src('工料机类型.csv',type['来源ID']);publish(type,tr);
    const expectedType={'317669':'0','317670':'2','317671':'3'}[id];
    if(type['类型编号']!==expectedType)fail('RESOURCE_TYPE_MISMATCH',tr);
    const amount=decimal(c['消耗量'],ref,'消耗量');
    const mapped={resourceLibrary,resourceCode:code,name:present(resource['名称'],rr,'名称'),unit:present(resource['单位'],rr,'单位'),typeCode:type['类型编号'],typeName:present(type['类型名称'],tr,'类型名称'),resourceSource:rr,consumptionSource:ref,typeSource:tr};
    if(type['类型编号']==='3'){
      if(amount!==base)fail('BASE_SUBTOTAL_MISMATCH',ref,'消耗量');
      excludedRows.push({...mapped,reason:'BASE_PRICE_PSEUDO_ROW',reportedSubtotal:amount});
    }else resources.push({...mapped,consumptionPerBasis:amount,basePrice:decimal(resource['基价'],rr,'基价')});
  }
  return {status:'REFERENCE_ONLY',adoptionAllowed:false,calculationAllowed:false,quota:{library,code:quotaCode,chapter:present(q['章节编号'],qref,'章节编号'),name:present(q['定额名称'],qref,'定额名称'),unit:present(q['定额单位'],qref,'定额单位'),reportedBasePrice:base,sourceRef:qref},resources,excludedRows};
}

export { parseCsv, mapReference };

export function importPinned(directory) {
  const input = {};
  for (const [file, expected] of Object.entries(SOURCE_BLOBS)) {
    const bytes = readFileSync(join(directory,file));
    const sha = createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
    if (sha !== expected) throw Object.assign(new Error('SOURCE_BLOB_MISMATCH'),{code:'SOURCE_BLOB_MISMATCH',sourceRef:{file}});
    input[file]=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  }
  return {...mapReference(input),sourceRepository:'ripotala2024/wcp-docs',sourceRevision:SOURCE_REVISION,sourceBlobs:SOURCE_BLOBS};
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (process.argv.length !== 3) throw new Error('USAGE: node reference-import.mjs <authorized-standard-directory>');
    const report=importPinned(process.argv[2]);
    console.log(JSON.stringify(report,null,2));
  } catch (error) {
    // Do not emit source rows, full paths, or partially mapped data on failure.
    console.error(JSON.stringify({status:'BLOCKED',calculationAllowed:false,code:error.code||error.message?.match(/^[A-Z_]+$/)?.[0]||'SOURCE_IMPORT_FAILED',sourceRef:error.sourceRef,field:error.field}));
    process.exitCode=1;
  }
}
