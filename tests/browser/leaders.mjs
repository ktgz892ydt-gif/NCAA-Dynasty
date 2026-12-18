// Run against scripts/preview.py.
import assert from 'node:assert/strict';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const base=process.env.PREVIEW_URL||'http://127.0.0.1:8765/';
const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
try{
  const page=await browser.newPage({viewport:{width:1280,height:980}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'?season=2027&view=leaders');
  const pick=page.locator('#leadpick'), table=page.locator('#leadtbl');
  const sort=key=>table.getByRole('button',{name:'Sort by '+key,exact:true});
  const cells=column=>table.locator('tbody td:nth-child('+column+')').allTextContents();
  await pick.selectOption('PASSING');
  const names=await cells(2);
  assert.equal(names[0],'B.Underwood');
  assert.equal((await cells(3))[0],'LSU');
  assert.equal(await table.locator('th').count(),await table.locator('th button').count());
  for(const width of [1280,390,320]){
    await page.setViewportSize({width,height:980});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    if(process.env.SCREENSHOT_DIR){
      await page.locator('#v-leaders').screenshot({path:process.env.SCREENSHOT_DIR+'/leaders-'+width+'.png',style:'.tabs{visibility:hidden}'});
    }
    if(width===1280)await page.locator('#theme').click();
  }
  await sort('Player').click();
  assert.deepEqual(await cells(2),names.slice().sort((a,b)=>a.localeCompare(b,'en',{sensitivity:'base'})));
  await sort('original rank').click();
  assert.deepEqual(await cells(2),names);
  await sort('YARDS').click();
  for(const desc of [true,false]){
    const values=(await cells(9)).map(v=>Number(v.replaceAll(',','')));
    assert.deepEqual(values,values.slice().sort((a,b)=>desc?b-a:a-b));
    assert.equal(await table.locator('th[aria-sort]').getAttribute('aria-sort'),desc?'descending':'ascending');
    await page.keyboard.press('Enter');
  }
  await pick.selectOption('KICK RETURN');
  for(const desc of [false,true]){
    await sort('Team').click();
    const teams=await cells(3),known=teams.filter(t=>t!=='Unverified');
    assert.ok(known.length>200&&known.length<teams.length);
    assert.deepEqual(teams.slice(0,known.length),known.sort((a,b)=>(desc?-1:1)*a.localeCompare(b,'en',{sensitivity:'base'})));
  }
  for(let i=0;i<2;i++){
    await sort('KR').click();
    assert.equal((await cells(6)).at(-1),'—');
  }
  await pick.selectOption('TACKLES FOR LOSS');
  const ranks=await cells(1);
  assert.ok(new Set(ranks).size<ranks.length);
  await sort('Pos').click();
  await sort('Captured rank').click();
  assert.deepEqual(await cells(1),ranks);
  await pick.selectOption('SACKS');
  assert.equal(new URL(page.url()).searchParams.get('category'),'SACKS');
  await page.reload();
  await table.locator('tbody tr').first().waitFor();
  assert.equal(await pick.inputValue(),'SACKS');
  assert.match(await page.locator('#lead-note').innerText(),/defensive sacks/);
  const sacks=await cells(5);
  assert.equal(sacks.length,395);
  assert.deepEqual(sacks.slice(0,3),['9.5','8.5','6.5']);
  assert.deepEqual((await cells(2)).slice(0,3),['Q.Bird','W.Gerig','N.Patterson']);
  assert.deepEqual((await cells(3)).slice(0,3),['Central Michigan','Western Michigan','Eastern Michigan']);
  assert.deepEqual((await cells(1)).slice(3,7),['4','5','5','7']);
  await sort('SACK').click();
  assert.deepEqual(await cells(5),sacks.slice().reverse());
  await sort('Captured rank').click();
  assert.deepEqual(await cells(5),sacks);
  await page.getByRole('tab',{name:'2026'}).click();
  await page.waitForURL('**season=2026**');
  assert.equal(await pick.inputValue(),'SACKS');
  assert.equal((await cells(5)).length,400);
  assert.deepEqual((await cells(5)).slice(0,5),['5.5','5.5','5.5','5.5','4.5']);
  assert.deepEqual((await cells(1)).slice(0,5),['1','1','1','1','5']);
  for(const category of ['DEFENSE','TACKLES FOR LOSS','SACKS']){
    await pick.selectOption(category);
    assert.match(await page.locator('#lead-note').innerText(),/52 confirmed, 66 inferred, 282 unverified/);
    for(const [name,school,detail] of [['J.Hayden','Purdue','transfer'],['C.Willich','Iowa State','share colors']]){
      await table.getByRole('button',{name:'Why is '+school+' inferred for '+name+'?'}).click();
      assert.ok((await page.locator('#measure-detail').innerText()).includes(detail));
      await page.keyboard.press('Escape');
    }
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    for(const desc of [false,true]){
      await sort('Team').click();
      const teams=(await cells(3)).map(t=>t.replace(/ Inferred$/,''));
      assert.equal(teams.at(-1),'Unverified');
      assert.ok(teams.includes('Purdue')&&teams.includes('Western Michigan'));
      const known=teams.filter(t=>t!=='Unverified');
      assert.deepEqual(teams.slice(0,known.length),known.sort((a,b)=>(desc?-1:1)*a.localeCompare(b,'en',{sensitivity:'base'})));
    }
  }
  await pick.selectOption('RECEIVING');
  await sort('AIR YDS').click();
  assert.equal((await cells(3)).length,400);
  assert.ok(!(await cells(3)).includes('Unverified'));
  assert.deepEqual(errors,[]);
  console.log('Leader sorting, schools, missing values, ties and both seasons passed.');
}finally{await browser.close();}
