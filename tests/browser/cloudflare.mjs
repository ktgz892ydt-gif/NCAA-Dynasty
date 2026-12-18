// Run with a local Wrangler preview. This check never submits a model question.
import assert from 'node:assert/strict';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const base=new URL(process.env.CLOUDFLARE_PREVIEW_URL||'http://127.0.0.1:8787/');
const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
try{
  const page=await browser.newPage();
  page.setDefaultTimeout(12000);
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.on('response',r=>{if(!r.ok()&&r.status()!==304)errors.push(r.url());});
  const get=path=>page.request.get(new URL(path,base).href);
  const status=await (await get('status')).json();
  assert.equal(status.service,'Ask Dynasty');
  assert.equal(status.sharedLimits,true);
  assert.equal(status.edgeLimits,true);
  for(const path of ['cloudflare/worker.js','wrangler.jsonc','tests/ask-dynasty.mjs','data/seasons/2027/inputs/national-leaders.json','data/missing.json']){
    assert.equal((await get(path)).status(),404,path);
  }
  for(const origin of [base.origin,'https://ktgz892ydt-gif.github.io','https://unknown.example']){
    const response=await page.request.fetch(new URL('plan',base).href,{method:'OPTIONS',headers:{Origin:origin}});
    if(origin==='https://unknown.example')assert.equal(response.status(),403);
    else{
      assert.equal(response.status(),204);
      assert.equal(response.headers()['access-control-allow-origin'],origin);
    }
  }
  for(const [year,width] of [['2026',390],['2027',1280]]){
    await page.setViewportSize({width,height:920});
    const html=await page.goto(base+'?season='+year+'&view=leaders&category=SACKS');
    assert.match(html.headers()['content-type'],/text\/html/);
    assert.equal(html.headers()['x-frame-options'],'DENY');
    assert.equal(html.headers()['x-content-type-options'],'nosniff');
    assert.match(html.headers()['content-security-policy'],/frame-ancestors 'none'/);
    await page.locator('#leadtbl tbody tr').first().waitFor();
    assert.equal(await page.locator('#leadpick').inputValue(),'SACKS');
    await page.locator('#ask-open').waitFor();
    await page.locator('[data-v="maps"]').click();
    await page.locator('#map-chart g[data-school]').first().waitFor();
    await page.waitForFunction(()=>document.querySelector('.team-logo use')?.getBBox().width===768);
    await page.locator('[data-v="compare"]').click();
    await page.locator('#cmp-host .cmp-stand').waitFor();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  }
  assert.deepEqual(errors,[]);
  console.log('Cloudflare status, API origins, private files, deep links, logos and comparisons passed.');
}finally{await browser.close();}
