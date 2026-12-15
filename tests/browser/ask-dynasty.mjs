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
  await page.locator('#ask-greet').click();
  await page.locator('#ask-prompts button').first().click();
  assert.match(await page.inputValue('#ask-input'),/FOOT/);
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
  await page.fill('#ask-input',q);
  await page.locator('#ask-input').press('Enter');
  await page.locator('.ask-reply').waitFor();
  assert.match(await page.innerText('.ask-reply'),/^70 teams in 2027/);
  assert.equal(requests[1].facts[0].eligible,138);
  assert.deepEqual(Object.keys(requests[0]).sort(),['categories','history','question','selected','years']);
  await save('chat-answer');
  await page.locator('#ask-log summary').click();
  assert.match(await page.innerText('#ask-log'),/70 matches/);
  await page.fill('#ask-input','And in 2026?');plan.years=['2026'];
  await page.locator('#ask-send').click();
  await page.locator('.ask-reply').nth(1).waitFor();
  assert.equal(requests[2].history[0].question,q);
  assert.equal(requests[3].facts[0].year,'2026');
  await page.fill('#ask-input','What about 2028?');plan.years=['2028'];
  await page.locator('#ask-send').click();
  await page.getByText('Available seasons: 2026, 2027.').waitFor();
  assert.equal(requests.length,5);
  await page.locator('#ask-close').click();
  await page.locator('#season-2026').click();
  await page.waitForURL('**season=2026**');
  await page.locator('#ask-open').click();
  assert.equal(await page.locator('.ask-reply').count(),0);
  assert.match(await page.innerText('#ask-year'),/^2026/);
  await page.locator('#ask-reset').click();
  assert.ok(await page.locator('#ask-input').evaluate(e=>e===document.activeElement));
  assert.equal(await page.locator('#ask-chat input[type=password]').count(),0);
  await page.locator('#ask-prompts button').first().click();
  assert.ok(await page.locator('#ask-input').evaluate(e=>e===document.activeElement));
  assert.deepEqual(errors,[]);
  console.log('Ask Dynasty public chat, filters, follow-ups, reset and mobile passed.');
}finally{await browser.close();}
