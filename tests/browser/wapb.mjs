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
    const ratings=year==='2027'?['+1.515','-0.546','+1.764']:['+0.543','-1.003','+0.521'];
    const ranks=year==='2027'?[14,99,10]:[42,118,44];
    await page.locator('#statgroup').selectOption('Résumé');
    const resume=page.locator('#leadtable tbody tr:not(.sec)');
    assert.deepEqual((await resume.locator('td:first-child').allTextContents()).slice(0,4),['FOOT','WAPB','Quad 1A Record','Quad 1 Record']);
    for(const [index,expected] of [ratings,values].entries()){
      const cells=resume.nth(index).locator('td[data-team]');
      assert.deepEqual(await cells.evaluateAll(es=>es.map(e=>e.childNodes[0].textContent||e.querySelector('.best-value').textContent)),expected);
      assert.equal(await cells.locator('.rk').count(),3);
      if(index===0)assert.deepEqual(await cells.locator('.rk').evaluateAll(es=>es.map(e=>parseInt(e.textContent))),ranks);
      await resume.nth(index).locator('.measure-help').click();
      if(index===0)assert.match(await page.locator('#measure-summary').textContent(),/SRS.*WAPB/);
      else assert.match(await page.locator('#measure-title').textContent(),/Wins Above Playoff Bubble/);
      await page.keyboard.press('Escape');
    }
    for(const width of [320,390,550,768,915,1280]){
      await page.setViewportSize({width,height:900});
      await go('dynasty');
      const layout=await page.locator('#cards .card').first().evaluate(c=>{
        const pos=k=>c.querySelector('[data-metric="'+k+'"]').getBoundingClientRect();
        return pos('wapb').top>=pos('sor').bottom && pos('wapb').left===pos('sor').left;
      });
      assert.ok(layout,'WAPB under SOR at '+width);
      if(process.env.SCREENSHOT_DIR&&year==='2027')await page.locator('#cards .card').first().screenshot({path:process.env.SCREENSHOT_DIR+'/card-'+width+'.png'});
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
      if(process.env.SCREENSHOT_DIR&&year==='2027'){
        await page.locator('#leadtable').screenshot({path:process.env.SCREENSHOT_DIR+'/resume-'+width+'.png',style:'.tabs{visibility:hidden}'});
      }
      await go('sched');
      assert.ok(await page.locator('#bubble-note').isVisible());
      assert.ok(await page.evaluate(()=>document.querySelector('#bubble-note').getBoundingClientRect().top>=document.querySelector('#tabs').getBoundingClientRect().bottom));
      assert.match(await page.locator('#bubble-note').textContent(),/playoff bubble.*same location/);
      assert.match(await page.locator('.wapb-game').first().textContent(),/Bubble win %/);
      if(process.env.SCREENSHOT_DIR&&year==='2027'){
        await page.screenshot({path:process.env.SCREENSHOT_DIR+'/sched-'+width+'.png'});
      }
      assert.equal(await page.locator('.wapb-game').count(),36);
      const summaries=page.locator('#scheds .qsum');
      assert.equal(await summaries.count(),3);
      for(const summary of await summaries.all()){
        assert.deepEqual(await summary.locator('.qd').allTextContents(),['Q1A','Q1','Q2','Q3','Q4','FCS']);
        const records=await summary.locator('.qrec').allTextContents();
        assert.equal(records.length,6);
        assert.ok(records.includes('0-0'));
        assert.ok(await summary.evaluate(e=>e.scrollWidth<=e.clientWidth));
      }
      if(year==='2027'){
        assert.deepEqual(await summaries.last().locator('.qrec').allTextContents(),['1-0','2-0','0-0','4-1','5-0','0-0']);
      }
      const totals=await page.locator('#scheds .card').evaluateAll(cs=>cs.map(c=>[...c.querySelectorAll('.wapb-game')].at(-1).lastChild.lastChild.textContent));
      assert.deepEqual(totals,year==='2027'?['+0.649','-6.386','+0.393']:['-2.117','-7.199','-1.264']);
      assert.ok(await page.locator('.wapb-game').evaluateAll(es=>es.every(e=>e.scrollWidth<=e.clientWidth&&e.offsetHeight<=36)));
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
      if(process.env.SCREENSHOT_DIR&&year==='2027')await page.locator('#scheds .card').first().screenshot({path:process.env.SCREENSHOT_DIR+'/schedule-'+width+'.png'});
      await page.locator('#theme').click();
    }
    if(year==='2027')assert.match(await page.locator('.wapb-game').first().textContent(),/99.6%.*\+0.004/);
    await go('national');
    await page.getByRole('button',{name:'Sort by FOOT'}).click();
    const top=page.locator('#nattable tbody tr').first();
    assert.equal(await top.locator('td').first().textContent(),year==='2027'?'Miami':'LSU');
    assert.match(await top.textContent(),year==='2027'?/\+2.370#1/:/\+2.331#1/);
    await page.locator('#natpick').selectOption('foot');
    assert.equal(await page.locator('#nattop tbody tr').first().locator('td').last().textContent(),year==='2027'?'+2.370':'+2.331');
    const sort=page.getByRole('button',{name:'Sort by WAPB'});
    await sort.click();
    const records=page.locator('#nattable tbody tr');
    assert.equal(await records.first().locator('td').first().textContent(),leader);
    await sort.click();
    assert.match(await records.last().textContent(),/synthetic/);
    await page.locator('#natpick').selectOption('wapb');
    assert.equal(await page.locator('#nattop tbody tr').count(),10);
    assert.equal(await page.locator('#nattop tbody tr').first().locator('td').nth(1).textContent(),leader);
    await page.getByRole('button',{name:'Quadrant records',exact:true}).click();
    const data=JSON.parse(await readFile(new URL('../../data/seasons/'+year+'/season.json',import.meta.url),'utf8'));
    const teams=data.ratings.filter(r=>!r.syn).sort((a,b)=>a.footrank-b.footrank);
    assert.equal(await records.count(),138);
    assert.deepEqual(await records.evaluateAll(rs=>rs.map(row=>[...row.cells].slice(0,7).map(c=>c.textContent))),
      teams.map(r=>[r.t,r.q1a,r.quads.Q1,r.quads.Q2,r.quads.Q3,r.quads.Q4,r.quads.NF]));
    assert.deepEqual(await page.locator('#nattable th[data-quad] button').evaluateAll(es=>es.map(e=>e.ariaLabel)),
      ['Q1A','Q1','Q2','Q3','Q4','FCS'].map(label=>'Sort by '+label));
    for(const width of [1280,390,320]){
      await page.setViewportSize({width,height:1050});
      await page.evaluate(()=>window.scrollTo(0,0));
      const scroll=page.locator('#nat-scroll');
      await scroll.evaluate(e=>e.scrollTo(0,0));
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
      if(process.env.SCREENSHOT_DIR&&year==='2027'){
        await page.screenshot({path:process.env.SCREENSHOT_DIR+'/national-'+width+'.png'});
      }
      const name=records.first().locator('td').first();
      const left=(await name.boundingBox()).x;
      await scroll.evaluate(e=>e.scrollLeft=e.scrollWidth);
      assert.ok(Math.abs((await name.boundingBox()).x-left)<1);
      await scroll.evaluate(e=>e.scrollTo(0,0));
    }
    await page.setViewportSize({width:1280,height:900});
    await page.getByRole('button',{name:'Explain Quadrants'}).click();
    assert.match(await page.locator('#measure-detail').textContent(),/Quad 1A/);
    await page.keyboard.press('Escape');
    for(const [index,label] of ['Q1A','Q1','Q2','Q3','Q4','FCS'].entries()){
      for(const direction of [1,-1]){
        await page.getByRole('button',{name:'Sort by '+label,exact:true}).click();
        const pairs=await records.evaluateAll((rs,col)=>rs.map(r=>r.cells[col].textContent.split('-').map(Number)),index+1);
        assert.ok(pairs.slice(1).every(([w,l],i)=>direction*(pairs[i][0]-w||l-pairs[i][1])>=0));
      }
    }
    await page.locator('#natsearch').fill('Central Michigan');
    assert.equal(await records.count(),1);
    assert.equal(await records.first().locator('td').first().textContent(),'Central Michigan');
    await page.getByRole('button',{name:'Ratings',exact:true}).click();
    assert.equal(await records.count(),1);
    await page.locator('#natsearch').fill('');
    assert.equal(await records.count(),143);
    await go('h2h');
    await page.locator('#h2hpick').selectOption('foot');
    assert.ok((await page.locator('#bars').textContent()).includes(ratings[0]));
    await page.locator('#h2hpick').selectOption('wapb');
    assert.ok((await page.locator('#bars').textContent()).includes(values[0]));
    await go('maps');
    await page.locator('#map-x').selectOption('srs');
    await page.locator('#map-y').selectOption('wapb');
    await page.locator('#map-team').selectOption('Western Michigan');
    assert.equal(await page.locator('#map-chart [data-school]').count(),138);
    assert.ok((await readout.textContent()).includes(values[0]));
    await page.locator('#map-x').selectOption('foot');
    assert.ok((await readout.textContent()).includes(ratings[0]));
    await page.locator('#map-x').selectOption('footrank');
    assert.ok((await readout.textContent()).includes('#'+ranks[0]));
    await page.locator('#map-swap').click();
    assert.equal(await page.locator('#map-x').inputValue(),'wapb');
    assert.ok((await readout.textContent()).includes(values[0]));
  }
  await page.locator('#history-button').click();
  const history=page.locator('#history-panel .history-table');
  for(const i of [0,1]){
    const content=await history.nth(i).innerText();
    assert.match(content,/WAPB/);
    assert.match(content,/FOOT/);
    assert.match(content,/\+1.515/);
    assert.match(content,/-2.12/);
    assert.match(content,/\+0.65/);
  }
  assert.deepEqual(errors,[]);
  console.log('WAPB and all 138 national quadrant records passed in both seasons across Dynasty, Schedules, National, Head-to-Head, Quad Maps and History.');
}finally{await browser.close();}
