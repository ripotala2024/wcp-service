import {useEffect,useRef,useState} from 'react';
type Money={exact:string;display:string};
type Result={mode:string;issueAllowed:boolean;selectedA:Money;b:Money;reserve:Money;inflation:Money;c:Money;n:Money;i:Money;referenceTotal:Money;
  bLines:{id:string;mode:string;amount:Money;formula:string|null;basis:string|null;rate:string|null}[];reserveMode:string};
type Preview={mode:string;issueAllowed:boolean;projectId:string;batchId:string;scopeHash:string;ruleVersion:string;selectedCount:number;unselectedCount:number;result:Result};
type Header={projectId:string;batchId:string;scopeHash:string;selectedCount:number;unselectedCount:number;selectedSectionTotal:string};
type Row={id:string;mode:'MANUAL'|'A_RATE';value:string};
const decimal=/^(0|[1-9][0-9]{0,15})(\.[0-9]{1,8})?$/;
const ratio=/^(?:0(?:\.\d{1,8})?|1(?:\.0{1,8})?)$/;
function newRow():Row{return {id:crypto.randomUUID(),mode:'MANUAL',value:''};}
export function ProjectFeeReferencePreview({header,headers,disabled}:{header:Header;headers:Record<string,string>;disabled:boolean}){
  const [opened,setOpened]=useState(false);
  const [rows,setRows]=useState<Row[]>(()=>[newRow()]);
  const [reserveMode,setReserveMode]=useState<'MANUAL'|'RATE'>('MANUAL');
  const [reserve,setReserve]=useState('');
  const [inflation,setInflation]=useState('');
  const [interest,setInterest]=useState('');
  const [special,setSpecial]=useState('');
  const [result,setResult]=useState<Result|null>(null);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const running=useRef<AbortController|null>(null);
  useEffect(()=>()=>{running.current?.abort();running.current=null;},[]);
  const blocked=disabled||busy;
  const valid=rows.length>0&&rows.every(r=>(r.mode==='MANUAL'?decimal:ratio).test(r.value))&&
    (reserveMode==='MANUAL'?decimal:ratio).test(reserve)&&[inflation,interest,special].every(v=>decimal.test(v));
  function invalidate(){setResult(null);setMessage('');}
  function update(id:string,patch:Partial<Row>){invalidate();setRows(old=>old.map(r=>r.id===id?{...r,...patch}:r));}
  function reset(){
    invalidate();setRows([newRow()]);setReserveMode('MANUAL');setReserve('');setInflation('');setInterest('');setSpecial('');
  }
  async function preview(){
    if(blocked||!valid||running.current)return;
    const controller=new AbortController();running.current=controller;setBusy(true);invalidate();
    try{
      const response=await fetch('/api/v1/projects/'+header.projectId+'/summary-batches/'+header.batchId+'/fee-reference-preview',{
        method:'POST',headers,cache:'no-store',signal:controller.signal,body:JSON.stringify({
          bNodes:rows.map(r=>({id:r.id,manualAmount:r.mode==='MANUAL'?r.value:null,aRate:r.mode==='A_RATE'?r.value:null,children:[]})),
          reserveManual:reserveMode==='MANUAL'?reserve:null,reserveRate:reserveMode==='RATE'?reserve:null,inflation,interest,special
        })});
      const body=await response.json() as {data?:Preview;error?:{code?:string}};
      if(!response.ok||!body.data)throw new Error(body.error?.code??'HTTP_'+response.status);
      const v=body.data;
      if(v.mode!=='SYNTHETIC_FEE_REFERENCE_ONLY'||v.issueAllowed||v.ruleVersion!=='SYNTH-PROJECT-FEE-REFERENCE-1'||
        v.projectId!==header.projectId||v.batchId!==header.batchId||v.scopeHash!==header.scopeHash||
        v.selectedCount!==header.selectedCount||v.unselectedCount!==header.unselectedCount||
        v.result.mode!=='REFERENCE_ONLY'||v.result.issueAllowed||v.result.selectedA.display!==header.selectedSectionTotal||
        v.result.bLines.length!==rows.length||v.result.bLines.some((b,i)=>b.id!==rows[i].id||b.mode!==rows[i].mode))
        throw new Error('FEE_REFERENCE_SCOPE_MISMATCH');
      if(!controller.signal.aborted)setResult(v.result);
    }catch(e){if(!controller.signal.aborted)setMessage('参考试算失败：'+(e instanceof Error?e.message:'UNKNOWN'));}
    finally{if(running.current===controller){running.current=null;setBusy(false);}}
  }
  if(!opened)return <div><button disabled={disabled} type="button" onClick={()=>setOpened(true)}>打开二三部分参考试算</button></div>;
  const totals=result?[['A 所选冻结工程费',result.selectedA],['B 参考其他费用',result.b],['基本预备费参考值',result.reserve],
    ['物价上涨费参考值',result.inflation],['C 参考预留费用',result.c],['N 建设期贷款利息参考值',result.n],['I 专项参考值',result.i],
    ['所选范围参考合计',result.referenceTotal]] as const:[];
  return <section aria-label="二三部分费用参考试算" className="summary-preview">
    <h3>二三部分费用参考试算</h3>
    <p className="warning">仅基于所选历史冻结批次的研发参考算术；不是正式费用科目、完整项目总造价或可出具报表。不保存、不导出试算结果。缺项须明确输入，0 表示明确零值。</p>
    <p>A 所选冻结工程费：<strong>{header.selectedSectionTotal}</strong> 元；纳入 {header.selectedCount} 项，未纳入 {header.unselectedCount} 项。批次 {header.batchId}</p>
    <form className="fee-reference-form" onSubmit={e=>{e.preventDefault();void preview();}}>
      <fieldset disabled={blocked}><legend>B 参考其他费用（显式输入）</legend>
        {rows.map((row,index)=><div className="fee-reference-row" key={row.id}><strong>参考项 {index+1}</strong>
          <label>取值方式 {index+1}<select aria-label={'取值方式 '+(index+1)} value={row.mode} onChange={e=>update(row.id,{mode:e.target.value as Row['mode'],value:''})}>
            <option value="MANUAL">手填金额（元）</option><option value="A_RATE">A × 参考比例</option></select></label>
          <label>参考值 {index+1}<input value={row.value} inputMode="decimal" onChange={e=>update(row.id,{value:e.target.value})}/></label>
          <button type="button" disabled={rows.length<=1} onClick={()=>{invalidate();setRows(old=>old.filter(v=>v.id!==row.id));}}>移除参考项 {index+1}</button></div>)}
        <button type="button" disabled={rows.length>=20} onClick={()=>{invalidate();setRows(old=>[...old,newRow()]);}}>添加参考费用项</button>
      </fieldset>
      <fieldset disabled={blocked}><legend>C / N / I 显式参考输入</legend>
        <label>基本预备费取值<select aria-label="基本预备费取值" value={reserveMode} onChange={e=>{invalidate();setReserveMode(e.target.value as 'MANUAL'|'RATE');setReserve('');}}>
          <option value="MANUAL">手填金额（元）</option><option value="RATE">(A+B) × 参考比例</option></select></label>
        <label>基本预备费参考值<input value={reserve} inputMode="decimal" onChange={e=>{invalidate();setReserve(e.target.value);}}/></label>
        <label>物价上涨费（元）<input value={inflation} inputMode="decimal" onChange={e=>{invalidate();setInflation(e.target.value);}}/></label>
        <label>贷款利息（元）<input value={interest} inputMode="decimal" onChange={e=>{invalidate();setInterest(e.target.value);}}/></label>
        <label>专项费用（元）<input value={special} inputMode="decimal" onChange={e=>{invalidate();setSpecial(e.target.value);}}/></label>
        <small>比例使用 0—1 的十进制文本，例如 0.03 表示 3%；无默认费率。</small>
      </fieldset>
      <div className="toolbar"><button disabled={blocked||!valid}>执行费用参考试算</button><button type="button" disabled={blocked} onClick={reset}>清空参考输入</button>
        <button type="button" disabled={blocked} onClick={()=>{reset();setOpened(false);}}>关闭参考试算</button></div>
    </form>
    {message&&<p role="alert" className="warning">{message}</p>}
    {result&&<div data-testid="fee-reference-result"><p>参考显示为两位小数，计算保留精确值；并非经行业核定的舍入政策。</p>
      <table className="cost-grid"><thead><tr><th>参考科目</th><th>精确计算值</th><th>参考显示（元）</th></tr></thead><tbody>
        {totals.map(([name,m])=><tr key={name}><td>{name}</td><td>{m.exact}</td><td>{m.display}</td></tr>)}</tbody></table>
      <p>所选范围参考合计 <output data-testid="fee-reference-total">{result.referenceTotal.display}</output> 元；不可正式出具。</p>
    </div>}
  </section>;
}
