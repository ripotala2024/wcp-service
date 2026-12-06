// Browser fixture helpers. Ordinary handoff uses the real close action.
// Only abrupt-disconnect/late-response probes advance the disposable DB expiry.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';

export async function closeWorkbench(page){
  const close=page.getByRole('button',{name:'关闭工作台',exact:true});
  await close.click();
  await close.waitFor({state:'detached'});
}
export async function openedSection(page){
  const id=await page.getByRole('combobox',{name:'单位工程',exact:true}).inputValue();
  assert.match(id,/^[0-9a-f-]{36}$/);
  return id;
}
export function expireFixtureLease(sectionId){
  assert.match(sectionId,/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  assert.equal(execFileSync('docker',['inspect','--format','{{index .Config.Labels "wcp.disposable"}}','wcp-mvp-mysql'],{encoding:'utf8',timeout:4000}).trim(),'true');
  execFileSync('docker',['exec','-i','-e','MYSQL_PWD','wcp-mvp-mysql','mysql','-uroot','jeecg-boot'],{
    input:"UPDATE wcp_section_edit_lease SET expires_at=TIMESTAMPADD(SECOND,-1,UTC_TIMESTAMP(6)) WHERE tenant_id=91001 AND section_id='"+sectionId+"' AND expires_at IS NOT NULL;",
    stdio:['pipe','ignore','pipe'],timeout:4000
  });
}
export async function expireOpenedLease(page){expireFixtureLease(await openedSection(page));}
