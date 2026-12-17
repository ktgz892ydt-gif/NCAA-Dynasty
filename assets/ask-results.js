import {describeMap} from './views/quad-map.js?v=20261217-1';
import {preference} from './ask-metrics.js?v=20261216-2';

function element(tag,content='',cls=''){
  const node=document.createElement(tag);
  node.textContent=content;
  if(cls)node.className=cls;
  return node;
}
const labels={
  team:'Team',name:'Player',pos:'Pos',record:'Record',g:'Games',w:'W',l:'L',pf:'PF',pa:'PA',ppg:'Pts/game',papg:'Allowed/game',
  wk:'Week',site:'Site',opponent:'Opponent',result:'Result',margin:'Margin',quad:'Quad',oppFoot:'Opponent FOOT rank',
  pyds:'Passing yards',pydsa:'Passing yards allowed',ryds:'Rushing yards',rydsa:'Rushing yards allowed',yds:'Yards gained',ydsa:'Yards allowed',
  sacks:'Sacks made',sackstaken:'Sacks taken',d4pcta:'4th down allowed %',d3pcta:'3rd down allowed %',pcpcta:'Completion % allowed',
  ptd:'Pass TD',rtd:'Rush TD',pint:'INT thrown',pintrate:'INT %',adjo:'AdjO',adjd:'AdjD',foot:'FOOT',footrank:'FOOT rank',
  value:'Value',rank:'Rank',seasons:'Seasons',change:'Change',previous:'Previous',year:'Season',give:'Giveaways',take:'Takeaways',
  bubblePct:'Bubble %',adjem:'Adjusted margin',sos:'SOS',srs:'SRS',mov:'MOV',wapb:'WAPB',sor:'SOR',winpct:'Win %'
};
const bare=k=>k.replace(/^avg_/,'');
function label(k,d){
  if(k.startsWith('avg_'))return 'Avg '+label(bare(k),d);
  if(k.endsWith('Pg'))return label(k.slice(0,-2),d)+'/game';
  if(Object.hasOwn(labels,k))return labels[k];
  if(k.endsWith('Rank'))return label(k.slice(0,-4),d)+' rank';
  const m=d.statMeta.find(m=>m.key===k);
  return m?.pick?.split(' · ')[0]||k;
}
function fmt(v,k,d){
  if(v==null)return '—';
  if(typeof v!=='number')return String(v);
  const meta=d.statMeta.find(m=>m.key===bare(k));
  if(meta?.fmt==='mmss')return Math.floor(Math.round(v)/60)+':'+String(Math.round(v)%60).padStart(2,'0');
  return v.toLocaleString('en-US',{maximumFractionDigits:bare(k)==='foot'?3:2})+
    (meta?.fmt==='pct'||k==='bubblePct'?'%':'');
}
function describe(f,d,q){
  const parts=[f.previousYear?f.previousYear+' → '+f.year:f.year];
  if(f.unavailable)return [f.year,f.unavailable].filter(Boolean).join(' · ');
  if(f.terms)return [...parts,'Metric guide'].join(' · ');
  if(q.kind==='teams'||q.kind==='games')parts.push('Regular season');
  if(f.teams?.length)parts.push(f.teams.map(t=>d.teamConfig.find(c=>c.canonical===t)?.id.toUpperCase()||t).join(', '));
  else if(q.kind==='teams')parts.push(f.eligible<f.available?'FBS':f.available+' FBS teams');
  else parts.push(f.scope);
  if(f.eligible<f.available)parts.push(f.eligible+' of '+f.available+' eligible');
  if(f.year.includes(',')){
    if(f.scope.includes('Combined opportunities'))parts.push('Combined totals and rates');
    if(f.scope.includes('avg ='))parts.push('Avg = season mean');
  }
  if(f.sort)parts.push(label(f.sort==='change'?q.sort.replace(/^delta:/,''):f.sort,d)+(f.sort==='change'?' change':'')+(f.direction==='asc'?' ↑':' ↓'));
  for(const {k,op,v,ref} of f.filters){
    const site=k==='site'&&op==='='?({A:'Away',H:'Home',N:'Neutral'})[v]:null;
    parts.push(site||[label(k,d),op,ref||fmt(v,k,d)].join(' '));
  }
  for(const [k,n] of Object.entries(f.recordedAmongMatches||{}))parts.push(label(k,d)+' recorded for '+n+' of '+f.matched);
  return parts.join(' · ');
}

const axes={ppg:'pf',papg:'pa',winpct:'win',d3pct:'third',d4pct:'fourth',d3rate:'third',d4rate:'fourth',
  penypg:'penyds',ydsPg:'yds',ydsaPg:'ydsa',pydsPg:'pyds',pydsaPg:'pydsa',rydsPg:'ryds',rydsaPg:'rydsa'};
const basic=new Set('foot footrank mov sos srs sor adjo adjd wapb elo bt g2'.split(' '));
const national=new Set('w l pf pa mov sos sor wapb foot srs elo bt g2'.split(' '));
// Resolve a link once per season. Chat and the link share the exact same map.
export function attachMaps(items,data,q,align){
  if(q.kind!=='teams')return;
  for(const f of items){
    if(!f.rows?.length||f.year.includes(','))continue;
    const input=data.find(e=>String(e.season.season)===f.year);
    const map=resolveMap(input,f,q,align);
    // Incidental links on other answers stay local, outside the writer's facts.
    if(map)Object.defineProperty(f,'map',{value:map,enumerable:q.display==='map'});
  }
}
function resolveMap(input,f,q,align){
  const mapKey=k=>basic.has(k)?k:Object.hasOwn(axes,k)?axes[k]:null;
  const keys=q.xField&&q.yField?[q.xField,q.yField]:q.fields;
  const pair=[...new Set(keys.map(mapKey).filter(Boolean))];
  if(q.display!=='map'&&f.teams.length>=2&&pair.length<2){
    for(const key of ['adjd','adjo'])if(!pair.includes(key))pair.push(key);
  }
  const [x,y]=pair;
  return x&&y?describeMap(input,x,y,align):null;
}
function dashboardLinks(f,d,q,navigate){
  const links=element('div','','ask-links');
  function add(title,view,options={}){
    const params=new URLSearchParams({season:String(d.season),view,...options});
    const link=element('a',title+' ↗');
    link.href='?'+params;
    link.onclick=e=>{
      if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
      e.preventDefault();navigate(params);
    };
    links.append(link);
  }
  if(!f.rows||f.year.includes(','))return links;
  const managed=t=>d.teamConfig.some(c=>c.canonical===t);
  const team=f.teams?.[0],sort=f.sort||'',order=f.direction||'desc';
  const all=f.allRows||f.rows;
  if(q.kind==='games'&&managed(team)&&all.every(r=>r.team===team)){
    const options={team};
    for(const {k,op,v} of f.filters){
      if(op!=='=')continue;
      if(['quad','site','result'].includes(k))options[k]=String(v).toUpperCase();
      if(k==='q1a'&&String(v).toLowerCase()==='yes')options.quad='Q1A';
    }
    if(q.matchups==='headToHead'||f.teams.length>1||f.filters.some(t=>t.op!=='='||!['quad','site','result','q1a'].includes(t.k)||t.k==='q1a'&&t.v!=='yes'))
      options.weeks=all.map(r=>r.wk).join('|');
    if(!Object.hasOwn(options,'weeks')||options.weeks)add('View '+(options.quad?options.quad+' ':'')+'games','sched',options);
  }
  if(!f.rows.length)return links;
  if(q.kind==='players'){
    const options={category:q.category.toUpperCase(),sort,order};
    if(f.filters.length||q.player||team)options.players=all.map(r=>r.capturedRank).join('|');
    add('Player leaders','leaders',options);
  }
  if(q.kind==='leaders'){
    const metric=Object.keys(d.nationalLeaders).find(k=>k.toLowerCase()===q.category.toLowerCase());
    if(metric)add('National top 10','national',{metric,table:'ratings'});
  }
  if(q.kind==='programs')add('Season overview','dynasty');
  if(q.kind!=='teams')return links;
  const key=sort||q.fields[0]||'';
  const quad=/^q(1a|[1-4]|nf)/i.exec(key);
  if(quad&&f.teams.length===1&&managed(team)){
    const tier=quad[1]==='nf'?'NF':'Q'+quad[1].toUpperCase();
    add('View '+tier+' games','sched',{team,quad:tier});
  }
  const options={table:quad||key==='footrank'?'quads':'ratings',order,
    sort:quad?quad[1].toUpperCase().replace(/^(?!NF)/,'Q'):national.has(key)||key==='footrank'?key:'srs'};
  if(team||f.filters.length||f.eligible<f.available)options.teams=all.map(r=>r.team).join('|');
  else if(national.has(key))options.teams='FBS';
  if(national.has(key)||quad||key==='footrank'||options.teams)add('National '+(quad?'quadrants':'ratings'),'national',options);
  if(Object.hasOwn(d.nationalLeaders||{},key)&&!quad&&!national.has(key))add('National top 10','national',{metric:key,table:'ratings'});
  if(team&&f.teams.every(managed)&&d.statMeta.some(m=>m.key===key&&!['record','text'].includes(m.fmt)))
    add('Head-to-Head','h2h',{metric:key});
  if(f.map){
    const {x,y,align}=f.map;
    add('Quad Map','maps',{x,y,...(align?{}:{align:'0'}),...(team?{team}:{})});
  }
  return links;
}

function grid(f,d,q){
  const host=element('div','','ask-grid');
  const rows=(f.allRows||f.rows).slice();
  const keys=[...new Set(rows.flatMap(r=>Object.keys(r)))].filter(k=>!['estimated','capturedRank'].includes(k));
  const fixedTeam=(q.kind==='games'||rows[0]?.year)&&f.teams?.length===1;
  const requested=new Set([...q.fields,q.sort,...q.filters.map(v=>v.field)]);
  const columns=[...new Set(['year','name','team','opponent',f.sort,...keys].filter(k=>{
    if(!keys.includes(k)||fixedTeam&&k==='team')return false;
    return !['seasons','g','w','l','winpct'].includes(k)||requested.has(k)||k===f.sort;
  }))];
  const scroll=element('div','','ask-table');scroll.tabIndex=0;
  const table=element('table'),head=table.createTHead().insertRow(),body=table.createTBody();
  table.setAttribute('aria-label',f.year+' '+(q.category||q.kind)+' results');
  scroll.append(table);
  const more=element('button','','ask-more');more.type='button';
  let sort=f.sort,descending=f.direction==='desc',count=Math.min(f.rows.length,8);
  const controls=element('div','','ask-result-controls');
  const plot=element('div','','ask-plot');
  const metric=element('select');metric.setAttribute('aria-label','Chart measure');
  const numeric=columns.filter(k=>k!=='year'&&rows.some(r=>Number.isFinite(r[k])));
  const target=k=>numeric.find(c=>bare(c)===k);
  if(numeric.length){
    metric.add(new Option('Table',''));
    for(const k of numeric)metric.add(new Option('Chart · '+label(k,d),k));
    if(q.display==='bar'){
      const chosen=q.kind==='leaders'?'value':target(q.yField)||target(q.sort)||target(q.fields[0]);
      if(chosen)metric.value=chosen;
    }
    controls.append(metric);
    metric.onchange=draw;
  }
  const summary=element('span');controls.prepend(summary);
  function draw(){
    const key=metric.value;
    plot.replaceChildren();body.replaceChildren();
    const visible=rows.slice(0,count);
    const name=r=>[r.year,r.name||(fixedTeam?'':r.team),r.opponent&&'vs '+r.opponent,r.wk!=null?'Wk '+r.wk:''].filter(Boolean).join(' · ');
    if(key){
      const values=visible.map(r=>r[key]).filter(Number.isFinite);
      const low=Math.min(0,...values),high=Math.max(0,...values);
      const pos=x=>100*(x-low)/(high-low||1);
      for(const r of visible){
        const line=element('div','','ask-bar'),track=element('div','','ask-track');
        const value=r[key];
        if(Number.isFinite(value)){
          const bar=element('i');
          bar.style.left=Math.min(pos(value),pos(0))+'%';
          bar.style.width=Math.abs(pos(value)-pos(0))+'%';
          const school=d.teamConfig.find(t=>t.canonical===r.team);
          if(school)bar.style.background='var(--s'+(d.teamConfig.indexOf(school)+1)+'-text)';
          track.append(bar);
        }
        line.append(element('span',name(r)),track,element('b',fmt(value,key==='value'?q.category:key,d)));plot.append(line);
      }
    }
    scroll.hidden=!!key;
    if(!key)for(const r of visible){
      const tr=body.insertRow();
      for(const k of columns){
        const cell=tr.insertCell();
        cell.textContent=fmt(r[k],k==='value'?q.category:k,d)+(k==='name'&&r.estimated?' (est.)':'');
      }
    }
    summary.textContent=rows.length===1?'1 result':visible.length===rows.length?rows.length+' results':visible.length+' of '+rows.length+' results';
    if(visible.length<rows.length&&sort&&rows[visible.length-1][sort]===rows[visible.length][sort])summary.textContent+=' · tie at cutoff';
    more.hidden=visible.length===rows.length;
    more.textContent='Show '+Math.min(25,rows.length-visible.length)+' more';
    for(const [i,k] of columns.entries()){
      const active=sort===k,th=head.cells[i];
      th.setAttribute('aria-sort',active?(descending?'descending':'ascending'):'none');
      th.firstChild.textContent=label(k,d)+(active?(descending?' ↓':' ↑'):'');
    }
  }
  for(const k of columns){
    const th=element('th'),button=element('button');
    th.scope='col';button.type='button';button.setAttribute('aria-label','Sort by '+label(k,d));
    button.onclick=()=>{
      descending=sort===k?!descending:numeric.includes(k)&&preference(bare(k),d.statMeta)!==false;
      sort=k;
      rows.sort((a,b)=>{
        const x=a[k],y=b[k];
        if(x==null||y==null)return Number(x==null)-Number(y==null);
        return (descending?-1:1)*(typeof x==='number'?x-y:String(x).localeCompare(String(y),'en',{numeric:true}));
      });
      scroll.scrollTop=0;draw();
    };
    th.append(button);head.append(th);
  }
  more.onclick=()=>{count+=25;draw();};
  host.append(controls,plot,scroll,more);draw();
  return host;
}

// A single conversation turn may contain several independent lookups. Keep
// each lookup's coverage, selected period and view links together.
export function present(results,navigate){
  const scopes=element('div','','ask-scope'),content=element('div','','ask-results');
  for(const {q,data,items} of results){
    const valid=items.filter(f=>!f.unavailable);
    if(!valid.length){
      for(const f of items)scopes.append(element('div',f.unavailable));
      continue;
    }
    const main=valid[0],d=data[0].season;
    const scope=element('div');scopes.append(scope);
    const period=valid.map(f=>f.year).join(', ');
    scope.textContent=describe(main,d,q);
    if(valid.length>1&&!main.year.includes(',')){
      const same=valid.every(f=>f.eligible===main.eligible&&f.available===main.available);
      scope.textContent=same?scope.textContent.replace(main.year,period):valid.map(f=>describe(f,d,q)).join(' • ');
    }
    const section=element('section'),controls=element('div','','ask-periods'),panel=element('div');
    if(results.length>1){
      const heading=q.kind==='games'?'Game results':q.kind==='teams'&&q.fields.includes('w')&&q.fields.includes('l')
        ?'Record':q.category||label(q.fields[0]||q.kind,d);
      const team=main.teams?.length===1?main.teams[0]:'';
      const result=main.filters?.find(f=>f.k==='result'&&f.op==='=')?.v;
      const title=q.kind==='games'&&result?({W:'Wins',L:'Losses',T:'Ties'}[result]||heading):heading;
      section.append(element('h3',[valid.length===1?main.year:'',team,title].filter(Boolean).join(' · ')));
    }
    section.append(controls,panel);
    const split=valid.filter(f=>!f.year.includes(','));
    const choices=valid.slice();
    if(split.length>1&&split.every(f=>f.matched===1&&f.rows?.length===1)&&q.kind==='teams'&&split.every(f=>f.rows[0].team===split[0].rows[0].team)){
      const years={...split[0],year:split.map(f=>f.year).join(', '),rows:split.map(f=>({year:f.year,...f.rows[0]})),sort:null};
      if(q.mode==='seasons'||q.display==='bar')choices.unshift(years);else choices.push(years);
    }
    function show(f){
      const season=data.find(e=>String(e.season.season)===f.year)?.season||d;
      panel.replaceChildren();
      if(!f.terms&&choices.length>1){
        const note=f.unavailable?f.unavailable:!f.matched?'No matching results':
          f.eligible<f.available?f.eligible+' of '+f.available+' eligible':'';
        if(note&&(f!==main||!f.matched))panel.append(element('div',note,'ask-coverage'));
      }
      if(f.rows?.length&&q.kind!=='programs'&&(results.length>1||f.rows.length>1||choices.length>1||['table','bar','map'].includes(q.display)))
        panel.append(grid(f,season,q));
      const links=dashboardLinks(f,season,q,navigate);
      if(f.year.includes(',')&&q.kind==='teams'){
        for(const yearly of split){
          const current=data.find(e=>String(e.season.season)===yearly.year)?.season;
          if(!current)continue;
          const routes=dashboardLinks(yearly,current,q,navigate);
          const link=routes.querySelector('a[href*="view=maps"]');
          if(link){link.textContent=yearly.year+' Quad Map ↗';links.append(link);}
        }
      }
      if(q.display==='map'&&!links.querySelector('a[href*="view=maps"]'))
        panel.append(element('p','This pair of axes is unavailable on the season maps. Choose a column to chart here.','ask-coverage'));
      if(links.childElementCount)panel.append(links);
      [...controls.children].forEach((b,i)=>b.setAttribute('aria-pressed',String(choices[i]===f)));
    }
    if(choices.length>1&&!main.terms){
      for(const f of choices){
        const b=element('button',f.rows?.[0]?.year?'By year':f.year.includes(',')?'Overall':f.year);
        b.type='button';b.onclick=()=>show(f);controls.append(b);
      }
    }
    show(choices[0]);

    if(controls.childElementCount||panel.childElementCount)content.append(section);
    for(const f of items.filter(f=>f.unavailable))scopes.append(element('div',describe(f,d,q)));
  }
  return {scopes,content};
}
