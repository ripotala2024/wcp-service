import {useRef} from 'react';
import type {ReactNode} from 'react';

export type ReportEntry={id:string;label:string;available:boolean;status:string};
/** Navigation is a local jump to actual report content, not a template
 * selector or an alternate read/write path. Data and drafts stay mounted. */
export function ReportWorkspace({scope,label,entries,children}:{scope:string;label:string;entries:ReportEntry[];children:ReactNode}){
  const content=useRef<HTMLDivElement>(null);
  function locate(id:string){
    const target=Array.from(content.current?.querySelectorAll<HTMLElement>('[data-report-target]')??[])
      .find(el=>el.dataset.reportTarget===id);
    if(!target)return;
    target.focus({preventScroll:true});
    target.scrollIntoView({block:'nearest',inline:'nearest'});
  }
  return <div className="report-workspace">
    <nav className="report-catalog" aria-label={label}>
      <header><strong>报表目录</strong><small>{scope}</small></header>
      {entries.map(entry=><button type="button" key={entry.id} disabled={!entry.available}
        aria-label={'定位 '+entry.label} onClick={()=>locate(entry.id)}><strong>{entry.label}</strong><small>{entry.status}</small></button>)}
      <p>仅研发预览；不提供未批准的行业模板、纸型分页或正式出具。</p>
    </nav>
    <div className="report-workspace-content" ref={content}>{children}</div>
  </div>;
}
