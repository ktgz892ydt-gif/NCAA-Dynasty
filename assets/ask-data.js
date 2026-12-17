// All arithmetic runs against published season files. Model output is data only.
import {isPooled,pooled,resolveOrder} from './ask-metrics.js?v=20261216-2';
const normal=s=>String(s).toLowerCase().replace(/[^a-z0-9]+/g,'');
const round=n=>typeof n==='number'?Number(n.toFixed(4)):n;
const per=(n,g)=>Number.isFinite(n)&&g>0?n/g:null;
const checks={'>':(a,b)=>a>b,'<':(a,b)=>a<b,'>=':(a,b)=>a>=b,'<=':(a,b)=>a<=b,'=':(a,b)=>a===b,'!=':(a,b)=>a!==b};
const terms={
  SRS:'Strength after opponent and home field adjustment, in points relative to average.',
  SOS:'Average opponent SRS per game, including FCS buckets. Higher means harder.',
  SOR:'Rank by how unlikely a benchmark team with the average top 25 SRS is to match or exceed these wins on this schedule.',
  MOV:'Average scoring margin including losses.',
  WAPB:'Actual wins minus the sum of bubble win probabilities on the same schedule. Bubble strength is mean SRS of FBS ranks 10 to 14. Bubble % accounts for site.',
  FOOT:'Equal average of standardized SRS and WAPB within each season. Higher is better. Rank 1 is best.',
  AdjO:'Points scored against an average defense on neutral ground.',AdjD:'Points allowed against an average offense on neutral ground.',
  Pythagorean:'Expected wins from scoring totals.',Explosiveness:'Combines yards per play and points per estimated drive.',
  BallControl:'Combines possession share, first downs per play and giveaways per play.',
  AV:'Team performance creates pools allocated by player production and participation. Position pools differ from individual values.',
  Q1A:'Subset of Q1 based on opponent FOOT rank and game site. NF means non-FBS.'
};
function teamRows(d,stats){
  const short=new Map(Object.entries(d.canon).map(([s,t])=>[t,s]));
  const rows=d.ratings.filter(r=>!r.syn&&r.g>0).map(r=>{
    const v=d.values[short.get(r.t)]||{},s=stats[r.t]||{};
    const row={team:r.t,record:r.w+'-'+r.l,winpct:100*r.w/r.g,ppg:per(r.pf,r.g),papg:per(r.pa,r.g)};
    for(const k of 'w l g pf pa mov sos srs sor adjo adjd adjem elo bt g2 wapb wapbRank foot footrank'.split(' ')) row[k]=r[k];
    // The stored adjusted margin is full-precision SRS (see update_efficiency.py).
    row.srs=r.adjem??r.srs;
    row.mov=(r.pf-r.pa)/r.g;
    for(const k of 'pyth bci explo p2r ypp ncaa nfl tfl confchamp bowl cfp av_qb1 av_team_off av_team_def'.split(' ')) row[k]=v[k]?.v;
    for(const k of 'pyds pydsa ryds rydsa ydsa ptd rtd sacks fd pen penyds take give'.split(' ')) row[k]=s[k]??v[k]?.v;
    row.todiff=s.take!=null&&s.give!=null?s.take-s.give:v.todiff?.v;
    row.yds=s.yds??(row.pyds!=null&&row.ryds!=null?row.pyds+row.ryds:null);
    for(const k of ['yds','ydsa','pyds','pydsa','ryds','rydsa'])row[k+'Pg']=per(row[k],s.games??r.g);
    for(const k of ['q1a','q1','q2','q3','q4','qnf']){
      row[k]=k==='q1a'?r.q1a:r.quads?.[k==='qnf'?'NF':k.toUpperCase()];
      const parts=row[k]?.split('-').map(Number);
      row[k+'W']=parts?.[0];row[k+'L']=parts?.[1];
    }
    for(const k of ['d3c','d3a','d4c','d4a','rza','rzaa','pint','dint','fumrec','twoMade','twoAtt','rztd','rzfg','rztda','rzfga','fumlost']){
      row[k]=s[k]??v[k]?.v;
    }
    for(const down of ['d3','d4']){
      const rate=per(row[down+'c'],row[down+'a']);
      if(rate!=null)row[down+'pct']=row[down+'rate']=rate*100;
    }
    row.statGames=s.games??r.g;
    row.pts=row.pts2=r.pf;
    row.ptsa=row.ptsa2=r.pa;
    row.sacks_d=row.sacks;row.dint2=row.dint;row.fd_so=row.fd;
    row.penypg=per(row.penyds,r.g);
    row.p2r=per(row.pyds,row.ryds);
    row.oeff=per(100*r.pf,row.yds);row.deff=per(100*r.pa,row.ydsa);
    if(Number.isFinite(s.rztd)&&Number.isFinite(s.rzfg))row.rzs=s.rztd+s.rzfg;
    if(Number.isFinite(s.rztda)&&Number.isFinite(s.rzfga))row.rzsa=s.rztda+s.rzfga;
    for(const [made,attempts,key] of [['rzs','rza','rzpct'],['rzsa','rzaa','rzpcta']]){
      const rate=per(row[made],row[attempts]);
      if(rate!=null)row[key]=rate*100;
    }
    row.rzrate=row.rzpct;
    // Derive additional fields from published dashboard metadata, including sparse stats.
    for(const {key,fmt} of d.statMeta){
      if(row[key]!=null)continue;
      const value=v[key]?.v;
      row[key]=fmt==='pct'&&Number.isFinite(value)?100*value:value;
    }
    // Earlier seasons publish components rather than a separate national file.
    row.top=s.top??(Number.isFinite(row.toppg)?row.toppg*r.g:null);
    row.dplays=s.dplays??(Number.isFinite(row.patta)&&Number.isFinite(row.cara)?row.patta+row.cara:null);
    if(row.take==null&&Number.isFinite(row.dint)&&Number.isFinite(row.fumrec))row.take=row.dint+row.fumrec;
    if(row.give==null&&Number.isFinite(row.take)&&Number.isFinite(row.todiff))row.give=row.take-row.todiff;
    return row;
  });
  for(const field of ['srs','sos','mov','adjo','adjd']){
    const eligible=rows.filter(r=>Number.isFinite(r[field]));
    const sign=field==='adjd'?-1:1;
    for(const row of rows){
      const published=d.values[short.get(row.team)]?.[field]?.rank;
      row[field+'Rank']=published??(Number.isFinite(row[field])?
        1+eligible.filter(other=>sign*(other[field]-row[field])>0).length:null);
    }
  }
  return rows;
}

function games(d,team,ratings){
  if(!team)throw Error('Which team’s schedule should I check?');
  const short=Object.keys(d.canon).find(k=>d.canon[k]===team);
  const schedule=short?d.schedules[short]:d.scoreboard.filter(g=>g.a===team||g.h===team).map(g=>{
    const home=g.h===team,opp=home?g.a:g.h,site=g.n?'N':home?'H':'A';
    const rank=ratings.get(opp)?.footrank,cut=d.quadMethod?.cut_points?.[site];
    const quad=!rank?'NF':!cut?null:rank<=cut.q1_max?'Q1':rank<=cut.q2_max?'Q2':rank<=cut.q3_max?'Q3':'Q4';
    return {wk:g.wk,opp,site,ot:g.ot,pf:home?g.hs:g.as,pa:home?g.as:g.hs,oppFoot:rank,quad,
      q1a:!!rank&&rank<=d.quadMethod?.elite_cut_points?.[site]?.q1a_max};
  });
  return schedule.map(g=>({team,opponent:g.opp,site:g.site,wk:g.wk,pf:g.pf,pa:g.pa,mov:g.pf-g.pa,
    margin:Math.abs(g.pf-g.pa),oppSrs:g.oppSrs??ratings.get(g.opp)?.srs,ot:g.ot==null?null:g.ot?'yes':'no',
    result:g.pf>g.pa?'W':g.pf<g.pa?'L':'T',quad:g.quad,q1a:g.q1a?'yes':'no',oppFoot:g.oppFoot,
    bubblePct:g.bubbleWinProb==null?null:g.bubbleWinProb*100,wapb:g.wapb}));
}

class MissingSeasonData extends Error {}

function select(d,p,stats,combined,combine){
  const year=String(d.season);
  if(p.kind==='guide'){
    const topics={coverage:d.metadata.coverage,foot:d.footMethod,sos:d.sosMethod,wapb:d.wapbMethod,
      sor:{method:d.sorMethod?.method,benchmark:d.sorMethod?.benchmark,assumptions:d.sorMethod?.assumptions},
      quad:d.quadMethod,efficiency:d.effMethod,av:{status:d.avNotes?.status,inputs:d.avNotes?.inputs}};
    const methods=Object.fromEntries(p.fields.map(normal).filter(k=>Object.hasOwn(topics,k)).map(k=>[k,topics[k]]));
    return {year,terms,methods,cutoffs:d.quadMethod?.cut_points,elite:d.quadMethod?.elite_cut_points};
  }
  const aliases=new Map(d.ratings.map(r=>[normal(r.t),r.t]));
  for(const t of d.teamConfig)for(const a of [t.short,t.id,t.name.split(' ')[0]])aliases.set(normal(a),t.canonical);
  function school(s){
    const t=aliases.get(normal(s));
    if(!t)throw Error('I could not match that school. Try its full name.');
    return t;
  }
  const teams=[...new Set(p.teams.map(school))];
  if(p.kind==='programs'||p.kind==='leaders'){
    const programs=p.kind==='programs';
    let rows,scope,coverage;
    if(programs){
      scope='Published program summaries and recorded personnel';
      rows=d.teamConfig.map(t=>({team:t.canonical,summary:d.summaries?.find(r=>r.teamId===t.id)?.text,
        quarterbacks:d.qbRoom?.[t.short]?.join(', '),kicker:d.specialists?.[t.short]?.K,punter:d.specialists?.[t.short]?.P,
        bowl:d.values[t.short]?.bowl?.v,confchamp:d.values[t.short]?.confchamp?.v,cfp:d.values[t.short]?.cfp?.v}));
    }else{
      const key=Object.keys(d.nationalLeaders||{}).find(k=>normal(k)===normal(p.category));
      if(!key)throw new MissingSeasonData('No published team leaderboard for '+p.category+' in '+year+'.');
      const meta=d.statMeta.find(m=>m.key===key);
      scope='Published national leaders only · '+(meta?.pick||key);
      coverage=d.nationalStatCoverage?.[key];
      if(coverage)scope+=' · '+coverage.teams+' of '+coverage.field+' teams covered';
      const list=d.nationalLeaders[key];
      rows=list.map(r=>({team:r.t,rank:r.rank??(1+list.findIndex(other=>other.v===r.v)),value:meta?.fmt==='pct'&&Number.isFinite(r.v)?r.v*100:r.v}));
    }
    if(teams.length)rows=rows.filter(r=>teams.includes(r.team));
    return {year,scope,teams,rows,available:rows.length,eligible:rows.length,filters:[],sort:null};
  }
  const players=p.kind==='players',schedule=p.kind==='games';
  const category=p.category.toUpperCase(),block=players&&d.playerLeaders[category];
  let rows,base,scope;
  if(players){
    if(!block?.rows)throw new MissingSeasonData('That player category is unavailable for '+year+'.');
    rows=block.rows.map((r,i)=>({capturedRank:i+1,name:r.name,team:r.team,pos:r.pos,estimated:!!r.estimate,...r.values}));
    base=['name','team','pos','estimated','capturedRank'];
    scope=category+' · captured players only. '+rows.filter(r=>!r.team).length+' rows lack confirmed schools.';
    if(block.rows.some(r=>r.teamInference))scope+=' Team filters include confirmed schools only. Schools marked as inferred are tentative.';
    if(year==='2027'&&['BLOCKING','KICK RETURN'].includes(category))scope+=' Possible transcription errors or duplicates.';
  }else if(schedule){
    const ratings=new Map(d.ratings.map(r=>[r.t,r]));
    const h2h=p.matchups==='headToHead'||(!p.matchups&&teams.length===2);
    if(h2h&&teams.length<2)throw Error('Which teams should I compare head-to-head?');
    const focus=teams.length?teams:d.ratings.filter(r=>!r.syn).map(r=>r.t);
    // A game has two perspectives. Keep one for a head-to-head series.
    rows=focus.flatMap((team,i)=>games(d,team,ratings).filter(g=>!h2h||focus.indexOf(g.opponent)>i));
    if(h2h&&!rows.length)return {year,scope:'No regular-season meeting',teams,rows,available:0,eligible:0,filters:[],sort:null};
    base=['team','opponent','wk','site','pf','pa','result'];
    scope=h2h?'Head-to-head games':focus.length>1?'Team games (one row per team perspective)':'Schedules';
  }else if(p.kind==='teams'){
    rows=teamRows(d,stats);base=['team','record'];scope='FBS teams';
  }else throw Error('Try a team, schedule or player question.');
  if(!rows.length)throw new MissingSeasonData('No recorded rows for that category in '+year+'.');
  const keys=new Map([...new Set(rows.flatMap(row=>Object.keys(row)))].map(k=>[k.replace(/\s/g,'').toLowerCase(),k]));
  const field=s=>{
    const k=keys.get(s.replace(/\s/g,'').toLowerCase());
    if(!k)throw new MissingSeasonData('That statistic isn’t available in this view for '+year+'. Try a different measure.');
    return k;
  };
  const sort=p.sort?field(p.sort.replace(/^delta:/,'')):null;
  const filters=(combined?[]:p.filters).map(({field:key,op,value})=>{
    const k=field(key);
    if(!Object.hasOwn(checks,op))throw Error('Try a simpler comparison.');
    const ref=value.startsWith('@')?school(value.slice(1)):null;
    const v=ref?rows.find(r=>r.team===ref)?.[k]:value;
    if(v==null||(ref&&p.kind!=='teams'))throw new MissingSeasonData('The comparison value is missing for '+year+'.');
    return {k,op,v,ref};
  });
  const fields=[...new Set([...base,...p.fields.map(field),sort,...p.filters.map(f=>field(f.field))].filter(Boolean))];
  if(p.kind==='teams'&&!teams.length){
    const partial=fields.filter(k=>rows.some(r=>r[k]==null));
    if(partial.length)scope+=' · partial coverage for '+partial.join(', ');
  }
  const restricted=rows.filter(r=>schedule||
    (!teams.length||teams.includes(r.team))&&(!players||normal(r.name).includes(normal(p.player||''))));
  const eligible=restricted.filter(r=>combined||(!sort||r[sort]!=null)&&filters.every(f=>r[f.k]!=null));
  const matched=eligible.filter(r=>filters.every(({k,v,op})=>{
    const a=r[k];
    if(typeof a==='number')return String(v).trim()!==''&&Number.isFinite(Number(v))&&checks[op](a,Number(v));
    return checks[op](String(a).toLowerCase(),String(v).toLowerCase());
  }));
  if(!combine&&!eligible.length && restricted.length)throw new MissingSeasonData('No recorded values for that comparison in '+year+'.');
  const projected=matched.map(r=>Object.fromEntries(fields.map(k=>[k,r[k]??null])));
  // Label tentative schools for display only after all school filters have run.
  if(players)for(const row of projected){
    const inference=block.rows[row.capturedRank-1].teamInference;
    if(inference)row.team=inference.school+' (inferred)';
  }
  const result={year,scope,teams,fields,sort,direction:p.direction,filters,available:restricted.length,eligible:eligible.length,rows:projected};
  // Raw components stay local even when the requested output is just one rate.
  if(combine)Object.defineProperty(result,'components',{value:restricted,configurable:true});
  if(p.summarize?.length&&!combined){
    result.summary=summarize(matched,p.summarize.slice(0,8).map(field));
  }
  if(schedule){
    result.gameSummary=gameSummary(matched);
    result.gameSummary.distinctGames=new Set(matched.map(g=>JSON.stringify([g.wk,...[g.team,g.opponent].sort()]))).size;
  }
  return result;
}

function summarize(rows,keys){
  const summary={};
  for(const k of keys){
    const values=rows.map(r=>r[k]).filter(Number.isFinite).sort((a,b)=>a-b);
    const n=values.length,sum=values.reduce((a,b)=>a+b,0);
    summary[k]=n?{n,sum:round(sum),mean:round(sum/n),min:round(values[0]),max:round(values.at(-1)),
      median:round((values[Math.floor((n-1)/2)]+values[Math.floor(n/2)])/2)}:{n:0};
  }
  return summary;
}

function gameSummary(rows){
  const summary={wins:0,losses:0,ties:0,pointsFor:0,pointsAgainst:0};
  const byTeam=new Map();
  for(const r of rows){
    const outcome=r.result==='W'?'wins':r.result==='L'?'losses':'ties';
    summary[outcome]++;summary.pointsFor+=r.pf;summary.pointsAgainst+=r.pa;
    if(!byTeam.has(r.team))byTeam.set(r.team,{team:r.team,wins:0,losses:0,ties:0});
    byTeam.get(r.team)[outcome]++;
  }
  if(byTeam.size>1&&byTeam.size<=15)summary.byTeam=[...byTeam.values()];
  return summary;
}

// Combine team records and requested metrics before applying any row limit.
// FOOT is standardized within each season. Average its scores, never sum ranks.
const totals=new Set('q1aW q1aL q1W q1L q2W q2L q3W q3L q4W q4L qnfW qnfL sacks_d twoMade twoAtt rztd rzfg rztda rzfga fumlost sackstaken pf pa yds ydsa pyds pydsa ryds rydsa ptd rtd sacks fd pen penyds take give todiff tfl'.split(' '));
const means=new Set('foot footrank srs sos sor mov wapb wapbRank adjo adjd adjem elo bt g2 srsRank sosRank movRank adjoRank adjdRank'.split(' '));
function overallTeams(results,plan,metadata){
  const counts=new Set(totals),averages=new Set(means);
  for(const {key,fmt} of metadata){
    if(isPooled(key))continue;
    if(fmt==='int')counts.add(key);
    else if(!['record','text'].includes(fmt)&&!counts.has(key)&&key!=='winpct')averages.add(key);
  }
  function overallKey(k){
    if(k==='record')return 'winpct';
    if(isPooled(k))return k;
    if(averages.has(k))return 'avg_'+k;
    if(counts.has(k)||['w','l','g','winpct'].includes(k))return k;
    return null;
  }
  const first=results[0], groups=new Map();
  if(first.sort&&!overallKey(first.sort))return null;
  for(const {components} of results)for(const row of components){
    if(!groups.has(row.team))groups.set(row.team,[]);
    groups.get(row.team).push(row);
  }
  const rows=[];
  for(const [team,entries] of groups){
    const row={team,seasons:entries.length,w:0,l:0};
    for(const entry of entries){
      const [w,l]=entry.record.split('-').map(Number);
      row.w+=w;row.l+=l;
    }
    row.record=row.w+'-'+row.l;
    row.g=row.w+row.l;
    row.winpct=per(row.w,row.g)*100;
    if(entries.length!==results.length)continue;
    for(const field of first.fields){
      if(isPooled(field)){
        row[field]=pooled(field,entries);
        continue;
      }
      if(/^q(?:1a|[1-4]|nf)$/.test(field)&&entries.every(e=>/^\d+-\d+$/.test(e[field]))){
        row[field]=[0,1].map(i=>entries.reduce((n,e)=>n+Number(e[field].split('-')[i]),0)).join('-');
        continue;
      }
      if(!averages.has(field)&&!counts.has(field))continue;
      const values=entries.map(e=>e[field]);
      if(!values.every(Number.isFinite)){row[overallKey(field)]=null;continue;}
      const sum=values.reduce((a,b)=>a+b,0);
      row[overallKey(field)]=averages.has(field)?sum/values.length:sum;
    }
    rows.push(row);
  }
  const sort=overallKey(first.sort);
  const filters=plan.filterStage==='combined'?plan.filters.map(({field,op,value})=>{
    const k=overallKey(first.fields.find(f=>normal(f)===normal(field)));
    if(!k||!Object.hasOwn(checks,op))throw Error('That filter needs a season-level comparison.');
    const ref=value.startsWith('@')?value.slice(1):null;
    const alias=plan.aliases?.get(normal(ref||''));
    const v=ref?rows.find(r=>r.team===alias||normal(r.team)===normal(ref))?.[k]:Number(value);
    if(!Number.isFinite(v))throw Error('The combined comparison value is missing.');
    return {k,op,v,ref};
  }):[];
  const eligible=rows.filter(r=>(!sort||Number.isFinite(r[sort]))&&filters.every(f=>Number.isFinite(r[f.k])));
  const partial=first.fields.map(overallKey).filter(k=>k&&rows.some(r=>r[k]==null));
  const rates=first.fields.filter(isPooled);
  const scope=['Overall regular season',rates.length?'Combined opportunities for '+rates.join(', '):'',
    first.fields.some(k=>overallKey(k)?.startsWith('avg_'))?'avg = mean of season values':'',
    partial.length?'Partial coverage for '+partial.join(', '):''].filter(Boolean).join(' · ');
  const matched=eligible.filter(r=>filters.every(f=>checks[f.op](r[f.k],f.v)));
  const keys=(plan.summarize||[]).slice(0,8).map(key=>overallKey(first.fields.find(k=>normal(k)===normal(key)))).filter(Boolean);
  return {year:results.map(r=>r.year).join(', '),scope,teams:first.teams,
    sort,direction:first.direction,filters,available:groups.size,eligible:eligible.length,
    rows:matched,...(keys.length?{summary:summarize(matched,keys)}:{})};
}

export function query(plan,inputs,{overall=false,change=!overall}={}){
  // The planner sometimes interprets "best so far" as improvement. Only a
  // request for change may collapse two seasons into a previous/current pair.
  if(plan.sort.startsWith('delta:')&&!change)plan={...plan,sort:plan.sort.slice(6)};
  const combined=overall&&inputs.length>1&&plan.kind==='teams'&&plan.filterStage==='combined'&&plan.filters.length>0;
  const combine=overall&&inputs.length>1&&plan.kind==='teams'&&(!plan.filters.length||combined);
  if(combine){
    const fields=new Set([...plan.fields,...(plan.summarize||[])]);
    if(['foot','footrank'].includes(plan.sort.toLowerCase())||plan.fields.some(f=>/^foot(rank)?$/i.test(f))){
      fields.add('foot');fields.add('footrank');
    }
    plan={...plan,fields:[...fields]};
  }
  plan=resolveOrder(plan,inputs[0].season.statMeta);
  const results=inputs.map(({season,stats={}})=>{
    try{return select(season,plan,stats,combined,combine);}
    catch(error){
      if(!(error instanceof MissingSeasonData)||inputs.length===1||plan.sort.startsWith('delta:'))throw error;
      return {year:String(season.season),unavailable:error.message,eligible:0,available:0,rows:[]};
    }
  });
  if(plan.kind==='guide')return results;
  if(plan.sort.startsWith('delta:')){
    if(plan.kind!=='teams'||results.length<2)throw Error('Pick at least two seasons to compare changes for one team statistic.');
    const a=results[0],b=results.at(-1),k=b.sort,byTeam=new Map(a.rows.map(r=>[r.team,r[k]]));
    b.rows=b.rows.filter(r=>Number.isFinite(byTeam.get(r.team))&&Number.isFinite(r[k]))
      .map(r=>({...r,previous:byTeam.get(r.team),change:r[k]-byTeam.get(r.team)}));
    b.sort='change';b.previousYear=a.year;b.eligible=b.rows.length;results.splice(0,results.length-1);
  }
  if(combine&&results.length>1&&results.every(r=>!r.unavailable)){
    const summary=overallTeams(results,{...plan,aliases:new Map(inputs[0].season.teamConfig.flatMap(t=>
      [t.id,t.short,t.name.split(' ')[0]].map(a=>[normal(a),t.canonical])))},inputs[0].season.statMeta);
    if(summary)results.unshift(summary);
  }
  if(combined){
    if(!results[0].filters?.length)throw Error('That combined filter needs complete values for the requested seasons.');
    results.splice(1);
  }
  // Keep every named program available as evidence even for a top-one question.
  const limit=Math.min(15,Math.max(1,plan.limit||5,combine?plan.teams.length:0));
  for(const item of results){
    if(item.unavailable)continue;
    const {rows,sort}=item;
    if(sort)rows.sort((a,b)=>(plan.direction==='asc'?1:-1)*(typeof a[sort]==='number'?a[sort]-b[sort]:String(a[sort]).localeCompare(String(b[sort]))));
    item.matched=rows.length;
    // Dashboard filters and local displays can use the full result without
    // serializing it in either model request.
    Object.defineProperty(item,'allRows',{value:rows});
    if(plan.kind==='teams'){
      const coverage={};
      for(const k of new Set(rows.flatMap(r=>Object.keys(r)))){
        const n=rows.filter(r=>r[k]!=null).length;
        if(n<rows.length)coverage[k]=n;
      }
      if(Object.keys(coverage).length)item.recordedAmongMatches=coverage;
    }
    item.tiesAtCut=!!sort&&rows.length>limit&&rows[limit-1][sort]===rows[limit][sort];
    item.rows=rows.slice(0,limit).map(r=>Object.fromEntries(Object.entries(r).map(([k,v])=>[k,round(v)])));
  }
  for(const item of results)if(item.components)delete item.components;
  return results;
}
