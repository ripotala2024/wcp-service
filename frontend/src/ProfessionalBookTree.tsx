import { useEffect, useMemo, useRef, useState } from 'react';
import { ListTable } from '@visactor/vtable';
import type { BookGridRow } from './ProfessionalBookGrid';

type TreeRow={id:string;name:string;code:string;unit:string;basis:string;quantity:string;direct:string;kind:'section'|'part'|'item';children?:TreeRow[]};
/** Presentation-only hierarchy. The server has not yet implemented editable
 * work breakdown groups. Only existing item UUIDs are selectable as items. */
export function ProfessionalBookTree({sectionId,sectionName,rows,selectedId,onSelect,currentDirect}:{sectionId:string;sectionName:string;rows:BookGridRow[];selectedId:string|null;onSelect:(id:string|null)=>void;currentDirect:string}){
  const host=useRef<HTMLDivElement>(null);
  const instance=useRef<ListTable|null>(null);
  const latest=useRef({rows,onSelect});latest.current={rows,onSelect};
  const [expanded,setExpanded]=useState(true);
  const [visibleRows,setVisibleRows]=useState(0);
  const records=useMemo<TreeRow[]>(()=>[{id:'section:'+sectionId,name:sectionName,code:'',unit:'',basis:'',quantity:'',direct:currentDirect,kind:'section',children:[
    {id:'part:'+sectionId,name:'第一部分 工程费用',code:'',unit:'',basis:'',quantity:'',direct:'—',kind:'part',children:rows.map(r=>({id:r.id,name:r.name,code:r.code,unit:r.unit,basis:r.basis,quantity:r.quantity,direct:r.direct,kind:'item'}))}
  ]}],[sectionId,sectionName,rows,currentDirect]);
  useEffect(()=>{
    if(!host.current)return;
    const table=new ListTable(host.current,{records:structuredClone(records),columns:[
      {field:'name',title:'工程 / 子目',width:280,tree:true},
      {field:'code',title:'定额编号',width:155},
      {field:'unit',title:'单位',width:80},
      {field:'basis',title:'计量基数',width:100,style:{textAlign:'right'},headerStyle:{textAlign:'right'}},
      {field:'quantity',title:'工程量',width:125,style:{textAlign:'right'},headerStyle:{textAlign:'right'}},
      {field:'direct',title:'当前直接费',width:135,style:{textAlign:'right'},headerStyle:{textAlign:'right'}}
    ],hierarchyExpandLevel:expanded?3:1,frozenColCount:1,defaultRowHeight:28,defaultHeaderRowHeight:30,widthMode:'standard',heightMode:'standard',keyboardOptions:{copySelected:true,pasteValueToCell:false}});
    instance.current=table;
    setVisibleRows(table.rowCount-1);
    table.on('tree_hierarchy_state_change',()=>setVisibleRows(table.rowCount-1));
    table.on('click_cell',event=>{
      const row=table.getCellOriginRecord(event.col,event.row) as TreeRow|undefined;
      if(row?.kind==='item'&&latest.current.rows.some(r=>r.id===row.id))latest.current.onSelect(row.id);
    });
    return()=>{instance.current=null;table.release();};
  },[records,expanded]);
  return <section aria-label="工程树表">
    <div className="tree-toolbar"><button onClick={()=>setExpanded(true)}>展开工程树</button><button onClick={()=>setExpanded(false)}>折叠工程树</button><small>当前为只读展示层；分部维护及移动子目尚未开放。</small></div>
    <label className="tree-selector">当前子目 <select aria-label="工程树表子目" value={rows.some(r=>r.id===selectedId)?selectedId??'':''} onChange={e=>onSelect(e.target.value||null)}>
      <option value="">请选择</option>{rows.map(row=><option key={row.id} value={row.id}>{row.index} · {row.code} · {row.name}</option>)}
    </select></label>
    <div ref={host} className="professional-grid-host" role="region" aria-label="VTable 工程树" data-testid="professional-book-tree"/>
    <output data-testid="book-tree-visible-rows" aria-label="可见工程树行数">{visibleRows}</output>
    <div className="tree-scope" data-testid="book-tree-scope">{sectionName} · 第一部分工程费用 · {rows.length} 条真实子目</div>
  </section>;
}
