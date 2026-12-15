// All arithmetic runs against published season files. Model output is data only.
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

function games(d,team){
  if(!team)throw Error('Which team’s schedule should I check?');
  const short=Object.keys(d.canon).find(k=>d.canon[k]===team);
  const schedule=short?d.schedules[short]:d.scoreboard.filter(g=>g.a===team||g.h===team).map(g=>{
    const home=g.h===team,opp=home?g.a:g.h,site=g.n?'N':home?'H':'A';
    const rank=d.ratings.find(r=>r.t===opp)?.footrank,cut=d.quadMethod?.cut_points?.[site];
    const quad=!rank?'NF':!cut?null:rank<=cut.q1_max?'Q1':rank<=cut.q2_max?'Q2':rank<=cut.q3_max?'Q3':'Q4';
    return {wk:g.wk,opp,site,pf:home?g.hs:g.as,pa:home?g.as:g.hs,oppFoot:rank,quad,
      q1a:!!rank&&rank<=d.quadMethod?.elite_cut_points?.[site]?.q1a_max};
  });
  return schedule.map(g=>({team,opponent:g.opp,site:g.site,wk:g.wk,pf:g.pf,pa:g.pa,mov:g.pf-g.pa,
    result:g.pf>g.pa?'W':g.pf<g.pa?'L':'T',quad:g.quad,q1a:g.q1a?'yes':'no',oppFoot:g.oppFoot,
    bubblePct:g.bubbleWinProb==null?null:g.bubbleWinProb*100,wapb:g.wapb}));
}

class MissingSeasonData extends Error {}

function select(d,p,stats){
  const year=String(d.season);
  if(p.kind==='guide')return {year,terms,cutoffs:d.quadMethod?.cut_points,elite:d.quadMethod?.elite_cut_points};
  const aliases=new Map(d.ratings.map(r=>[normal(r.t),r.t]));
  for(const t of d.teamConfig)for(const a of [t.short,t.id,t.name.split(' ')[0]])aliases.set(normal(a),t.canonical);
  function school(s){
    const t=aliases.get(normal(s));
    if(!t)throw Error('I could not match that school. Try its full name.');
    return t;
  }
  const teams=p.teams.map(school);
  const players=p.kind==='players',schedule=p.kind==='games';
  const category=p.category.toUpperCase(),block=players&&d.playerLeaders[category];
  let rows,base,scope;
  if(players){
    if(!block?.rows)throw new MissingSeasonData('That player category is unavailable for '+year+'.');
    rows=block.rows.map(r=>({name:r.name,team:r.team,pos:r.pos,estimated:!!r.estimate,...r.values}));
    base=['name','team','pos','estimated'];
    scope=category+' · captured players only. '+rows.filter(r=>!r.team).length+' rows lack schools.';
    if(year==='2027'&&['BLOCKING','KICK RETURN'].includes(category))scope+=' Possible transcription errors or duplicates.';
  }else if(schedule){
    if(teams.length>2)throw Error('Ask for one schedule or two head-to-head teams.');
    rows=games(d,teams[0]);base=['team','opponent','wk','site','pf','pa','result'];scope='Schedules';
  }else if(p.kind==='teams'){
    rows=teamRows(d,stats);base=['team','record'];scope='FBS teams';
  }else throw Error('Try a team, schedule or player question.');
  if(!rows.length)throw new MissingSeasonData('No recorded rows for that category in '+year+'.');
  const keys=new Map(Object.keys(rows[0]).map(k=>[k.replace(/\s/g,'').toLowerCase(),k]));
  const field=s=>{
    const k=keys.get(s.replace(/\s/g,'').toLowerCase());
    if(!k)throw new MissingSeasonData('That statistic isn’t available in this view for '+year+'. Try a different measure.');
    return k;
  };
  const sort=p.sort?field(p.sort.replace(/^delta:/,'')):null;
  const filters=p.filters.map(({field:key,op,value})=>{
    const k=field(key);
    if(!Object.hasOwn(checks,op))throw Error('Try a simpler comparison.');
    const ref=value.startsWith('@')?school(value.slice(1)):null;
    const v=ref?rows.find(r=>r.team===ref)?.[k]:value;
    if(v==null||(ref&&p.kind!=='teams'))throw new MissingSeasonData('The comparison value is missing for '+year+'.');
    return {k,op,v,ref};
  });
  const fields=[...new Set([...base,...p.fields.map(field),sort,...filters.map(f=>f.k)].filter(Boolean))];
  if(p.kind==='teams'&&!teams.length){
    const partial=fields.filter(k=>rows.some(r=>r[k]==null));
    if(partial.length)scope+=' · partial coverage for '+partial.join(', ');
  }
  const restricted=rows.filter(r=>schedule?(!teams[1]||teams[1]===r.opponent):
    (!teams.length||teams.includes(r.team))&&(!players||normal(r.name).includes(normal(p.player))));
  const eligible=restricted.filter(r=>(!sort||r[sort]!=null)&&filters.every(f=>r[f.k]!=null));
  const matched=eligible.filter(r=>filters.every(({k,v,op})=>{
    const a=r[k];
    if(typeof a==='number')return String(v).trim()!==''&&Number.isFinite(Number(v))&&checks[op](a,Number(v));
    return checks[op](String(a).toLowerCase(),String(v).toLowerCase());
  }));
  if(!eligible.length && restricted.length)throw new MissingSeasonData('No recorded values for that comparison in '+year+'.');
  const projected=matched.map(r=>Object.fromEntries(fields.map(k=>[k,r[k]??null])));
  return {year,scope,teams,fields,sort,direction:p.direction,filters,available:restricted.length,eligible:eligible.length,rows:projected};
}

// Combine team records and requested metrics before applying any row limit.
// FOOT is standardized within each season. Average its scores, never sum ranks.
const totals=new Set('pf pa yds ydsa pyds pydsa ryds rydsa ptd rtd sacks fd pen penyds take give todiff tfl'.split(' '));
const means=new Set('ppg papg ydsPg ydsaPg pydsPg pydsaPg rydsPg rydsaPg foot footrank srs sos sor mov wapb wapbRank adjo adjd adjem elo bt g2 srsRank sosRank movRank adjoRank adjdRank'.split(' '));
function overallKey(k){
  if(k==='record')return 'winpct';
  if(means.has(k))return 'avg_'+k;
  if(totals.has(k)||['w','l','g','winpct'].includes(k))return k;
  return null;
}

function overallTeams(results){
  const first=results[0], groups=new Map();
  for(const {rows} of results)for(const row of rows){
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
    for(const field of first.fields){
      if(!means.has(field)&&!totals.has(field))continue;
      const values=entries.map(e=>e[field]);
      if(!values.every(Number.isFinite)||entries.length!==results.length)continue;
      const sum=values.reduce((a,b)=>a+b,0);
      row[overallKey(field)]=means.has(field)?sum/values.length:sum;
    }
    rows.push(row);
  }
  const sort=overallKey(first.sort);
  const eligible=rows.filter(r=>!sort||Number.isFinite(r[sort]));
  if(!eligible.length)return null;
  return {year:results.map(r=>r.year).join(', '),scope:'Overall regular season · avg = mean of season values'+(eligible.length<rows.length?' · partial coverage for '+first.sort:''),
    sort,direction:first.direction,filters:[],available:rows.length,eligible:eligible.length,rows:eligible};
}

export function query(plan,inputs,{overall=false,change=!overall}={}){
  // The planner sometimes interprets "best so far" as improvement. Only a
  // request for change may collapse two seasons into a previous/current pair.
  if(plan.sort.startsWith('delta:')&&!change)plan={...plan,sort:plan.sort.slice(6)};
  const combine=overall&&inputs.length>1&&plan.kind==='teams'&&!plan.filters.length;
  if(combine){
    const fields=new Set(plan.fields);
    if(['foot','footrank'].includes(plan.sort.toLowerCase())||plan.fields.some(f=>/^foot(rank)?$/i.test(f))){
      fields.add('foot');fields.add('footrank');
    }
    plan={...plan,fields:[...fields]};
  }
  const results=inputs.map(({season,stats={}})=>{
    try{return select(season,plan,stats);}
    catch(error){
      if(!(error instanceof MissingSeasonData)||inputs.length===1||plan.sort.startsWith('delta:'))throw error;
      return {year:String(season.season),unavailable:error.message,eligible:0,available:0,rows:[]};
    }
  });
  if(plan.kind==='guide')return results;
  if(plan.sort.startsWith('delta:')){
    if(plan.kind!=='teams'||results.length!==2)throw Error('Pick two seasons to compare changes for one team statistic.');
    const [a,b]=results,k=b.sort,byTeam=new Map(a.rows.map(r=>[r.team,r[k]]));
    b.rows=b.rows.filter(r=>Number.isFinite(byTeam.get(r.team))&&Number.isFinite(r[k]))
      .map(r=>({...r,previous:byTeam.get(r.team),change:r[k]-byTeam.get(r.team)}));
    b.sort='change';b.previousYear=a.year;b.eligible=b.rows.length;results.shift();
  }
  if(combine&&results.length>1&&results.every(r=>!r.unavailable)&&
    (!results[0].sort||overallKey(results[0].sort))){
    const summary=overallTeams(results);
    if(summary)results.unshift(summary);
  }
  // Keep every named program available as evidence even for a top-one question.
  const limit=Math.min(15,Math.max(1,plan.limit||5,combine?plan.teams.length:0));
  for(const item of results){
    if(item.unavailable)continue;
    const {rows,sort}=item;
    if(sort)rows.sort((a,b)=>(plan.direction==='asc'?1:-1)*(typeof a[sort]==='number'?a[sort]-b[sort]:String(a[sort]).localeCompare(String(b[sort]))));
    item.matched=rows.length;
    item.tiesAtCut=!!sort&&rows.length>limit&&rows[limit-1][sort]===rows[limit][sort];
    item.rows=rows.slice(0,limit).map(r=>Object.fromEntries(Object.entries(r).map(([k,v])=>[k,round(v)])));
  }
  return results;
}
