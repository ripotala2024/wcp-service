import { useEffect, useRef, useState } from 'react';
import { ListTable } from '@visactor/vtable';

export type BookGridRow = {id:string;index:number;code:string;name:string;unit:string;basis:string;quantity:string};
type CellEdit = {id:string;initial:string;left:number;top:number;width:number;height:number};
type Props = {rows:BookGridRow[];selectedId:string|null;onSelect:(id:string)=>void;disabled:boolean;onQuantityChange:(id:string,value:string)=>void};

/**
 * VTable renders copies of the read model. A controlled in-cell DOM editor
 * writes the same React draft/journal as the accessible inputs, without
 * creating a second save path or relying on canvas numeric conversion.
 */
export function ProfessionalBookGrid({rows,selectedId,onSelect,disabled,onQuantityChange}:Props) {
  const host=useRef<HTMLDivElement>(null);
  const table=useRef<ListTable|null>(null);
  const latest=useRef({rows,selectedId,onSelect,disabled,onQuantityChange});
  latest.current={rows,selectedId,onSelect,disabled,onQuantityChange};
  const [editing,setEditing]=useState<CellEdit|null>(null);
  const editor=useRef<HTMLInputElement>(null);
  const active=useRef<CellEdit|null>(null);
  function closeEditor(){active.current=null;setEditing(null);}
  useEffect(()=>{
    if(!host.current)return;
    const grid=new ListTable(host.current,{
      records:latest.current.rows.map(r=>({...r})),
      columns:[
        {field:'index',title:'序号',width:50},
        {field:'code',title:'定额编号',width:155},
        {field:'name',title:'名称',width:240},
        {field:'unit',title:'单位',width:80},
        {field:'basis',title:'计量基数',width:100},
        {field:'quantity',title:'工程量',width:125}
      ],
      frozenColCount:2,defaultRowHeight:28,defaultHeaderRowHeight:30,
      widthMode:'standard',heightMode:'standard',
      keyboardOptions:{copySelected:true,pasteValueToCell:false}
    });
    table.current=grid;
    grid.on('click_cell',event=>{
      const record=grid.getCellOriginRecord(event.col,event.row) as BookGridRow|undefined;
      if(record&&latest.current.rows.some(r=>r.id===record.id))latest.current.onSelect(record.id);
    });
    grid.on('dblclick_cell',event=>{
      if(latest.current.disabled||event.col!==5||event.row<1||active.current)return;
      const record=grid.getCellOriginRecord(event.col,event.row) as BookGridRow|undefined;
      const source=latest.current.rows.find(r=>r.id===record?.id);
      if(!source||!host.current)return;
      const rect=grid.getCellRangeRelativeRect({col:event.col,row:event.row});
      const left=Math.max(0,rect.left),top=Math.max(0,rect.top);
      const width=Math.min(rect.right,host.current.clientWidth)-left;
      const height=Math.min(rect.bottom,host.current.clientHeight)-top;
      if(width<30||height<16)return;
      const cell={id:source.id,initial:source.quantity,left,top,width,height};
      latest.current.onSelect(source.id);
      active.current=cell;setEditing(cell);
    });
    // Inputs are journaled as they change. Close an overlay if its geometry
    // changes; the value is not lost when scrolling/resizing or changing tabs.
    grid.on('scroll',()=>{if(active.current)closeEditor();});
    grid.on('resize_column',()=>{if(active.current)closeEditor();});
    const observer=new ResizeObserver(()=>{if(active.current)closeEditor();});
    observer.observe(host.current);
    return()=>{observer.disconnect();active.current=null;table.current=null;grid.release();};
  },[]);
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
    if(editing&&(disabled||!rows.some(r=>r.id===editing.id)))closeEditor();
  },[disabled,rows,editing]);
  const editedRow=editing?rows.find(r=>r.id===editing.id):undefined;
  const invalid=editedRow!==undefined&&editedRow.quantity!==''&&!/^(0|[1-9][0-9]{0,15})(\.[0-9]{1,8})?$/.test(editedRow.quantity);
  return <div className="professional-grid-frame">
    <div className="professional-grid-host" data-testid="professional-book-grid" ref={host} aria-label="VTable 专业造价书"/>
    {editing&&editedRow&&<input ref={editor} data-testid="vtable-quantity-editor" className="vtable-cell-editor" type="text"
      aria-label={'专业表格单元格工程量 '+editedRow.index} aria-invalid={invalid}
      title={invalid?'请输入非负十进制数（整数最多16位，小数最多8位）':'Enter 完成，Escape 撤销本次编辑'}
      inputMode="decimal" maxLength={128} disabled={disabled}
      style={{left:editing.left+1,top:editing.top+1,width:editing.width,height:editing.height}}
      value={editedRow.quantity} onChange={e=>{if(!disabled)onQuantityChange(editing.id,e.target.value);}}
      onBlur={closeEditor}
      onKeyDown={e=>{
        if(e.nativeEvent.isComposing)return;
        if(e.key==='Enter'){e.preventDefault();e.stopPropagation();closeEditor();}
        else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();if(!disabled)onQuantityChange(editing.id,editing.initial);closeEditor();}
      }}
    />}
  </div>;
}
