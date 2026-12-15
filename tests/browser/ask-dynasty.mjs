// Uses real published files, with the Worker and model simulated in the browser.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
const base='https://ktgz892ydt-gif.github.io/NCAA-Dynasty/';
const worker='https://ask-dynasty.p64zwdpy7n.workers.dev';
const plan={kind:'teams',teams:[],category:'',fields:['sos','w'],limit:3,sort:'sos',direction:'desc',
  years:[],filters:[{field:'sos',op:'>',value:'@Western Michigan'},{field:'w',op:'<',value:'@Western Michigan'}]};
try{
  const page=await browser.newPage();
  page.setDefaultTimeout(5000);
  const errors=[],requests=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.origin===worker){
      const headers={'Access-Control-Allow-Origin':new URL(base).origin,'Access-Control-Allow-Headers':'Content-Type'};
      if(req.method()==='OPTIONS')return route.fulfill({headers,status:204});
      assert.equal(req.headers().authorization,undefined);
      const body=req.postDataJSON();
      requests.push(body);
      if(url.pathname==='/plan')return route.fulfill({headers,json:{plan}});
      const n=body.facts[0].matched;
      return route.fulfill({headers,json:{answer:n+' teams in '+body.facts[0].year+' had a tougher schedule and fewer wins than Western Michigan.'}});
    }
    if(!url.href.startsWith(base))return route.abort();
    const name=url.pathname.slice('/NCAA-Dynasty/'.length)||'index.html';
    const contentType={js:'text/javascript',html:'text/html',css:'text/css',json:'application/json',webp:'image/webp'}[name.split('.').at(-1)];
    return route.fulfill({contentType,body:await readFile(new URL('../../'+name,import.meta.url))});
  });
  const save=async name=>{if(process.env.SCREENSHOT_DIR)await page.screenshot({path:process.env.SCREENSHOT_DIR+'/'+name+'.png'});};
  await page.goto(base);
  await page.locator('#ask-open').waitFor();
  await save('dynasty-welcome');
  assert.equal(await page.locator('#ask-tip,#ask-greet,#ask-dismiss,#ask-year').count(),0);
  await page.locator('#ask-open').click();
  assert.equal(await page.inputValue('#ask-input'),'');
  assert.ok(await page.locator('#ask-input').evaluate(e=>e===document.activeElement));
  assert.equal(await page.locator('#ask-intro,#ask-prompts').count(),0);
  assert.ok(await page.locator('#ask-chat').evaluate(el=>el.clientHeight<300));
  await page.locator('#ask-close').click();
  await page.locator('#theme').click();
  for(const width of [320,390,1280]){
    await page.setViewportSize({width,height:width===320?568:840});
    await page.locator('#ask-open').click();
    const fits=await page.locator('#ask-chat').evaluate(el=>el.scrollWidth<=el.clientWidth&&el.scrollHeight<=el.clientHeight);
    assert.equal(fits,true);
    await page.fill('#ask-input','');
    await save('chat-'+width);
    await page.keyboard.press('Escape');
  }
  assert.equal(requests.length,0);
  await page.locator('#ask-open').click();
  assert.equal(await page.locator('#ask-chat input[type=password]').count(),0);
  const q='How many teams had a tougher SOS and fewer wins than WMU?';
  await page.fill('#ask-input','sk-'+'x'.repeat(25));
  await page.locator('#ask-send').click();
  await page.getByText('Please remove the API key from your question.').waitFor();
  assert.equal(requests.length,0);
  async function send(message){
    const count=await page.locator('.ask-reply').count();
    await page.fill('#ask-input',message);
    await page.locator('#ask-input').press('Enter');
    await page.locator('.ask-reply').nth(count).waitFor();
    return page.locator('.ask-reply').last().innerText();
  }
  // A year guessed by the planner must not restrict overall questions.
  const allYears=['2026','2027'];
  const factYears=()=>requests.at(-1).facts.map(f=>f.year);
  plan.years=['2027'];
  await send(q);
  assert.equal(requests.length,2);
  assert.equal(requests[0].selected,'all seasons');
  assert.deepEqual(factYears(),allYears);
  assert.equal(requests[1].facts[1].matched,70);
  assert.ok(await page.locator('#ask-chat').evaluate(el=>el.clientHeight>300));
  await save('chat-overall');
  assert.match(await send('2027'),/^70 teams in 2027/);
  assert.equal(requests[2].selected,'2027');
  assert.deepEqual(factYears(),['2027']);
  assert.equal(requests[3].facts[0].eligible,138);
  await save('chat-answer');
  await page.locator('#ask-log summary').last().click();
  assert.match(await page.innerText('#ask-log'),/70 matches/);
  // Explicit year wins over stale model output. Use the corresponding player schema.
  await send('And in 2026?');
  assert.equal(requests.at(-1).facts[0].year,'2026');
  assert.ok(requests.at(-2).categories.PASSING.includes('ANY/A'));
  assert.ok(!requests.at(-2).categories.DEFENSE.includes('FFUMB'));
  await page.fill('#ask-input','What about 2028?');
  await page.locator('#ask-send').click();
  await page.getByText('Available seasons: 2026, 2027.').waitFor();
  assert.equal(requests.length,6);
  await page.locator('#ask-close').click();
  await page.locator('#season-2026').click();
  await page.waitForURL('**season=2026**');
  await page.locator('#ask-open').click();
  assert.equal(await page.locator('.ask-reply').count(),3);
  plan.years=[];
  await send('What about Central?');
  assert.equal(requests.at(-2).selected,'all seasons');
  assert.deepEqual(factYears(),allYears);
  await page.locator('#ask-reset').click();
  assert.equal(await page.locator('.ask-reply').count(),0);
  assert.ok(await page.locator('#ask-input').evaluate(e=>e===document.activeElement));
  assert.equal(await page.locator('#ask-chat input[type=password]').count(),0);
  await send('Compare all seasons for Western.');
  assert.deepEqual(requests.at(-1).facts.map(f=>f.year),['2026','2027']);
  assert.deepEqual(requests.at(-2).history,[]);
  await page.locator('#ask-reset').click();
  const before=requests.length;
  assert.match(await send('2027'),/about 2027/);
  assert.equal(requests.length,before);
  await send(q);
  assert.equal(requests.at(-1).facts[0].year,'2027');
  await page.locator('#ask-reset').click();
  plan.kind='guide';
  await send('What is FOOT?');
  assert.ok(requests.at(-1).facts.every(f=>f.terms.FOOT));
  plan.kind='teams';
  await send('Who passed for 2000 yards?');
  assert.deepEqual(factYears(),allYears);
  Object.assign(plan,{teams:['WMU'],fields:['w','l'],sort:'w',filters:[]});
  await send('What is Western’s record?');
  assert.equal(requests.at(-1).facts[0].rows[0].record,'20-4');
  await page.locator('#ask-log summary').last().click();
  assert.match(await page.innerText('#ask-log'),/record 20-4/);
  await send('And in 2026?');
  assert.deepEqual(factYears(),['2026']);
  await send('What about overall?');
  assert.equal(requests.at(-1).facts[0].rows[0].record,'20-4');
  await send('What was their record each year?');
  assert.deepEqual(factYears(),allYears);
  // Reproduce the observed live plan on both tabs, including a stale year guess.
  const best='Which team of the three has been the best so far?';
  Object.assign(plan,{kind:'teams',years:['2027'],teams:['Western Michigan','Eastern Michigan','Central Michigan'],
    fields:['w','l','footrank'],sort:'delta:footrank',direction:'asc',limit:5,filters:[]});
  let previous;
  for(const tab of allYears){
    await page.locator('#ask-close').click();
    await page.locator('#season-'+tab).click();
    await page.waitForURL('**season='+tab+'**');
    await page.locator('#ask-open').click();
    await send(best);
    const body=requests.at(-1);
    assert.deepEqual(body.scope,{years:allYears,mode:'overall across all selected seasons'});
    assert.deepEqual(factYears(),['2026, 2027',...allYears]);
    assert.deepEqual(body.facts[0].rows.map(r=>r.record),['21-3','20-4','8-16']);
    if(previous)assert.deepEqual(body.facts,previous);
    previous=body.facts;
  }
  await send('Which of the three improved the most?');
  assert.equal(requests.at(-1).facts[0].previousYear,'2026');
  assert.equal(requests.at(-1).facts[0].rows[0].change,-34);
  await send('Which of the three was best in 2026?');
  assert.deepEqual(factYears(),['2026']);
  await send(best);
  assert.deepEqual(requests.at(-1).facts,previous);
  assert.deepEqual(errors,[]);
  console.log('Ask Dynasty compact start, overall records, year selection, comparisons, reset and mobile passed.');
}finally{await browser.close();}
