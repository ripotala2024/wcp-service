import { useEffect, useRef } from 'react';
import { ListTable } from '@visactor/vtable';

export type BookGridRow = {id:string;index:number;code:string;name:string;unit:string;basis:string;quantity:string};

/**
 * Read model adapter: the canvas never owns the draft, never calls HTTP, and
 * never calculates cost. The companion native input edits the existing journal.
 */
export function ProfessionalBookGrid({rows,selectedId,onSelect}:{rows:BookGridRow[];selectedId:string|null;onSelect:(id:string)=>void}) {
  const host=useRef<HTMLDivElement>(null);
  const table=useRef<ListTable|null>(null);
  const latest=useRef({rows,selectedId,onSelect});
  latest.current={rows,selectedId,onSelect};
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
    return()=>{table.current=null;grid.release();};
  },[]);
  useEffect(()=>{
    table.current?.setRecords(rows.map(r=>({...r})));
  },[rows]);
  useEffect(()=>{
    const row=rows.findIndex(r=>r.id===selectedId);
    if(row>=0)table.current?.selectCell(1,row+1);
  },[selectedId,rows]);
  return <div className="professional-grid-host" data-testid="professional-book-grid" ref={host} aria-label="VTable 专业造价书"/>;
}
