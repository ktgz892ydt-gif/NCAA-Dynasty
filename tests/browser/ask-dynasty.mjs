// Uses real published files, with the Worker and model simulated in the browser.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
// In preview mode only mock the two AI requests. Load the site from Wrangler.
const deployed=process.env.CLOUDFLARE_PREVIEW_URL;
const base=deployed||'https://ktgz892ydt-gif.github.io/NCAA-Dynasty/';
const worker=deployed?new URL(base).origin:'https://ask-dynasty.p64zwdpy7n.workers.dev';
const plan={kind:'teams',teams:[],category:'',fields:['sos','w'],limit:3,sort:'sos',direction:'desc',
  years:[],filters:[{field:'sos',op:'>',value:'@Western Michigan'},{field:'w',op:'<',value:'@Western Michigan'}]};
try{
  const page=await browser.newPage();
  page.setDefaultTimeout(5000);
  await page.emulateMedia({reducedMotion:'reduce'});
  let compoundAnswer,checkVisitors=true;
  const checkedRoutes=[];
  const errors=[],requests=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.origin==='https://challenges.cloudflare.com' && url.pathname.endsWith('/api.js')){
      return route.fulfill({contentType:'text/javascript',body:`
        window.turnstile={
          ready:fn=>fn(),
          render:(target,options)=>{
            document.querySelector(target).textContent='Checking';
            queueMicrotask(()=>options.callback('test-proof-'+options.action));
            return 'test-widget';
          },
          remove:()=>document.querySelector('#ask-verification').replaceChildren()
        };
      `});
    }
    if(url.origin===worker&&['/plan','/answer'].includes(url.pathname)){
      const headers={'Access-Control-Allow-Origin':new URL(base).origin,'Access-Control-Allow-Headers':'Content-Type, X-Dynasty-Verification'};
      if(req.method()==='OPTIONS')return route.fulfill({headers,status:204});
      assert.equal(req.headers().authorization,undefined);
      if(checkVisitors){
        if(!req.headers()['x-dynasty-verification']){
          return route.fulfill({status:403,headers,json:{code:'verify',sitekey:'test-widget'}});
        }
        assert.equal(req.headers()['x-dynasty-verification'],'test-proof-'+url.pathname.slice(1));
        checkedRoutes.push(url.pathname);
      }
      const body=req.postDataJSON();
      requests.push(body);
      if(url.pathname==='/plan')return route.fulfill({headers,json:{plan}});
      if(body.facts[0].gameSummary&&body.facts.some(f=>f.lookup===2&&f.rows?.[0]?.pyds)){
        const games=body.facts.filter(f=>f.lookup===1);
        const wins=games.reduce((n,f)=>n+f.gameSummary.wins,0);
        const losses=games.reduce((n,f)=>n+f.gameSummary.losses,0);
        const [wm,cm]=body.facts.find(f=>f.lookup===2).rows;
        const answer=`Western went ${wins}–${losses} on the road across 2026 and 2027. After splitting six road games in 2026, it won all seven in 2027.\n\nWestern also led Central by ${(wm.pyds-cm.pyds).toLocaleString('en-US')} passing yards over those two seasons, ${wm.pyds.toLocaleString('en-US')} to ${cm.pyds.toLocaleString('en-US')}.`;
        compoundAnswer=answer;
        return route.fulfill({headers,json:{answer}});
      }
      if(body.question==='Chart Western passing yards by year')return route.fulfill({headers,json:{answer:'Western passed for 2,922 yards in 2026 and 2,845 in 2027.'}});
      if(body.facts[0].sort==='d4pcta')return route.fulfill({headers,json:{answer:'Eastern allowed the lowest fourth-down conversion rate of the three teams with complete data across 2026 and 2027.'}});
      const n=body.facts[0].matched;
      return route.fulfill({headers,json:{answer:n+' teams in '+body.facts[0].year+' had a tougher schedule and fewer wins than Western Michigan.'}});
    }
    if(!url.href.startsWith(base))return route.abort();
    if(deployed)return route.continue();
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
  assert.equal(await page.locator('#ask-help').evaluate(el=>el.open),false);
  await page.locator('#ask-help summary').click();
  assert.match(await page.innerText('#ask-help'),/all published seasons/);
  await page.locator('#ask-help summary').click();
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
  assert.deepEqual(checkedRoutes,['/plan','/answer']);
  assert.equal(await page.locator('#ask-verification').textContent(),'');
  checkVisitors=false;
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
  // A tab switch does not clear the preceding 2026 comparison.
  assert.deepEqual(requests.at(-2).previous.years,['2026']);
  assert.deepEqual(factYears(),['2026']);
  assert.equal(requests.at(-1).selected,'2026');
  await page.locator('#ask-reset').click();
  assert.equal(await page.locator('.ask-reply').count(),0);
  assert.ok(await page.locator('#ask-input').evaluate(e=>e===document.activeElement));
  assert.equal(await page.locator('#ask-chat input[type=password]').count(),0);
  await send('Compare all seasons for Western.');
  assert.deepEqual(requests.at(-1).facts.map(f=>f.year),['2026','2027']);
  assert.deepEqual(requests.at(-2).history,[]);
  assert.equal(requests.at(-2).previous,undefined);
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
  await page.locator('#ask-reset').click();
  assert.equal(await page.innerText('#ask-brand'),'Powered by AlexGPT');
  await page.locator('#ask-expand').click();
  assert.equal(await page.locator('#ask-chat').evaluate(e=>e.clientWidth===window.innerWidth),true);
  await page.locator('#ask-expand').click();
  const teamPlan={...plan,teams:['WMU','CMU'],years:['2027'],sort:'pyds',direction:'desc',fields:['pyds'],mode:'overall',yearPhrase:'',filterStage:'season'};
  plan.queries=[
    {...teamPlan,kind:'games',teams:['WMU'],matchups:'independent',sort:'wk',fields:['site'],filters:[{field:'site',op:'=',value:'A'}]},
    teamPlan
  ];
  const compound='How did Western do on the road, and how did its passing compare with Central’s?';
  await page.emulateMedia({reducedMotion:'no-preference'});
  const preview=page.locator('.ask-typing');
  const skip=page.locator('#ask-skip');
  await page.fill('#ask-input',compound);
  await page.locator('#ask-input').press('Enter');
  await preview.waitFor();
  const first=await preview.textContent();
  assert.ok(first.length>0&&compoundAnswer.startsWith(first+' '));
  assert.equal(await preview.getAttribute('aria-hidden'),'true');
  assert.ok(await skip.isVisible());
  assert.equal(await page.locator('.ask-tools').count(),0);
  await page.waitForFunction(n=>document.querySelector('.ask-typing')?.textContent.length>n,first.length);
  await save('typing');
  await page.locator('.ask-reply').waitFor();
  assert.equal(await page.locator('.ask-reply').evaluate(el=>el.firstChild.data),compoundAnswer);
  assert.ok(await skip.isHidden());
  await page.emulateMedia({reducedMotion:'reduce'});
  const answer=requests.at(-1),planner=requests.at(-2);
  assert.equal(planner.queryVersion,2);
  assert.ok(planner.teamFields.Passing.patt);
  assert.equal(answer.facts.filter(f=>f.lookup===1&&f.gameSummary).length,2);
  assert.ok(answer.facts.find(f=>f.lookup===2).rows[0].pyds>0);
  assert.ok(answer.facts.every(f=>f.lookup));
  assert.equal(await page.locator('.ask-tools').count(),1);
  assert.match(await page.innerText('.ask-reply'),/10–3/);
  assert.match(await page.innerText('.ask-reply'),/1,912/);
  await page.mouse.move(0,0);
  if(process.env.SCREENSHOT_DIR)await page.locator('#ask-chat').screenshot({path:process.env.SCREENSHOT_DIR+'/dialog.png'});
  await page.locator('#ask-expand').click();
  await save('fullscreen');
  await page.locator('#ask-expand').click();
  await page.setViewportSize({width:390,height:844});
  await save('mobile-reply');
  await page.setViewportSize({width:1280,height:840});
  await page.getByRole('button',{name:'Edit question'}).click();
  assert.equal(await page.inputValue('#ask-input'),compound);
  await save('chat-expanded-answer');
  plan.queries=[{...teamPlan,yearPhrase:'2026',years:['2026']},{...teamPlan,yearPhrase:'2027',years:['2027']}];
  await send('Compare Western in 2026 to Central in 2027.');
  assert.deepEqual(factYears(),allYears);
  assert.equal(requests.at(-1).facts[0].lookup,1);
  assert.equal(requests.at(-1).facts[1].lookup,2);
  plan.queries=[];plan.clarification='Which player do you mean?';
  assert.match(await send('How was he?'),/Which player/);
  assert.ok(requests.at(-1).history.length>=2);
  // New planner responses drive local tables, charts, and shareable routes.
  const reply=page.locator('.ask-reply').last();
  const ask=async (message,query)=>{
    if(!await page.locator('#ask-chat').isVisible())await page.locator('#ask-open').click();
    if(await page.locator('#ask-reset').isVisible())await page.locator('#ask-reset').click();
    plan.queries=[{...teamPlan,teams:[],player:'',filters:[],years:[],mode:'overall',sortIntent:'literal',display:'auto',...query}];
    await send(message);
  };
  // Reproduce the two failed continuations from live chat. Use the browser's
  // actual query results, including the writer's input and the visible tables.
  const games={...teamPlan,kind:'games',matchups:'independent',sort:'wk',direction:'asc',limit:15,
    fields:['wk','opponent','pf','pa','result'],teams:['CMU'],mode:'seasons'};
  await ask('Compare the three teams in 2026.',{teams:['WMU','CMU','EMU'],fields:['record'],sort:''});
  const bestGame={...games,sort:'oppFoot',fields:[...games.fields,'oppFoot'],limit:1,
    years:['2027'],yearPhrase:'the following season'};
  plan.queries=['W','L'].map(value=>({...bestGame,direction:value==='W'?'asc':'desc',
    filters:[{field:'result',op:'=',value}]}));
  await send('How about the following season? Give me the best win and worst loss for your pick, using opponent FOOT rank.');
  assert.equal(requests.at(-2).selected,'2027');
  assert.deepEqual(factYears(),['2027','2027']);
  assert.deepEqual(requests.at(-1).facts.map(f=>f.rows[0].oppFoot),[14,54]);
  assert.equal(await reply.locator('table').count(),2);
  assert.match(await reply.locator('table').first().innerText(),/Western Michigan/);
  assert.match(await reply.locator('table').last().innerText(),/Michigan State/);
  assert.equal(await reply.locator('.ask-periods button').count(),0);
  assert.ok((await reply.locator('a').evaluateAll(links=>links.map(l=>l.href))).every(h=>h.includes('season=2027')));
  await reply.locator('summary').click();
  assert.doesNotMatch(await reply.locator('details').innerText(),/2026/);
  await page.setViewportSize({width:390,height:844});
  const margin={field:'margin',op:'<=',value:'8'};
  const close={...games,teams:['EMU'],filters:[margin],yearPhrase:'that year',years:['2027']};
  await ask('Was Eastern’s defense good in 2027?',{teams:['EMU'],fields:['adjd'],sort:''});
  plan.queries=[close];
  await send('How did they do in games decided by eight or fewer points that year?');
  assert.deepEqual(factYears(),['2027']);
  plan.queries=['WMU','EMU'].map(team=>({...close,teams:[team],filters:[],yearPhrase:'',usePreviousPeriod:true}));
  await send('Do the same for Western, then compare the two.');
  assert.deepEqual(requests.at(-2).previous.lookups[0].filters,[margin]);
  assert.deepEqual(requests.at(-2).previous.lookups[0].teams,['EMU']);
  assert.deepEqual(factYears(),['2027','2027']);
  assert.deepEqual(requests.at(-1).facts.map(f=>[f.gameSummary.wins,f.gameSummary.losses]),[[2,0],[2,7]]);
  assert.deepEqual(await reply.locator('h3').allTextContents(),['2027 · Western Michigan · Game results','2027 · Eastern Michigan · Game results']);
  // A stale, over-broad plan cannot override a continuing question.
  plan.queries=[{...teamPlan,teams:['EMU'],years:allYears,fields:['record'],sort:''},
    {...close,yearPhrase:'',years:allYears,filters:[margin,{field:'result',op:'=',value:'L'}]}];
  await send('Go back to Eastern. What if they had won all those close losses?');
  assert.deepEqual(factYears(),['2027','2027']);
  assert.equal(requests.at(-1).facts[0].rows[0].record,'4-8');
  assert.equal(requests.at(-1).facts[1].matched,7);
  assert.equal(await reply.locator('table').last().locator('tbody tr').count(),7);
  plan.queries=[{...teamPlan,teams:['EMU'],fields:['ppg'],sort:'',usePreviousPeriod:true}];
  await send('Was their scoring the problem?');
  assert.deepEqual(factYears(),['2027']);
  assert.equal(requests.at(-1).selected,'2027');
  assert.deepEqual(requests.at(-1).scope.years,['2027']);
  plan.queries=[{...close,yearPhrase:'',usePreviousPeriod:true,filters:[{...margin,value:'3'}]}];
  await send('What if we only count games decided by three points or less?');
  assert.deepEqual(factYears(),['2027']);
  assert.equal(requests.at(-1).facts[0].matched,3);
  assert.equal(await reply.locator('table tbody tr').count(),3);
  plan.queries=[{...teamPlan,teams:['CMU'],mode:'seasons',usePreviousPeriod:false}];
  await send('How many passing yards did Central have?');
  assert.deepEqual(factYears(),allYears);
  await ask('Who has the best fourth-down defense?',{sort:'d4pcta',fields:['d4pcta','d4ca','d4aa'],sortIntent:'best'});
  assert.ok(requests.at(-2).lowerBetter.includes('d4pcta'));
  assert.ok(requests.at(-2).neutral.includes('p2r'));
  assert.match(await page.innerText('.ask-scope'),/3 of 138 eligible/);
  assert.match(await reply.innerText(),/38.71%/);
  assert.equal(await reply.locator('tbody td').first().textContent(),'Eastern Michigan');
  const count=requests.length;
  await save('pooled-defense');
  await reply.getByRole('button',{name:'Sort by 4th down allowed %'}).click();
  assert.equal(await reply.locator('tbody td').first().textContent(),'Central Michigan');
  await reply.locator('select').selectOption('d4pcta');
  assert.equal(await reply.locator('.ask-bar').count(),3);
  assert.ok(await page.locator('#ask-scroll').evaluate(el=>el.scrollWidth<=el.clientWidth));
  await save('defense-chart');
  await reply.getByRole('button',{name:'2027'}).click();
  assert.equal(requests.length,count);
  await ask('Show Western’s Q1 games in 2027',{kind:'games',teams:['WMU'],fields:['quad'],sort:'wk',
    matchups:'independent',filters:[{field:'quad',op:'=',value:'Q1'}]});
  await reply.getByText(/View Q1 games/).click();
  await page.locator('#v-sched').waitFor();
  assert.equal(await page.locator('#scheds .gm').count(),2);
  assert.equal(await page.inputValue('#sched-quad'),'Q1');
  assert.equal(await page.inputValue('#sched-team'),'Western Michigan');
  await save('q1-games');
  await page.locator('#sched-clear').click();
  assert.equal(await page.locator('#scheds .gm').count(),36);
  await page.goBack();
  await page.waitForFunction(()=>document.querySelectorAll('#scheds .gm').length===2);
  // Both live plans returned five preview rows. The map uses the full season.
  const prompt='Plot adjusted defense on X and adjusted offense on Y in 2027.';
  const axes={fields:['adjd','adjo'],sort:'',limit:5,mode:'seasons'};
  const mapPlan={...axes,display:'map',xField:'adjd',yField:'adjo'};
  const startMaps=requests.length;
  const answerText=()=>reply.evaluate(el=>el.firstChild.data);
  for(const aligned of [true,false]){
    await ask(prompt,aligned?mapPlan:{...axes,display:undefined});
    const direction=aligned?'lower':'higher';
    const text=await answerText();
    assert.match(text,/2027 Quad Map shows all 138 FBS teams/);
    assert.ok(text.includes('Adjusted defense (X) has '+direction+' values to the right'));
    assert.match(text,/Adjusted offense \(Y\) has higher values at the top/);
    assert.match(await reply.locator('details').textContent(),/138 matches.*Previewing 5\./);
    assert.equal(await reply.locator('.ask-bar').count(),0);
    await reply.getByText(/Quad Map ↗/).click();
    await page.locator('#map-chart svg').waitFor();
    assert.equal(await page.isChecked('#map-direction'),aligned);
    assert.equal(await page.locator('#map-chart g[data-school]').count(),138);
    assert.ok((await page.innerText('.map-axis-x')).includes(direction+' to the right'));
    assert.match(await page.innerText('.map-axis-y'),/higher at the top/);
    if(aligned)await page.uncheck('#map-direction');
  }
  assert.equal(requests.length,startMaps+2);
  await page.reload();
  await page.locator('#map-chart svg').waitFor();
  assert.equal(await page.isChecked('#map-direction'),false);
  await page.check('#map-direction');
  await ask('Plot defense and offense in 2027 and explain the trend.',mapPlan);
  const fact=requests.at(-1).facts[0];
  assert.equal(fact.rows.length,5);
  assert.equal(fact.map.count,138);
  assert.equal(fact.map.valuesToRight,'lower');
  assert.equal(fact.map.valuesAtTop,'higher');
  await ask('Plot penalty yards per game and adjusted offense in 2027',{
    ...mapPlan,xField:'penypg',fields:['penypg','adjo']});
  assert.match(await answerText(),/136 of 138 FBS teams/);
  await reply.getByText(/Quad Map ↗/).click();
  await page.locator('#map-chart svg').waitFor();
  assert.equal(await page.locator('#map-chart g[data-school]').count(),136);
  await ask('Plot yards allowed per game and yards gained per game in 2027',{display:'map',xField:'ydsaPg',yField:'ydsPg',fields:['ydsaPg','ydsPg'],sort:'ydsPg'});
  await reply.getByRole('link',{name:/Quad Map/}).click();
  await page.locator('#map-chart svg').waitFor();
  assert.equal(await page.inputValue('#map-x'),'ydsa');
  assert.equal(await page.inputValue('#map-y'),'yds');
  await ask('Plot AdjD and AdjO for the three schools',{display:'map',xField:'adjd',yField:'adjo',fields:['adjd','adjo'],teams:['WMU','EMU','CMU'],sort:'adjo'});
  assert.match(await answerText(),/2026 Quad Map shows all 138[\s\S]*2027 Quad Map shows all 138/);
  await reply.getByRole('link',{name:/2026 Quad Map/}).click();
  await page.locator('#map-chart svg').waitFor();
  assert.equal(await page.inputValue('#map-x'),'adjd');
  assert.equal(await page.inputValue('#map-y'),'adjo');
  assert.equal(await page.inputValue('#map-team'),'Western Michigan');
  await ask('Who had a tougher schedule and fewer wins than Western in 2027?',{sort:'sos',fields:['sos','w'],filters:[
    {field:'sos',op:'>',value:'@WMU'},{field:'w',op:'<',value:'@WMU'}]});
  await reply.locator('.ask-more').click();
  assert.equal(await reply.locator('tbody tr').count(),30);
  await reply.getByText(/National ratings/).click();
  await page.locator('#nattable tbody').waitFor();
  assert.equal(await page.locator('#nattable tbody tr').count(),70);
  await ask('Rank 2027 passers with 3000 yards and fewer than ten interceptions',{kind:'players',category:'PASSING',
    fields:['YARDS','INT'],sort:'YARDS',filters:[{field:'YARDS',op:'>=',value:'3000'},{field:'INT',op:'<',value:'10'}]});
  await reply.getByText(/Player leaders/).click();
  await page.locator('#leadtbl tbody').waitFor();
  assert.equal(await page.locator('#leadtbl tbody tr').count(),18);
  await ask('Chart Western passing yards by year',{teams:['WMU'],mode:'seasons',display:'bar',yField:'pyds'});
  assert.deepEqual(factYears(),allYears);
  assert.equal(await reply.locator('.ask-bar').count(),2);
  await save('year-chart');
  await ask('Who led the nation in passing yards in 2027?',{kind:'leaders',category:'pyds',fields:[],sort:''});
  await reply.getByText(/National top 10/).click();
  await page.locator('#natpick').waitFor();
  assert.equal(await page.inputValue('#natpick'),'pyds');
  await page.locator('#ask-open').click();
  plan.queries=[];
  await page.setViewportSize({width:320,height:568});
  const startReply=async()=>{
    await page.fill('#ask-input','Tell me more');
    await page.locator('#ask-input').press('Enter');
    await preview.waitFor();
  };
  plan.clarification='One two three four five.\n\n'.repeat(40).trim();
  await page.locator('#ask-reset').click();
  await send('Reduced motion');
  assert.ok(await skip.isHidden());
  await page.emulateMedia({reducedMotion:'no-preference'});
  await startReply();
  await save('typing-mobile');
  assert.ok(await page.locator('#ask-chat header').evaluate(el=>el.scrollWidth<=el.clientWidth));
  await skip.click();
  assert.equal(await page.locator('.ask-reply').last().evaluate(el=>el.firstChild.data),plan.clarification);
  await startReply();
  await page.locator('#ask-close').click();
  await page.locator('#ask-open').click();
  assert.ok(await preview.isHidden());
  assert.equal(await page.locator('.ask-reply').count(),3);
  await startReply();
  await page.locator('#ask-reset').click();
  assert.ok(await skip.isHidden());
  assert.equal(await page.locator('#ask-log').textContent(),'');
  await page.route(worker+'/plan',async route=>{
    if(route.request().method()==='OPTIONS')return route.fallback();
    await new Promise(resolve=>setTimeout(resolve,400));await route.abort();
  });
  await page.fill('#ask-input','Stop this question');
  await page.locator('#ask-send').click();
  await page.locator('#ask-stop').click();
  await page.getByText(/Stopped. Edit/).waitFor();
  assert.equal(await page.inputValue('#ask-input'),'Stop this question');
  assert.equal(await page.locator('#ask-send').isEnabled(),true);
  assert.deepEqual(errors,[]);
  console.log('Ask Dynasty compact start, overall records, year selection, comparisons, word reveal, skip, reduced motion, reset and mobile passed.');
}finally{await browser.close();}
