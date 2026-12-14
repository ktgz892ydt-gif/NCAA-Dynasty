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
  await page.goto(base+'?season=2027&view=maps');
  const points=page.locator('#map-chart g[data-school]');
  await points.first().waitFor();
  assert.equal(await points.count(),138);
  const verifyLogos=async()=>{
    const tiles=await points.locator('.team-logo use').evaluateAll(es=>es.map(e=>[e.getAttribute('x'),e.getAttribute('y')].join(',')));
    assert.equal(new Set(tiles).size,138);
    await page.waitForFunction(()=>document.querySelector('.team-logo use')?.getBBox().width===768);
  };
  await verifyLogos();
  const team=page.locator('#map-team');
  await team.selectOption('Western Michigan');
  assert.match(await page.locator('#map-readout').textContent(),/234.2.*420.3/);
  assert.match(await page.locator('#map-chart').textContent(),/380.4.*387.7/);
  const x=page.locator('#map-x'),y=page.locator('#map-y');
  const yLabel=page.locator('.map-axis-y'),xLabel=page.locator('.map-axis-x');
  const checkAxes=async()=>{
    const plot=await page.locator('.map-viewport').boundingBox();
    const vertical=await yLabel.boundingBox(),horizontal=await xLabel.boundingBox();
    assert.ok(vertical.x>=0 && vertical.x+vertical.width<=plot.x && vertical.height>vertical.width);
    assert.ok(vertical.y>=plot.y && vertical.y+vertical.height<=plot.y+plot.height);
    assert.ok(horizontal.y>=plot.y+plot.height && horizontal.width>horizontal.height);
    for(const [axis,select] of [[yLabel,y],[xLabel,x]]){
      const metric=await axis.locator('strong').textContent();
      assert.ok((await select.locator('option:checked').textContent()).startsWith(metric));
      assert.ok(await axis.evaluate(e=>e.scrollHeight<=e.clientHeight+1 && e.scrollWidth<=e.clientWidth+1));
    }
  };
  assert.match(await yLabel.textContent(),/Yards gained.*380.4.*higher at the top/);
  const xpos=t=>page.locator('g[data-school="'+t+'"]').evaluate(e=>e.transform.baseVal.getItem(0).matrix.e);
  assert.ok(await xpos('Central Michigan')>await xpos('Western Michigan'));
  await page.locator('#map-direction').uncheck();
  assert.ok(await xpos('Central Michigan')<await xpos('Western Michigan'));
  await page.locator('#map-direction').check();
  for(const width of [320,390,768,1280]){
    await page.setViewportSize({width,height:1020});
    await page.waitForFunction(()=>Math.abs(document.querySelector('#map-chart svg').viewBox.baseVal.width-document.querySelector('.map-viewport').clientWidth)<1);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    await checkAxes();
    if(process.env.SCREENSHOT_DIR)await page.locator('#map-chart').screenshot({path:process.env.SCREENSHOT_DIR+'/axes-'+width+'.png',style:'.tabs{visibility:hidden}'});
    if(process.env.SCREENSHOT_DIR)await page.screenshot({path:process.env.SCREENSHOT_DIR+'/map-'+width+'.png',fullPage:true});
    await page.locator('#theme').click();
  }
  await page.setViewportSize({width:320,height:900});
  await y.selectOption('wapb');
  await checkAxes();
  await y.selectOption('yds');
  await page.setViewportSize({width:1280,height:1020});
  await page.locator('#map-zoom').selectOption('4');
  await team.selectOption('Miami University');
  await checkAxes();
  const selected=page.locator('g[data-school="Miami University"]');
  assert.ok(await selected.evaluate(node=>{
    const view=node.closest('.map-viewport').getBoundingClientRect(),point=node.querySelector('rect').getBoundingClientRect();
    return point.x>=view.x && point.right<=view.right && point.y>=view.y && point.bottom<=view.bottom;
  }));
  await page.locator('#map-zoom').selectOption('1');
  await page.locator('#map-swap').click();
  assert.equal(await x.inputValue(),'yds');
  assert.equal(await y.inputValue(),'ydsa');
  await checkAxes();
  assert.match(await yLabel.textContent(),/Yards allowed.*lower at the top/);
  await x.selectOption('penyds');
  assert.equal(await points.count(),136);
  await page.locator('#map-split').selectOption('median');
  assert.match(await page.locator('#map-chart').textContent(),/median/);
  await page.getByRole('tab',{name:'2026'}).click();
  await page.waitForURL('**season=2026**');
  await points.first().waitFor();
  assert.equal(await points.count(),138);
  await verifyLogos();
  assert.equal(await x.inputValue(),'pa');
  assert.equal(await y.inputValue(),'pf');
  await checkAxes();
  assert.equal(await x.locator('option[value=yds]').count(),0);
  await page.locator('[data-v="national"]').click();
  await page.locator('[data-v="maps"]').click();
  await x.selectOption('adjd');
  await y.selectOption('adjo');
  await page.getByRole('tab',{name:'2027'}).click();
  await page.waitForURL('**season=2027**');
  await points.first().waitFor();
  assert.equal(await x.inputValue(),'adjd');
  assert.equal(await y.inputValue(),'adjo');
  await page.locator('g[data-school="Central Michigan"] rect').click({force:true});
  assert.match(await page.locator('#map-readout').textContent(),/Central Michigan/);
  assert.deepEqual(errors,[]);
  console.log('Quad maps passed for both seasons, partial coverage, axis direction, median, swap, team selection, mobile and desktop.');
}finally{await browser.close();}
