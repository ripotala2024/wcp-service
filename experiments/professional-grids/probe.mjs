import {chromium} from 'playwright';
const engine=process.env.ENGINE||'vtable';
const browser=await chromium.launch({headless:true});
let pass=0,fail=0,skip=0;
function log(name,status,info=''){console.log('WCP-GRID '+engine+' '+name+' '+status+' '+info)}
async function test(name,fn){try{const result=await fn();if(result===false)throw Error('assertion failed');pass++;log(name,'PASS',String(result??''));}catch(e){fail++;log(name,'FAIL',String(e.message||e));}}
const eq=(a,b)=>{if(a!==b)throw Error('expected '+b+' actual '+a);return String(a)};
try{
 for(const count of [500,5000]){
  const context=await browser.newContext({viewport:{width:1440,height:900},permissions:['clipboard-read','clipboard-write']});
  const page=await context.newPage();
  page.on('pageerror',e=>log(count+'-PAGEERROR','OBS',e.message));
  page.on('console',m=>{if(m.type()==='error'&&!/license|licence/i.test(m.text()))log(count+'-CONSOLE','OBS',m.text().slice(0,250))});
  try{
   await page.goto('http://127.0.0.1:4173/?engine='+engine+'&count='+count,{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>window.probe?.ready===true,{timeout:20000});
  }catch(e){fail++;log(count+'-INIT','FAIL',String(e.message));await context.close();continue}
  const ev=(code)=>page.evaluate(code);
  await page.waitForTimeout(300);
  const total=count+(count===500?10:50), per=count===500?50:100;
  await test(count+'-TREE',async()=>eq(await ev(()=>window.probe.displayed()),total));
  log(count+'-INIT','OBS','initMs='+await ev(()=>window.probe.initMs));
  await test(count+'-COLLAPSE',async()=>{await ev(()=>window.probe.collapse());await page.waitForTimeout(150);return eq(await ev(()=>window.probe.displayed()),total-per)});
  await test(count+'-EXPAND',async()=>{await ev(()=>window.probe.expand());await page.waitForTimeout(150);return eq(await ev(()=>window.probe.displayed()),total)});
  await test(count+'-LINK',async()=>{const p=await ev(()=>window.probe.rect());await page.mouse.click(p.x,p.y);await page.waitForTimeout(100);const value=await page.locator('#detail').innerText();if(!value.startsWith('r1 |'))throw Error(value);return value});
  await test(count+'-EDIT',async()=>{await ev(()=>window.probe.begin());const input=page.locator('#grid input:visible').last();await input.waitFor({timeout:3000});await input.fill('12.345');await page.keyboard.press('Enter');await page.waitForTimeout(150);return eq(await ev(()=>window.probe.read()),'12.345')});
  await test(count+'-UPDATE',async()=>eq(await ev(()=>window.probe.update()),'987.65'));
  // Actual clipboard via Chromium clipboard and keyboard; do not call edit API as a substitute.
  await test(count+'-PASTE',async()=>{const p=await ev(()=>window.probe.rect());await page.mouse.click(p.x,p.y);await page.evaluate(()=>navigator.clipboard.writeText('23.456'));await page.keyboard.press('Control+v');await page.waitForTimeout(200);return eq(await ev(()=>window.probe.read()),'23.456')});
  await test(count+'-SCROLL',async()=>{const res=await ev(()=>window.probe.scroll());await page.waitForTimeout(100);if(!res)throw Error('scroll did not advance');return res});
  await page.screenshot({path:'grid-'+engine+'-'+count+'.png'});
  await context.close();
 }
}finally{await browser.close()}
console.log('WCP-GRID TOTAL '+engine+' pass='+pass+' fail='+fail+' skip='+skip);
if(fail)process.exitCode=1;
