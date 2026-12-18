// Run with Node 24+ from the repository root. No external network requests.
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import assert from 'node:assert/strict';
import {mock} from 'node:test';
import worker from '../cloudflare/worker.js';
import {pooled,preference} from '../assets/ask-metrics.js';
import {query} from '../assets/ask-data.js';
import {periodFor,lookupYears,retainFilters} from '../assets/ask-context.js';
const read=f=>JSON.parse(readFileSync(f));
const seasons=[2026,2027].map(year=>({season:read('data/seasons/'+year+'/season.json')}));
const last=seasons[1];
last.stats=read('data/seasons/2027/inputs/national-regular-stats.json');
const base={kind:'teams',teams:[],fields:['sos'],sort:'sos',direction:'desc',limit:5,filters:[],category:'',player:''};
const select=(changes,ds=[last])=>query({...base,...changes},ds)[0];
assert.equal(select({filters:[{field:'sos',op:'>',value:'@Western Michigan'},{field:'w',op:'<',value:'@WMU'}]}).matched,70);
assert.equal(select({kind:'players',category:'PASSING',sort:'YARDS',fields:['TD','INT'],filters:[
  {field:'YARDS',op:'>=',value:'3000'},{field:'INT',op:'<',value:'10'}]}).matched,18); // D.Mahan has no recorded interception total.
const defender={kind:'players',category:'DEFENSE',player:'J.Hayden',fields:['TAK'],sort:'TAK'};
assert.equal(select(defender,[seasons[0]]).rows[0].team,'Purdue (inferred)');
assert.equal(select({...defender,teams:['Purdue']},[seasons[0]]).matched,0);
assert.equal(select({...defender,player:'D.Moon',teams:['WMU']},[seasons[0]]).rows[0].team,'Western Michigan');
assert.equal(select({sort:'ydsPg',fields:['ydsPg']}).rows[0].ydsPg,526.5);
assert.equal(select({sort:'ydsPg',fields:['ydsPg']},[seasons[0]]).eligible,3);
assert.equal(select({teams:['CMU'],fields:['srsRank']},[seasons[0]]).rows[0].srsRank,62);
assert.equal(select({sort:'delta:w',fields:['w'],teams:['WMU']},seasons).rows[0].change,2);
assert.equal(select({kind:'games',teams:['Western'],fields:['wapb'],sort:'wapb'}).rows[0].opponent,'Pittsburgh');
assert.equal(select({kind:'games',teams:['Central','Western'],fields:['q1a'],sort:'wk'}).rows[0].q1a,'yes');
assert.equal(select({kind:'games',teams:['LSU'],sort:'wk',fields:['quad']}).matched,12);
assert.throws(()=>select({teams:['Unknown']}));assert.throws(()=>select({fields:['constructor']}));
const overall=changes=>query({...base,fields:['w','l'],sort:'w',...changes},seasons,{overall:true});
const records=overall({teams:['WMU']});
assert.deepEqual(records.map(r=>r.rows[0].record),['20-4','9-3','11-1']);
assert.equal(records[0].rows[0].winpct,83.3333);
assert.equal(overall({teams:['CMU','WMU'],limit:1})[0].rows[0].team,'Central Michigan');
// Exact query returned by the live planner for "Which team of the three has been the best so far?"
const comparison={sort:'delta:footrank',direction:'asc',teams:['Western Michigan','Eastern Michigan','Central Michigan'],
  fields:['w','l','footrank'],limit:5};
const [combined,first,second]=overall(comparison);
assert.deepEqual(combined.rows.map(r=>[r.team,r.record,r.avg_footrank,r.avg_foot]),[
  ['Central Michigan','21-3',27,1.1426],['Western Michigan','20-4',28,1.0288],['Eastern Michigan','8-16',108.5,-0.7744]]);
assert.deepEqual([first.year,second.year],['2026','2027']);
assert.equal(first.rows.find(r=>r.team==='Central Michigan').record,'10-2');
assert.equal(second.rows.find(r=>r.team==='Central Michigan').record,'11-1');
assert.equal(overall({...comparison,sort:'foot',direction:'desc',limit:1})[0].rows.length,3);
assert.equal(overall({sort:'foot',fields:['foot']})[0].sort,'avg_foot');
assert.deepEqual(query({...base,...comparison},seasons,{change:false}).map(r=>r.year),['2026','2027']);
assert.equal(query({...base,...comparison},seasons,{change:true})[0].rows[0].change,-34);
assert.equal(overall({sort:'pf',fields:['pf'],teams:['WMU']})[0].rows[0].pf,748);
assert.equal(overall({sort:'w',teams:['WMU'],fields:['ydsa']})[0].rows[0].record,'20-4');
assert.equal(overall({filters:[{field:'w',op:'>',value:'10'}]}).length,2);
assert.equal(overall({kind:'players',category:'PASSING',fields:['YARDS'],sort:'YARDS'}).length,2);
const forcedFumbles=overall({kind:'players',category:'DEFENSE',fields:['FFUMB'],sort:'FFUMB'});
assert.match(forcedFumbles[0].unavailable,/2026/);
assert.ok(forcedFumbles[1].matched>0);
const roads=select({kind:'games',teams:['WMU'],fields:['site','margin'],sort:'wk',limit:1,filters:[{field:'site',op:'=',value:'A'}]});
assert.equal(roads.rows.length,1);
assert.equal(roads.gameSummary.wins+roads.gameSummary.losses,roads.matched);
assert.ok(roads.matched>1);
const schedules=select({kind:'games',teams:['WMU','CMU','EMU'],matchups:'independent',fields:['ot'],sort:'wk'});
assert.equal(schedules.matched,36);
const rivalry=select({kind:'games',teams:['WMU','CMU','EMU'],matchups:'headToHead',fields:['site'],sort:'wk'});
const schools=new Set(Object.values(last.season.canon));
assert.equal(rivalry.matched,last.season.scoreboard.filter(g=>schools.has(g.a)&&schools.has(g.h)).length);
const additional=select({teams:['WMU'],fields:['d3pct','fgpct','av_kicker'],sort:'d3pct'});
assert.equal(additional.rows[0].d3pct,47.7876);
assert.equal(additional.rows[0].fgpct,66.6667);
const combinedFilter=overall({filterStage:'combined',filters:[{field:'w',op:'>=',value:'20'}],teams:['WMU','EMU','CMU']});
assert.equal(combinedFilter.length,1);
assert.deepEqual(combinedFilter[0].rows.map(r=>r.record),['21-3','20-4']);
const summary=select({kind:'players',category:'PASSING',fields:['YARDS'],sort:'YARDS',summarize:['YARDS'],limit:1});
assert.equal(summary.summary.YARDS.n,summary.matched);
assert.equal(summary.summary.YARDS.max,summary.rows[0].YARDS);
assert.equal(select({kind:'programs',teams:['CMU']}).rows[0].team,'Central Michigan');
assert.equal(select({kind:'leaders',category:'srs'}).rows[0].team,'Miami');
assert.equal(select({kind:'guide',fields:['coverage']}).methods.coverage.statistics,last.season.metadata.coverage.statistics);
assert.equal(select({kind:'games',matchups:'headToHead',teams:['WMU','EMU'],fields:[],sort:''}).matched,0);
assert.equal(select({kind:'games',matchups:'independent',teams:[],fields:['site'],sort:'wk'}).gameSummary.distinctGames,842);
// A small difference in opportunities reverses the order of WMU and EMU.
const [fourth]=overall({fields:['d4ca','d4aa','d4pcta'],sort:'d4pcta',sortIntent:'best'});
assert.deepEqual(fourth.rows.map(r=>[r.team,r.d4ca,r.d4aa,r.d4pcta]),[
  ['Eastern Michigan',12,31,38.7097],['Western Michigan',14,36,38.8889],['Central Michigan',19,45,42.2222]]);
assert.deepEqual([fourth.available,fourth.eligible,fourth.direction],[138,3,'asc']);
assert.equal(overall({fields:['d4pcta'],sort:'d4pcta',sortIntent:'literal',direction:'desc'})[0].rows[0].team,'Central Michigan');
assert.equal(overall({fields:['d4pcta'],sort:'d4pcta',sortIntent:'worst',direction:'asc'})[0].direction,'desc');
assert.throws(()=>overall({sort:'p2r',sortIntent:'best'}),/highest or lowest/);
assert.equal(overall({fields:['d4pcta'],sort:'d4pcta',filterStage:'combined',
  filters:[{field:'d4pcta',op:'<',value:'@WMU'}]})[0].matched,1);
const [allowed]=overall({fields:['sackstaken'],sort:'sackstaken',direction:'asc'});
assert.deepEqual([allowed.available,allowed.eligible,allowed.rows[0].sackstaken],[138,3,54]);
assert.equal(overall({fields:['sackstaken'],sort:'srs'})[0].recordedAmongMatches.sackstaken,3);
assert.equal(overall({fields:['ncaa'],sort:'ncaa',teams:['LSU']})[0].eligible,0);
assert.ok(!JSON.stringify(allowed).includes('components'));
assert.ok(!JSON.stringify(allowed).includes('allRows'));
const [passing]=overall({teams:['WMU'],fields:['ncaa','nfl','pcpct','pydsPg','sacktakenrate'],sort:'ncaa'});
const passer=passing.rows[0];
assert.equal(passer.ncaa,151.0876);
assert.equal(overall({sort:'d4pcta',fields:['d4pcta'],summarize:['d4pcta']})[0].summary.d4pcta.n,3);
assert.equal(select({kind:'leaders',category:'d4pct'}).rows[0].team,'LSU');
assert.equal(passer.nfl,99.1246);
assert.equal(passer.pcpct,65.4466);
assert.equal(passer.pydsPg,240.2917);
assert.equal(passer.sacktakenrate,9.6561);
assert.equal(pooled('mov',[{pf:20,pa:7,g:1},{pf:80,pa:33,g:3}]),15);
assert.equal(pooled('ppg',[{pf:20,g:1},{pf:80,g:3}]),25);
assert.equal(pooled('d3pct',[{d3c:0,d3a:0},{d3c:1,d3a:2}]),50);
assert.equal(pooled('d3pct',[{d3c:0,d3a:0}]),null);
assert.equal(pooled('d3pct',[{d3c:0,d3a:1},{d3a:2}]),null);
for(const m of last.season.statMeta)assert.equal(preference(m.key,last.season.statMeta),m.higherBetter);
console.log('Season queries and overall team records passed.');

// Conversation dates stay independent of the current dashboard and model guesses.
const calendar=['2026','2027','2028','2029'];
const previous={years:['2027']};
const resolve=(message,q={},prior=previous)=>lookupYears(message,periodFor(message,calendar,prior),q,prior);
for(const [message,expected] of [
  ['And the following season?','2028'],['How about the year after?','2028'],
  ['The year before?','2026'],['Go back to Eastern.','2027'],
  ['Do the same for Western.','2027'],['Their overall record that year?','2027'],
  ['What about this season?','2029'],['Now just 2026','2026']
])assert.deepEqual(resolve(message,{years:['2029']}),[expected]);
assert.deepEqual(resolve('What about the offense?',{usePreviousPeriod:true}),['2027']);
assert.deepEqual(resolve('Who leads in rushing?',{usePreviousPeriod:false,years:['2027']}),calendar);
assert.deepEqual(resolve('Do the same for all seasons',{usePreviousPeriod:true}),calendar);
assert.deepEqual(resolve('What about overall?',{usePreviousPeriod:true}),calendar);
assert.deepEqual(resolve('Who passed for 2027 yards?',{yearPhrase:'2027',years:['2027']}),calendar);
assert.deepEqual(resolve('Compare 2026 through 2028.'),calendar.slice(0,3));
assert.deepEqual(resolve('All seasons except 2026'),calendar.slice(1));
assert.deepEqual(resolve('Now compare 2026 to 2028',{yearPhrase:'2028'}),['2028']);
assert.throws(()=>resolve('The following season?',{},{years:['2029']}),/Available seasons/);
assert.throws(()=>resolve('Previous season?',{},{years:['2026']}),/Available seasons/);
assert.throws(()=>resolve('The next season?',{},{years:calendar}),/Which season/);
assert.throws(()=>resolve('That season?',{},null),/Which season/);
const priorGame={kind:'games',category:'',teams:['EMU'],filters:[{field:'margin',op:'<=',value:'8'}]};
const swap={...priorGame,teams:['WMU'],filters:[]};
const memory={lookups:[priorGame]};
assert.deepEqual(retainFilters('Do the same for Western.',swap,memory).filters,priorGame.filters);
assert.equal(retainFilters('Do the same for Western without a cutoff.',swap,memory),swap);
assert.equal(retainFilters('Do the same for Western.',swap,{lookups:[priorGame,priorGame]}),swap);
assert.deepEqual(retainFilters('Do the same for Western.',{...swap,kind:'teams'},memory).filters,[]);
console.log('Relative periods, continuations, resets and unavailable years passed.');

mock.timers.enable({apis:['Date'],now:Date.UTC(2026,11,31,23,59)});
const db=new DatabaseSync(':memory:');
db.exec('CREATE TABLE dynasty_calls (period TEXT PRIMARY KEY, n INTEGER NOT NULL)');
const env={OPENAI_API_KEY:'fake-key',CHAT_RATE:{limit:async()=>({success:true})},LIMITS:{
  prepare(sql){const s=db.prepare(sql);return {run:()=>s.run(),bind:(...args)=>({run:()=>({meta:s.run(...args)})})};}
}};
const origin='https://ktgz892ydt-gif.github.io';
const calls=[];
const request=(opts={})=>worker.fetch(new Request('https://worker.test/'+(opts.path??'plan'),{
  method:opts.method||'POST',headers:{Origin:opts.origin||origin,'Content-Type':'application/json',...opts.headers},
  body:opts.method?undefined:opts.raw??JSON.stringify(opts.payload||{question:'How did Western do?',selected:'2027'})
}),opts.env||env);
let verification,reportedUsage=321,modelTimesOut=false;
const verifiedTokens=new Set();
globalThis.fetch=async(url,init)=>{
  if(url==='https://challenges.cloudflare.com/turnstile/v0/siteverify'){
    assert.equal(init.body.get('secret'),'test-widget-secret');
    const token=init.body.get('response');
    const success=!verifiedTokens.has(token);
    verifiedTokens.add(token);
    return Response.json({success,hostname:'worker.test',action:'plan',...verification});
  }
  assert.equal(url,'https://api.openai.com/v1/responses');
  assert.equal(init.headers.Authorization,'Bearer '+env.OPENAI_API_KEY);
  assert.ok(!init.body.includes(env.OPENAI_API_KEY));
  assert.ok(!init.body.includes('test-widget-secret'));
  assert.ok(!init.body.includes('widget-proof'));
  const data=JSON.parse(init.body);calls.push(data);
  if(modelTimesOut)throw Error('Timeout');
  const text=data.text?JSON.stringify(base):'Answer';
  return Response.json({status:'completed',usage:{output_tokens:reportedUsage},output:[{type:'reasoning',summary:[]},{type:'message',content:[{type:'output_text',text}]}]});
};
for(const allowed of [origin,'https://worker.test']){
  const preflight=await request({method:'OPTIONS',origin:allowed});
  assert.equal(preflight.status,204);
  assert.equal(preflight.headers.get('Access-Control-Allow-Origin'),allowed);
}
assert.equal((await request({method:'GET',path:'data/missing.json'})).status,404);
assert.equal((await request({method:'GET',path:'plan'})).status,404);
assert.equal((await request({origin:'https://worker.test.invalid'})).status,403);
assert.equal((await request({env:{}})).status,503);
assert.equal((await request({env:{LIMITS:env.LIMITS}})).status,503);
assert.equal((await request({env:{OPENAI_API_KEY:'fake-key'}})).status,503);
assert.deepEqual(await (await request({method:'GET',path:'status'})).json(),{service:'Ask Dynasty',access:'public',queryVersion:2,release:'20261218-1',model:'gpt-6.2-sol',reasoningEffort:'medium',configured:true,sharedLimits:true,edgeLimits:true,botCheck:false});
assert.equal((await request({origin:'https://someone.example'})).status,403);
assert.equal((await request({payload:{question:'x'.repeat(501),selected:'2027'}})).status,400);
assert.equal(calls.length,0);
assert.deepEqual((await (await request()).json()).plan,base);
assert.equal((await (await request({path:'answer',payload:{question:'Test',facts:[select({})]}})).json()).answer,'Answer');
assert.equal(calls[0].store,false);assert.equal(calls[0].text.format.strict,true);
const flexible=await request({origin:'https://worker.test',payload:{question:'Compare WMU and CMU',selected:'all seasons',queryVersion:2}});
assert.equal(flexible.status,200);
const schema=calls.at(-1).text.format.schema.properties.queries;
assert.equal(schema.maxItems,4);
assert.ok(schema.items.required.includes('sortIntent'));
assert.ok(schema.items.required.includes('display'));
assert.ok(schema.items.required.includes('xField'));
assert.ok(schema.items.required.includes('yField'));
assert.ok(schema.items.required.includes('yearPhrase'));
assert.ok(schema.items.required.includes('usePreviousPeriod'));
assert.equal(schema.items.properties.usePreviousPeriod.type,'boolean');
assert.ok(schema.items.required.includes('filterStage'));
const answer=await request({origin:'https://worker.test',path:'answer',payload:{question:'Compare WMU and CMU',facts:[select({})],queryVersion:2}});
assert.equal((await answer.json()).answer,'Answer');
for(const call of calls){
  assert.equal(call.model,'gpt-6.2-sol');
  assert.equal(call.reasoning.effort,'medium');
  assert.equal(call.max_output_tokens,4096);
  assert.equal(call.store,false);
}
const iso=new Date().toISOString(), day=iso.slice(0,10),month=iso.slice(0,7);
const count=key=>db.prepare('SELECT n FROM dynasty_calls WHERE period=?').get(key)?.n||0;
const set=(key,n)=>db.prepare('INSERT OR REPLACE INTO dynasty_calls VALUES (?,?)').run(key,n);
const snapshot=()=>db.prepare('SELECT * FROM dynasty_calls ORDER BY period').all();
assert.equal(count(day),4);
assert.equal(count('output:'+month),4*321);
const guarded={...env,TURNSTILE_SITE_KEY:'public-widget',TURNSTILE_SECRET_KEY:'test-widget-secret'};
const withToken=token=>({env:guarded,origin:'https://worker.test',headers:{'X-Dynasty-Verification':token}});
for(const opts of [
  {env:{...env,CHAT_RATE:null}}, {env:{...env,TURNSTILE_SECRET_KEY:' '}}, {env:{...env,TURNSTILE_SITE_KEY:'public-widget'}},
  {env:{...env,TURNSTILE_SECRET_KEY:'test-widget-secret'}},
  {env:{...env,CHAT_RATE:{limit(){throw Error();}}}}, {env:{...env,LIMITS:{prepare(){throw Error();}}}}
])assert.equal((await request(opts)).status,503);
assert.equal((await request({env:{...env,CHAT_RATE:{limit:()=>({success:false})}}})).status,429);
assert.equal((await request({raw:'"'+ 'é'.repeat(6100) +'"'})).status,413);
assert.equal((await request({raw:'not json'})).status,400);
for(const path of ['plan','answer']){
  const res=await request({path,env:guarded,payload:{question:'Check',selected:'2027',facts:[]}});
  assert.equal(res.status,403);
  assert.equal((await res.json()).code,'verify');
}
verification={hostname:'unknown.example'};
assert.equal((await request(withToken('widget-proof-1'))).status,403);
verification={action:'answer'};
assert.equal((await request(withToken('widget-proof-2'))).status,403);
assert.equal(calls.length,4);
assert.equal(count(day),4);
verification={};
assert.equal((await request(withToken('widget-proof-3'))).status,200);
assert.equal((await request(withToken('widget-proof-3'))).status,403);
assert.equal(count(day),5);
const limits=[[iso.slice(0,16),6],[iso.slice(0,13),16],[day,32],[month,180],
  ['output:'+day,16384-4095],['output:'+month,98304-4095],['paused',1]];
for(const [key,limit] of limits){
  const earlier=count(key);
  set(key,limit);
  const before=snapshot();
  assert.equal((await request()).status,429,key);
  assert.deepEqual(snapshot(),before,key);
  set(key,earlier);
}
assert.equal(calls.length,5);
// One available slot shared by both routes and origins.
const lastSlot=await Promise.all([request(),request({origin:'https://worker.test',path:'answer',payload:{question:'Test',facts:[]}})]);
assert.deepEqual(lastSlot.map(r=>r.status).sort(),[200,429]);
assert.equal(count(day),6);
set(iso.slice(0,16),0);
reportedUsage=undefined;
const reserved=count('output:'+day);
assert.equal((await request()).status,200);
assert.equal(count('output:'+day),reserved+4096);
// Unknown provider usage stays charged to the reservation's original period.
mock.timers.tick(60000);
reportedUsage=100;
assert.equal((await request()).status,200);
assert.equal(count('2027-01'),1);
assert.equal(count('output:2027-01-01'),100);
assert.equal(count('output:'+day),reserved+4096);
modelTimesOut=true;
assert.equal((await request()).status,503);
assert.equal(count('output:2027-01-01'),100+4096);
modelTimesOut=false;
db.exec('DROP TABLE dynasty_calls');
const callsBeforeMissingTable=calls.length;
assert.equal((await request()).status,503);
assert.equal(calls.length,callsBeforeMissingTable);
mock.timers.reset();
console.log('Public routing, visitor checks, atomic shared caps, output budgets and spending pause passed.');
