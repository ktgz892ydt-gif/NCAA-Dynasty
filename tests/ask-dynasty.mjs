// Run with Node 24+ from the repository root. No external network requests.
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import assert from 'node:assert/strict';
import worker from '../cloudflare/worker.js';
import {query} from '../assets/ask-data.js';
const read=f=>JSON.parse(readFileSync(f));
const seasons=[2026,2027].map(year=>({season:read('data/seasons/'+year+'/season.json')}));
const last=seasons[1];
last.stats=read('data/seasons/2027/inputs/national-regular-stats.json');
const base={kind:'teams',teams:[],fields:['sos'],sort:'sos',direction:'desc',limit:5,filters:[],category:'',player:''};
const select=(changes,ds=[last])=>query({...base,...changes},ds)[0];
assert.equal(select({filters:[{field:'sos',op:'>',value:'@Western Michigan'},{field:'w',op:'<',value:'@WMU'}]}).matched,70);
assert.equal(select({kind:'players',category:'PASSING',sort:'YARDS',fields:['TD','INT'],filters:[
  {field:'YARDS',op:'>=',value:'3000'},{field:'INT',op:'<',value:'10'}]}).matched,18); // D.Mahan has no recorded interception total.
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
console.log('Season queries and overall team records passed.');

const db=new DatabaseSync(':memory:');
const env={OPENAI_API_KEY:'fake-key',LIMITS:{
  prepare(sql){const s=db.prepare(sql);return {run:()=>s.run(),bind:(...args)=>({run:()=>({meta:s.run(...args)})})};}
}};
const origin='https://ktgz892ydt-gif.github.io';
const calls=[];
const request=(opts={})=>worker.fetch(new Request('https://worker.test/'+(opts.path??'plan'),{
  method:opts.method||'POST',headers:{Origin:opts.origin||origin,'Content-Type':'application/json'},
  body:opts.method?undefined:JSON.stringify(opts.payload||{question:'How did Western do?',selected:'2027'})
}),opts.env||env);
globalThis.fetch=async(url,init)=>{
  assert.equal(url,'https://api.openai.com/v1/responses');
  assert.equal(init.headers.Authorization,'Bearer '+env.OPENAI_API_KEY);
  assert.ok(!init.body.includes(env.OPENAI_API_KEY));
  const data=JSON.parse(init.body);calls.push(data);
  const text=data.text?JSON.stringify(base):'Answer';
  return Response.json({status:'completed',output:[{content:[{type:'output_text',text}]}]});
};
assert.equal((await request({method:'OPTIONS'})).status,204);
assert.equal((await request({env:{}})).status,503);
assert.equal((await request({env:{LIMITS:env.LIMITS}})).status,503);
assert.equal((await request({env:{OPENAI_API_KEY:'fake-key'}})).status,503);
assert.deepEqual(await (await request({method:'GET',path:''})).json(),{service:'Ask Dynasty',access:'public',configured:true,sharedLimits:true});
assert.equal((await request({origin:'https://someone.example'})).status,403);
assert.equal((await request({payload:{question:'x'.repeat(501),selected:'2027'}})).status,400);
assert.equal(calls.length,0);
assert.deepEqual((await (await request()).json()).plan,base);
assert.equal((await (await request({path:'answer',payload:{question:'Test',facts:[select({})]}})).json()).answer,'Answer');
assert.equal(calls[0].store,false);assert.equal(calls[0].text.format.strict,true);
db.exec('UPDATE dynasty_calls SET n=1800 WHERE length(period)=7');
assert.equal((await request()).status,429);
db.exec('UPDATE dynasty_calls SET n=90 WHERE length(period)=10');
db.exec('UPDATE dynasty_calls SET n=0 WHERE length(period)=7');
assert.equal((await request()).status,429);
assert.equal(calls.length,2);
console.log('Public Worker routing, response handling and usage counters passed.');
