import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ListTable } from '@visactor/vtable';
import {isOptionalDecimalDraft,isFractionDraft,DECIMAL_DRAFT_HINT,FRACTION_DRAFT_HINT} from './decimalDraft';

export type BookGridRow = {id:string;index:number;code:string;name:string;unit:string;basis:string;quantity:string;direct:string};
type CellEdit = {id:string;initial:string;left:number;top:number;width:number;height:number};
export type PriceGridRow = {id:string;index:number;name:string;kind:string;unit:string;consumption:string;basePrice:string;price:string;effectiveConsumption:string;actualQuantity:string;currentAmount:string};
type DecimalRow = {id:string;index:number;value:string;name?:string;kind?:string};
type Props = {rows:BookGridRow[];selectedId:string|null;onSelect:(id:string)=>void;disabled:boolean;onQuantityChange:(id:string,value:string)=>void};
type PriceProps = {rows:PriceGridRow[];selectedId:string|null;onSelect:(id:string)=>void;disabled:boolean;onPriceChange:(id:string,value:string)=>void;onBatchChange:(updates:ReadonlyArray<{id:string;value:string}>)=>boolean};
type FeeGridRow={id:string;index:number;name:string;state:string;value:string;amount:string;editable:boolean};
type GridProps = {rows:(DecimalRow&{editable?:boolean})[];selectedId:string|null;onSelect:(id:string)=>void;disabled:boolean;onValueChange:(id:string,value:string)=>void;mode:'quantity'|'price'|'fee';onBatchChange?:PriceProps['onBatchChange']};
const numericStyle={textAlign:'right' as const};
const indexStyle={textAlign:'center' as const};
const bookColumns=[
  {field:'index',title:'序号',width:72,style:indexStyle,headerStyle:indexStyle},
  {field:'code',title:'定额编号',width:155},
  {field:'name',title:'名称',width:240},
  {field:'unit',title:'单位',width:80},
  {field:'basis',title:'计量基数',width:100,style:numericStyle,headerStyle:numericStyle},
  {field:'value',title:'工程量',width:125,style:numericStyle,headerStyle:numericStyle},
  {field:'direct',title:'当前直接费',width:135,style:numericStyle,headerStyle:numericStyle}
];
const priceColumns=[
  {field:'index',title:'子目',width:72,style:indexStyle,headerStyle:indexStyle},
  {field:'name',title:'资源名称',width:230},
  {field:'kind',title:'类别',width:110},
  {field:'unit',title:'单位',width:80},
  {field:'consumption',title:'标准耗量',width:100,style:numericStyle,headerStyle:numericStyle},
  {field:'basePrice',title:'标准基价',width:100,style:numericStyle,headerStyle:numericStyle},
  {field:'value',title:'采用价格',width:125,style:numericStyle,headerStyle:numericStyle},
  {field:'effectiveConsumption',title:'当前有效耗量',width:135,style:numericStyle,headerStyle:numericStyle},
  {field:'actualQuantity',title:'当前实际耗量',width:135,style:numericStyle,headerStyle:numericStyle},
  {field:'currentAmount',title:'当前合价',width:135,style:numericStyle,headerStyle:numericStyle}
];
const feeColumns=[
  {field:'id',title:'费用编号',width:150},
  {field:'name',title:'费用名称',width:230},
  {field:'state',title:'计取状态',width:120},
  {field:'value',title:'费率',width:125,style:numericStyle,headerStyle:numericStyle},
  {field:'amount',title:'当前有效费用',width:155,style:numericStyle,headerStyle:numericStyle}
];
export function ProfessionalFeeGrid({row,disabled,onRateChange}:{row:FeeGridRow;disabled:boolean;onRateChange:(value:string)=>void}){
  const rows=useMemo(()=>[row],[row]);
  return <ProfessionalDecimalGrid rows={rows} selectedId={row.id} onSelect={()=>{}} disabled={disabled} mode="fee" onValueChange={(_,value)=>onRateChange(value)}/>;
}
export function ProfessionalBookGrid({rows,onQuantityChange,...props}:Props){
  const records=useMemo(()=>rows.map(r=>({...r,value:r.quantity})),[rows]);
  return <ProfessionalDecimalGrid {...props} rows={records} mode="quantity" onValueChange={onQuantityChange}/>;
}
export function ProfessionalPriceGrid({rows,onPriceChange,...props}:PriceProps){
  const records=useMemo(()=>rows.map(r=>({...r,value:r.price})),[rows]);
  return <ProfessionalDecimalGrid {...props} rows={records} mode="price" onValueChange={onPriceChange}/>;
}

/**
 * VTable renders copies of the read model. A controlled in-cell DOM editor
 * writes the same React draft/journal as the accessible inputs, without
 * creating a second save path or relying on canvas numeric conversion.
 */
function ProfessionalDecimalGrid({rows,selectedId,onSelect,disabled,onValueChange,mode,onBatchChange}:GridProps) {
  const host=useRef<HTMLDivElement>(null);
  const table=useRef<ListTable|null>(null);
  const latest=useRef({rows,selectedId,onSelect,disabled,onValueChange,onBatchChange});
  latest.current={rows,selectedId,onSelect,disabled,onValueChange,onBatchChange};
  const [editing,setEditing]=useState<CellEdit|null>(null);
  const [pasteError,setPasteError]=useState('');
  const editor=useRef<HTMLInputElement>(null);
  const instructionsId=useId(),editorHintId=useId();
  // Some browser/IME sequences report a non-composing key event before
  // compositionend. Keep the explicit editor lifecycle authoritative.
  const composing=useRef(false);
  const selectedRow=rows.find(r=>r.id===selectedId);
  const active=useRef<CellEdit|null>(null);
  function closeEditor(restoreFocus=false){
    active.current=null;composing.current=false;setEditing(null);
    if(restoreFocus&&editor.current===document.activeElement)host.current?.focus({preventScroll:true});
  }
  const valueColumn=mode==='quantity'?5:mode==='price'?6:3;
  function openCell(grid:ListTable,col:number,row:number){
    if(latest.current.disabled||col!==valueColumn||row<1||active.current)return;
    const record=grid.getCellOriginRecord(col,row) as DecimalRow|undefined;
    const source=latest.current.rows.find(r=>r.id===record?.id);
    if(!source||source.editable===false||!host.current)return;
    const rect=grid.getCellRangeRelativeRect({col,row});
    const left=Math.max(0,rect.left),top=Math.max(0,rect.top);
    const width=Math.min(rect.right,host.current.clientWidth)-left;
    const height=Math.min(rect.bottom,host.current.clientHeight)-top;
    if(width<30||height<16)return;
    const cell={id:source.id,initial:source.value,left,top,width,height};
    latest.current.onSelect(source.id);
    setPasteError('');composing.current=false;active.current=cell;setEditing(cell);
  }
  useEffect(()=>{
    if(!host.current)return;
    const grid=new ListTable(host.current,{
      records:latest.current.rows.map(r=>({...r})),
      columns:mode==='quantity'?bookColumns:mode==='price'?priceColumns:feeColumns,
      frozenColCount:2,defaultRowHeight:28,defaultHeaderRowHeight:30,
      widthMode:'standard',heightMode:'standard',
      keyboardOptions:{copySelected:true,pasteValueToCell:false}
    });
    table.current=grid;
    grid.on('click_cell',event=>{
      const record=grid.getCellOriginRecord(event.col,event.row) as DecimalRow|undefined;
      if(record&&latest.current.rows.some(r=>r.id===record.id))latest.current.onSelect(record.id);
    });
    grid.on('dblclick_cell',event=>openCell(grid,event.col,event.row));
    // Inputs are journaled as they change. Close an overlay if its geometry
    // changes; the value is not lost when scrolling/resizing or changing tabs.
    grid.on('scroll',()=>{if(active.current)closeEditor(true);});
    grid.on('resize_column',()=>{if(active.current)closeEditor(true);});
    const observer=new ResizeObserver(()=>{if(active.current)closeEditor(true);});
    observer.observe(host.current);
    return()=>{observer.disconnect();active.current=null;composing.current=false;table.current=null;grid.release();};
  },[mode]);
  useEffect(()=>{
    if(!editing)table.current?.setRecords(rows.map(r=>({...r})));
  },[rows,editing]);
  useEffect(()=>{
    if(editing)return;
    const row=rows.findIndex(r=>r.id===selectedId);
    if(row>=0)table.current?.selectCell(1,row+1);
  },[selectedId,rows,editing]);
  useEffect(()=>{
    if(editing){editor.current?.focus();editor.current?.select();}
  },[editing]);
  useEffect(()=>{
    if(editing&&(disabled||!rows.some(r=>r.id===editing.id&&r.editable!==false)))closeEditor();
  },[disabled,rows,editing]);
  const editedRow=editing?rows.find(r=>r.id===editing.id):undefined;
  const invalid=editedRow!==undefined&&!(mode==='fee'?isFractionDraft(editedRow.value):isOptionalDecimalDraft(editedRow.value));
  const editorHint=invalid?(mode==='fee'?FRACTION_DRAFT_HINT:DECIMAL_DRAFT_HINT):'Enter 完成，Escape 撤销本次编辑。输入法组合结束后再确认。';
  return <div className="professional-grid-frame">
    <p id={instructionsId} className="sr-only">上下方向键选择记录。{disabled?'当前只读。':'F2 或 Enter 编辑，Escape 撤销本次编辑。'}完整表格语义和编辑可通过可访问表格模式使用。</p>
    <p className="sr-only" aria-live="polite">{selectedRow?'当前第 '+(rows.findIndex(r=>r.id===selectedRow.id)+1)+' 行，'+(mode==='quantity'?'工程量':mode==='price'?'采用价格':'费率')+' '+(selectedRow.value||'未填写'):'尚未选中记录'}</p>
    <div className="professional-grid-host" role="region" tabIndex={0} aria-describedby={instructionsId}
      aria-keyshortcuts={disabled?'ArrowUp ArrowDown':'ArrowUp ArrowDown F2 Enter'} onKeyDownCapture={e=>{
      if(e.nativeEvent.isComposing||e.nativeEvent.keyCode===229||composing.current||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||active.current||!table.current||!rows.length)return;
      if(!['ArrowUp','ArrowDown','F2','Enter'].includes(e.key))return;
      e.preventDefault();e.stopPropagation();
      const grid=table.current;
      const index=rows.findIndex(r=>r.id===selectedId);
      if(e.key==='ArrowUp'||e.key==='ArrowDown'){
        const next=index<0?0:Math.max(0,Math.min(rows.length-1,index+(e.key==='ArrowDown'?1:-1)));
        onSelect(rows[next].id);grid.scrollToCell({row:next+1});grid.selectCell(1,next+1);
      }else if(!disabled){
        const row=Math.max(0,index)+1;
        grid.scrollToCell({col:valueColumn,row});
        openCell(grid,valueColumn,row);
      }
    }} data-testid={mode==='quantity'?'professional-book-grid':mode==='price'?'professional-price-grid':'professional-fee-grid'} ref={host} aria-label={mode==='quantity'?'VTable 专业造价书':mode==='price'?'VTable 工料机单价':'VTable 施工取费'}/>
    {pasteError&&<p role="alert" className="warning" data-testid="vtable-paste-error">{pasteError}</p>}
    {editing&&editedRow&&<><span id={editorHintId} className="sr-only">{editorHint}</span><input ref={editor} data-testid={mode==='quantity'?'vtable-quantity-editor':mode==='price'?'vtable-price-editor':'vtable-rate-editor'} className="vtable-cell-editor" type="text"
      aria-label={(mode==='quantity'?'专业表格单元格工程量 ':mode==='price'?'专业表格单元格采用价格 ':'专业表格单元格费率 ')+editedRow.index+(mode==='price'?' · '+[editedRow.kind,editedRow.name].filter(Boolean).join(' · '):'')} aria-invalid={invalid}
      aria-describedby={editorHintId} title={editorHint}
      inputMode="decimal" maxLength={128} disabled={disabled}
      style={{left:editing.left+1,top:editing.top+1,width:editing.width,height:editing.height}}
      value={editedRow.value} onChange={e=>{if(!disabled){setPasteError('');onValueChange(editing.id,e.target.value);}}}
      onCompositionStart={()=>{composing.current=true;}}
      onCompositionEnd={()=>{composing.current=false;}}
      onPaste={e=>{
        const raw=e.clipboardData.getData('text/plain');
        if(!/[\r\n\t]/.test(raw))return;
        e.preventDefault();
        if(composing.current){setPasteError('请先完成输入法编辑，再进行批量粘贴。');return;}
        if(disabled||mode!=='price'||!onBatchChange){setPasteError('当前仅支持采用价格列的纵向批量粘贴。');return;}
        const text=raw.replace(/\r\n?/g,'\n').replace(/\n$/,'');
        const values=text.split('\n');
        const start=rows.findIndex(r=>r.id===editing.id);
        if(raw.length>15000||text.includes('\t')||values.length>100||start<0||start+values.length>rows.length||values.some(v=>!isOptionalDecimalDraft(v))){
          setPasteError('粘贴已拒绝：仅允许单列非负十进制数或空值，且不得超出当前资源行或100条变更。');return;
        }
        const updates=values.map((value,i)=>({id:rows[start+i].id,value}));
        if(!onBatchChange(updates)){setPasteError('粘贴未应用：请检查当前编辑状态、变更数量及本地存储。');return;}
        setPasteError('');closeEditor(true);
      }}
      onBlur={()=>closeEditor()}
      onKeyDown={e=>{
        if(composing.current||e.nativeEvent.isComposing||e.nativeEvent.keyCode===229)return;
        if(e.key==='Enter'){e.preventDefault();e.stopPropagation();closeEditor(true);}
        else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();if(!disabled)onValueChange(editing.id,editing.initial);closeEditor(true);}
      }}
    /></>}
  </div>;
}
