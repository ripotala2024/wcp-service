// Runs only while ordinary-rate-bound-smoke has its temporary synthetic V011
// fixture installed; the parent restores the original snapshot in finally.
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.WCP_PLAYWRIGHT_MODULE);
const browser=await chromium.launch({headless:true});let count=0;
const mark=s=>{count++;console.log('WCP-ORDINARY-RATE-BOUND-BROWSER',s,'PASS');};
try{
  const page=await browser.newPage({viewport:{width:1440,height:960}});page.setDefaultTimeout(20000);
  const pending=page.waitForResponse(r=>r.url().includes('/jeecg-boot/sys/randomImage/')&&r.status()===200);
  await page.goto('http://127.0.0.1:4173');
  const key=new URL((await pending).url()).pathname.split('/').at(-1);
  const prefix=createHash('md5').update(key+process.env.WCP_SIGNATURE_SECRET).digest('hex');
  const keys=execFileSync('docker',['exec','wcp-mvp-redis','redis-cli','--scan','--pattern',prefix+'*'],{encoding:'utf8'}).trim().split('\n');
  assert.equal(keys.length,1);const code=keys[0].slice(prefix.length);assert.match(code,/^[a-z0-9]{4}$/);
  await page.getByRole('img',{name:'登录验证码'}).waitFor();
  await page.getByLabel('账号').fill('wcp_mvp_a');await page.getByLabel('密码').fill(process.env.WCP_PROBE_PASSWORD);
  await page.getByLabel('企业 ID').fill('91001');await page.getByLabel('验证码',{exact:true}).fill(code);
  await page.getByRole('button',{name:'登录',exact:true}).click();await page.getByRole('heading',{name:'项目列表'}).waitFor();
  await page.getByRole('button',{name:'普通定额双价格与取费参考',exact:true}).click();
  const panel=page.getByRole('region',{name:'普通定额双价格与取费参考',exact:true});
  const field=name=>panel.getByLabel(name,{exact:true}),button=name=>panel.getByRole('button',{name,exact:true});
  await field('定额证据来源').selectOption('SYNTHETIC_TEST');await button('读取定额参考来源').click();
  await page.getByTestId('ordinary-reference-source').waitFor();
  await field('参考工程量').fill('250');await field('市场价 CA').fill('4');await field('市场价 CB').fill('6');
  await field('参考费率来源方式').selectOption('SOURCE');
  const codes=['Aqwm','Lssg','Dyjye','Cldy','Sgfz','Sgjtc','Whgctc','Qygl','Lr','ShbxZfgjj','Sj'];
  const applied=new Set(['Aqwm','Qygl','Lr','ShbxZfgjj','Sj']);
  for(const code of codes)await field('参考状态 '+code).selectOption(applied.has(code)?'APPLIED':'NOT_COUNTED');
  await field('参考金额小数位').fill('2');await field('参考费率系数').fill('1');
  await field('其他规费金额').fill('0.005');await field('专项税费').fill('0');await field('设备费').fill('0');
  assert.equal(await field('参考百分数 Aqwm').count(),0);
  await button('读取同来源费率库').click();await page.getByTestId('ordinary-rate-catalog').waitFor();
  assert.equal(await button('核对全部费率候选').isDisabled(),true);
  for(const code of applied){
    const select=field('原始条件 '+code);
    const values=await select.locator('option').evaluateAll(options=>options.map(o=>o.value).filter(Boolean));
    const key=values.find(v=>JSON.parse(v)[5]==='band-A');
    assert.ok(key);await select.selectOption(key);
  }
  await button('核对全部费率候选').click();await page.getByTestId('ordinary-rate-candidates').waitFor();
  assert.match(await page.getByTestId('ordinary-rate-candidates').innerText(),/精确及潜在通配共存/);
  assert.equal(await button('按选中来源试算').isDisabled(),true);
  mark('EXPLICIT_RAW_KEYS_AND_NO_AUTOMATIC_WINNER');
  for(const code of applied){
    await field('选中原始行 '+code).selectOption('ord-'+code);
    await field('审阅依据 '+code).fill('fixture:browser');
  }
  await button('按选中来源试算').click();await page.getByTestId('ordinary-rate-bound-result').waitFor();
  assert.equal(await page.getByTestId('ordinary-rate-bound-total').innerText(),'32.05');
  assert.match(await page.getByTestId('ordinary-rate-bound-result').innerText(),/ord-Aqwm/);
  assert.equal(await button('留存本次参考记录').count(),0);
  mark('SOURCE_ROW_TO_ACTUAL_REFERENCE_AMOUNT');
  await field('市场价 CA').fill('5');
  assert.equal(await page.getByTestId('ordinary-rate-bound-result').count(),0);
  assert.equal(await page.getByTestId('ordinary-rate-candidates').count(),0);
  assert.equal(await page.getByTestId('ordinary-rate-catalog').count(),0);
  mark('SCENARIO_EDIT_INVALIDATES_SOURCE_DECISIONS');
  console.log('WCP-ORDINARY-RATE-BOUND-BROWSER TOTAL',count,'assertions');
}finally{await browser.close();}
