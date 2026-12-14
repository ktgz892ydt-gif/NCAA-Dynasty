import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
try{
  const page=await browser.newPage({viewport:{width:390,height:1020}});
  const errors=[];
  page.setDefaultTimeout(5000);
  page.on('pageerror',e=>errors.push(e.message));
  const base='https://preview.test/NCAA-Dynasty/';
  await page.route('**/*', async route=>{
    const url=new URL(route.request().url());
    if(!url.href.startsWith(base))return route.abort();
    const name=url.pathname.slice('/NCAA-Dynasty/'.length)||'index.html';
    const file=new URL('../../'+name,import.meta.url);
    const type={html:'text/html',js:'text/javascript',css:'text/css',json:'application/json',webp:'image/webp'}[name.split('.').at(-1)];
    await route.fulfill({body:await readFile(file),contentType:type});
  });
  const go=view=>page.locator('[data-v="'+view+'"]').click();
  const cards=page.locator('#cards [data-metric="wapb"]');
  const readout=page.locator('#map-readout');
  for(const [year,values,leader] of [['2027',['+0.65','-6.39','+0.39'],'Texas A&M'],['2026',['-2.12','-7.20','-1.26'],'LSU']]){
    await page.goto(base+'?season='+year+'&view=dynasty');
    await cards.first().waitFor();
    assert.deepEqual(await cards.locator('b').evaluateAll(es=>es.map(e=>e.firstChild.textContent)),values);
    assert.equal(await cards.locator('.rk').count(),3);
    await cards.first().getByRole('button').click();
    assert.match(await page.locator('#measure-title').textContent(),/Wins Above Playoff Bubble/);
    await page.keyboard.press('Escape');
    for(const width of [320,390,915,1280]){
      await page.setViewportSize({width,height:900});
      await go('dynasty');
      const layout=await page.locator('#cards .card').first().evaluate(c=>{
        const pos=k=>c.querySelector('[data-metric="'+k+'"]').getBoundingClientRect();
        return pos('wapb').top>=pos('sor').bottom && pos('wapb').left===pos('sor').left;
      });
      assert.ok(layout,'WAPB under SOR at '+width);
      if(process.env.SCREENSHOT_DIR&&year==='2027')await page.locator('#cards .card').first().screenshot({path:process.env.SCREENSHOT_DIR+'/card-'+width+'.png'});
      await go('sched');
      assert.equal(await page.locator('.wapb-game').count(),36);
      const totals=await page.locator('#scheds .card').evaluateAll(cs=>cs.map(c=>[...c.querySelectorAll('.wapb-game')].at(-1).lastChild.lastChild.textContent));
      assert.deepEqual(totals,year==='2027'?['+0.649','-6.386','+0.393']:['-2.117','-7.199','-1.264']);
      assert.ok(await page.locator('.wapb-game').evaluateAll(es=>es.every(e=>e.scrollWidth<=e.clientWidth&&e.offsetHeight<30)));
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
      if(process.env.SCREENSHOT_DIR&&year==='2027')await page.locator('#scheds .card').first().screenshot({path:process.env.SCREENSHOT_DIR+'/schedule-'+width+'.png'});
      await page.locator('#theme').click();
    }
    if(year==='2027')assert.match(await page.locator('.wapb-game').first().textContent(),/99.6%.*\+0.004/);
    await go('national');
    const sort=page.getByRole('button',{name:'Sort by WAPB'});
    await sort.click();
    const records=page.locator('#nattable tbody tr');
    assert.equal(await records.first().locator('td').first().textContent(),leader);
    await sort.click();
    assert.match(await records.last().textContent(),/synthetic/);
    await page.locator('#natpick').selectOption('wapb');
    assert.equal(await page.locator('#nattop tbody tr').count(),10);
    assert.equal(await page.locator('#nattop tbody tr').first().locator('td').nth(1).textContent(),leader);
    await go('h2h');
    await page.locator('#h2hpick').selectOption('wapb');
    assert.ok((await page.locator('#bars').textContent()).includes(values[0]));
    await go('maps');
    await page.locator('#map-x').selectOption('srs');
    await page.locator('#map-y').selectOption('wapb');
    await page.locator('#map-team').selectOption('Western Michigan');
    assert.equal(await page.locator('#map-chart [data-school]').count(),138);
    assert.ok((await readout.textContent()).includes(values[0]));
    await page.locator('#map-swap').click();
    assert.equal(await page.locator('#map-x').inputValue(),'wapb');
    assert.ok((await readout.textContent()).includes(values[0]));
  }
  await page.locator('#history-button').click();
  const history=page.locator('#history-panel .history-table');
  for(const i of [0,1]){
    const content=await history.nth(i).innerText();
    assert.match(content,/WAPB/);
    assert.match(content,/-2.12/);
    assert.match(content,/\+0.65/);
  }
  assert.deepEqual(errors,[]);
  console.log('WAPB passed in both seasons across Dynasty, Schedules, National, Head-to-Head, Quad Maps and History.');
}finally{await browser.close();}
