import React,{useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import * as VT from '@visactor/vtable';
import {InputEditor} from '@visactor/vtable-editors';
import {AgGridReact} from 'ag-grid-react';
import {AllEnterpriseModule} from 'ag-grid-enterprise';
import {ModuleRegistry} from 'ag-grid-community';
import './style.css';

ModuleRegistry.registerModules([AllEnterpriseModule]);
VT.register.editor('wcp-input',new InputEditor());
const params=new URLSearchParams(location.search);
const engine=params.get('engine')||'vtable';
const count=Number(params.get('count')||500);
const rowsPerGroup=count===500?50:100;
const groups=Array.from({length:count/rowsPerGroup},(_,g)=>{
  const id='g'+g, name='分部工程 '+(g+1);
  return {id,kind:'group',name,code:id,unit:'',qty:'',price:'',amount:'',path:[name],children:Array.from({length:rowsPerGroup},(_,i)=>{
    const n=g*rowsPerGroup+i+1;
    return {id:'r'+n,kind:'item',name:'合成定额子目 '+n,code:'WCP-'+String(n).padStart(5,'0'),unit:'m³',qty:'1.25',price:'100.00',amount:'125.00',path:[name,'合成定额子目 '+n]};
  })};
});
const flat=groups.flatMap(({children,...group})=>[group,...children]);
const hostWindow=window as any;
const stamp=performance.now();
function App(){
 const host=useRef<HTMLDivElement>(null);
 const [detail,setDetail]=useState('未选择');
 const [edits,setEdits]=useState(0);
 const choose=(r:any)=>{if(r?.id)setDetail(r.id+' | '+r.name)};
 const mark=()=>setEdits(n=>n+1);
 useEffect(()=>{
  if(engine!=='vtable'||!host.current)return;
  const t=new VT.ListTable(host.current,{
   records:groups,columns:[{field:'name',title:'工程名称',width:270,tree:true},{field:'code',title:'定额编号',width:140},{field:'qty',title:'工程量',width:110,editor:({col,row,table}:any)=>table.getCellOriginRecord(col,row)?.kind==='item'?'wcp-input':undefined},{field:'unit',title:'单位',width:80},{field:'price',title:'单价',width:140},{field:'amount',title:'合价（模拟服务端）',width:180}],
   hierarchyExpandLevel:2,defaultRowHeight:26,defaultHeaderRowHeight:28,frozenColCount:1,editCellTrigger:'doubleclick',keyboardOptions:{copySelected:true,pasteValueToCell:true},widthMode:'standard',heightMode:'standard'
  } as any);
  t.on('click_cell' as any,(e:any)=>choose(t.getCellOriginRecord(e.col,e.row)));
  t.on('change_cell_value' as any,mark);
  const idx=()=>{for(let r=1;r<t.rowCount;r++){if((t.getCellOriginRecord(0,r) as any)?.id==='r1')return r}return -1};
  hostWindow.probe={
   ready:true,engine,count,initMs:performance.now()-stamp,
   displayed:()=>t.rowCount-1,
   read:()=>String(t.getCellValue(2,idx())),
   collapse:()=>t.toggleHierarchyState(0,1),
   expand:()=>t.toggleHierarchyState(0,1),
   begin:()=>t.startEditCell(2,idx()),
   select:()=>{t.selectCell(2,idx());},
   update:()=>{const r=idx();t.changeCellValue(5,r,'987.65');return String(t.getCellValue(5,r));},
   rect:()=>{const r=t.getCellRangeRelativeRect({col:2,row:idx()});const b=host.current!.getBoundingClientRect();return {x:b.left+(r.left+r.right)/2,y:b.top+(r.top+r.bottom)/2}},
   scroll:()=>{t.scrollTop=26*100;return t.scrollTop;}
  };
  return ()=>{t.release();delete hostWindow.probe};
 },[]);
 return <main><header><b>WCP 造价书组件试验</b><span>{engine} / {count} 条合成子目</span></header>
 <div className="shell"><div id="grid" ref={host}>{engine==='aggrid'&&<AgGridReact rowData={flat} getRowId={p=>p.data.id} treeData getDataPath={r=>r.path} groupDefaultExpanded={-1} autoGroupColumnDef={{headerName:'工程名称',width:270,pinned:'left',cellRendererParams:{suppressCount:true}}} columnDefs={[{field:'code',headerName:'定额编号',width:140},{field:'qty',headerName:'工程量',width:110,editable:p=>p.data?.kind==='item',cellDataType:false},{field:'unit',headerName:'单位',width:80},{field:'price',headerName:'单价',width:140},{field:'amount',headerName:'合价（模拟服务端）',width:180}]} defaultColDef={{resizable:true,sortable:false}} rowHeight={26} headerHeight={28} cellSelection onCellClicked={e=>choose(e.data)} onCellValueChanged={mark}
 onFirstDataRendered={e=>{const api=e.api;const node=()=>api.getRowNode('r1')!;
 hostWindow.probe={ready:true,engine,count,initMs:performance.now()-stamp,displayed:()=>api.getDisplayedRowCount(),read:()=>String(node().data.qty),
 collapse:()=>api.getRowNode('g0')!.setExpanded(false),expand:()=>api.getRowNode('g0')!.setExpanded(true),
 begin:()=>api.startEditingCell({rowIndex:node().rowIndex!,colKey:'qty'}),
 select:()=>api.setFocusedCell(node().rowIndex!,'qty'),
 update:()=>{node().setDataValue('amount','987.65');return String(node().data.amount)},
 rect:()=>{const el=document.querySelector('[row-id="r1"] [col-id="qty"]')!;const b=el.getBoundingClientRect();return {x:b.x+b.width/2,y:b.y+b.height/2}},
 scroll:()=>{api.ensureIndexVisible(Math.min(100,api.getDisplayedRowCount()-1),'top');return true;}
 };
 }}/> }</div><aside>定额库（占位）</aside></div>
 <footer>当前选中：<output id="detail">{detail}</output>　编辑事件：<output id="edits">{edits}</output><br/>底部工料机明细联动（仅选中记录演示）</footer></main>
}
createRoot(document.getElementById('root')!).render(<App/>);
