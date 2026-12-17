import {preference} from '../ask-metrics.js?v=20261216-2';
import {logoIndex} from './team-logos.js';

const logoSheet=new URL('../team-logos.webp',import.meta.url).href;

// Rates use each team's own games. A missing numerator or denominator stays missing.
function rate(n,d,scale=1){
  return Number.isFinite(n) && d>0 ? scale*n/d : null;
}
function metrics(metadata){
  const all=[];
  function add(id,name,get,lower=false,unit=''){
    const key=({win:'winpct',third:'d3pct',fourth:'d4pct'})[id]||id;
    const preferred=preference(key,metadata);
    all.push({id,name,get,lower:preferred==null?lower:!preferred,unit});
  }
  for(const [id,label,lower] of [
    ['ydsa','Yards allowed',true],['yds','Yards gained'],['pydsa','Passing yards allowed',true],
    ['pyds','Passing yards'],['rydsa','Rushing yards allowed',true],['ryds','Rushing yards'],
    ['sacks','Sacks made'],['fd','First downs'],['penyds','Penalty yards',true],
    ['take','Takeaways'],['give','Giveaways',true]
  ]) add(id,label+' / game',(_,s)=>rate(s[id],s.games),lower);
  add('pa','Points allowed / game',r=>rate(r.pa,r.g),true);
  add('pf','Points scored / game',r=>rate(r.pf,r.g));
  add('win','Win percentage',r=>rate(r.w,r.g,100),false,'%');
  add('third','Third down conversion',(_,s)=>rate(s.d3c,s.d3a,100),false,'%');
  add('fourth','Fourth down conversion',(_,s)=>rate(s.d4c,s.d4a,100),false,'%');
  add('red','Red zone TD rate',(_,s)=>rate(s.rztd,s.rza,100),false,'%');
  add('reddef','Red zone TD rate allowed',(_,s)=>rate(s.rztda,s.rzaa,100),true,'%');
  for(const [id,label,lower,unit] of [
    ['adjd','Adjusted defense',true],['adjo','Adjusted offense'],['mov','Scoring margin / game'],
    ['sos','Strength of schedule'],['srs','SRS'],['sor','Strength of record rank',true,'rank'],
    ['wapb','WAPB · Wins Above Playoff Bubble'],
    ['foot','FOOT rating'],['footrank','FOOT rank',true,'rank'],['elo','Elo'],['bt','Bradley–Terry'],['g2','Glicko-2']
  ]) add(id,label,r=>r[id],lower,unit);
  return all;
}
// Use the same eligibility, metric validation and orientation for chat and the SVG.
const mapField=data=>data.ratings.filter(r=>!r.syn && r.g>0);
const plotted=(field,x,y)=>field.filter(r=>x.values.has(r.t)&&y.values.has(r.t));
const flipped=(metric,align)=>align&&metric.lower;
function mapMetrics(data,field,stats){
  return metrics(data.statMeta).filter(m=> {
    m.values=new Map();
    m.invalid=[];
    for(const row of field){
      const v=m.get(row,stats[row.t]||{});
      if(!Number.isFinite(v))continue;
      if(m.unit==='%'&&(v<0||v>100)){
        m.invalid.push(row.t);
        continue;
      }
      m.values.set(row.t,v);
    }
    return m.values.size>=2;
  });
}

export function describeMap({season,stats={}},x,y,align){
  const field=mapField(season);
  const available=mapMetrics(season,field,stats);
  const mx=available.find(m=>m.id===x),my=available.find(m=>m.id===y);
  if(!mx||!my||mx===my)return null;
  const count=plotted(field,mx,my).length;
  if(count<2)return null;
  const coverage=count===field.length?'all '+count:count+' of '+field.length;
  const horizontal=flipped(mx,align)?'lower':'higher';
  const vertical=flipped(my,align)?'lower':'higher';
  return {x,y,align,count,total:field.length,valuesToRight:horizontal,valuesAtTop:vertical,
    description:'The '+season.season+' Quad Map shows '+coverage+' FBS teams. '+
      mx.name+' (X) has '+horizontal+' values to the right. '+
      my.name+' (Y) has '+vertical+' values at the top.'};
}

function split(values,method){
  if(method==='mean')return values.reduce((a,b)=>a+b,0)/values.length;
  const sorted=[...values].sort((a,b)=>a-b),mid=Math.floor(values.length/2);
  return values.length%2 ? sorted[mid] : (sorted[mid-1]+sorted[mid])/2;
}
function format(m,v){
  if(m.id==='foot')return (v>0?'+':'')+v.toFixed(3);
  if(m.id==='wapb')return (v>0?'+':'')+v.toFixed(2);
  if(m.unit==='rank')return '#'+Number(v.toFixed(1));
  return v.toFixed(1)+m.unit;
}
// Pick one step for the entire axis. Use multiples of five whenever the
// range supports them, then whole units for small measures like FOOT.
function axisScale(metric,values,start,end,reverse,intervals){
  const lo=Math.min(...values),hi=Math.max(...values),span=hi-lo;
  const minimum=span>=10?5:1;
  const target=Math.max(minimum,span/(metric.unit==='rank'?6:intervals));
  const unit=10**Math.floor(Math.log10(target));
  const steps=[1,2,2.5,5,10].map(n=>n*unit).filter(n=>n%minimum===0);
  const step=steps.reduce((a,b)=>Math.abs(a-target)<=Math.abs(b-target)?a:b);
  const first=Math.floor(lo/step)*step,last=Math.ceil(hi/step)*step;
  const pad=span*.055||step;
  const low=Math.min(lo-pad,first),high=Math.max(hi+pad,last);
  const ticks=[];
  for(let v=first;v<=last;v+=step){
    if(metric.unit==='%'&&(v<0||v>100))continue;
    if(metric.unit==='rank'&&(v<1||v>metric.values.size))continue;
    ticks.push(v);
  }
  const position=v=>{
    const fraction=(v-low)/(high-low);
    return start+(end-start)*(reverse?1-fraction:fraction);
  };
  return {position,ticks};
}
function svg(tag,attrs,text){
  const node=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for(const [name,value] of Object.entries(attrs))node.setAttribute(name,value);
  if(text!=null)node.textContent=text;
  return node;
}

function schoolLabel(canvas,p,right,small,color,labels){
  const toLeft=p.cx>right-64;
  if(small)return; // The three buttons below the chart also serve as a compact phone legend.
  const start=p.cx+(toLeft?-56:19);
  if(labels.some(q=>Math.abs(q.start-start)<40&&Math.abs(q.cy-p.cy)<16))return;
  labels.push({start,cy:p.cy});
  const label=svg('text',{x:p.cx+(toLeft?-19:19),y:p.cy+4,
    'text-anchor':toLeft?'end':'start',fill:color,'font-size':12,
    'font-weight':700,stroke:'var(--surface)','stroke-width':3,'paint-order':'stroke',
    'pointer-events':'none'},p.school.id.toUpperCase());
  canvas.append(label);
}

export function createQuadMap(root,data,previous={},signal){
  const find=key=>root.querySelector('#map-'+key);
  const x=find('x'),y=find('y'),team=find('team'),method=find('split'),direction=find('direction');
  const chart=find('chart'),readout=find('readout'),summary=find('summary'),status=find('status');
  const zoom=find('zoom');
  let logosAvailable=true;
  const field=mapField(data);
  const schools=new Map(data.teamConfig.map(t=>[t.canonical,t]));
  const path='data/seasons/'+data.season+'/inputs/national-regular-stats.json';
  const hasStats=Object.hasOwn(data.sourceChecksums||{},path);
  let ready=false,available=[],coverageNote='',points=[],highlight=previous.team||'';
  const state=()=>ready ? {x:x.value,y:y.value,team:highlight,split:method.value,align:direction.checked} : previous;

  async function load(){
    let stats={};
    if(hasStats){
      try{
        const response=await fetch(new URL(path,document.baseURI),{signal,cache:'no-cache'});
        if(!response.ok)throw Error();
        stats=await response.json();
      }catch{
        if(signal.aborted)return;
        coverageNote='Additional team statistics could not load. Showing scoreboard and rating options.';
      }
    }else coverageNote='National yardage and other detailed team totals are unavailable for this season.';
    if(signal.aborted)return;
    available=mapMetrics(data,field,stats);
    if(available.length<2){status.textContent='This season needs more team data to draw a map.';return;}
    for(const m of available){
      const label=m.name+(m.values.size<field.length?' ('+m.values.size+' teams)':'');
      for(const select of [x,y])select.add(new Option(label,m.id));
    }
    const supported=id=>available.some(m=>m.id===id);
    if(previous.requested&&(!supported(previous.x)||!supported(previous.y)))
      coverageNote+=' The requested axes are unavailable. Showing the available defaults.';
    x.value=supported(previous.x)?previous.x:supported('ydsa')?'ydsa':'pa';
    y.value=supported(previous.y)?previous.y:supported('yds')?'yds':'pf';
    if(x.value===y.value)y.value=available.find(m=>m.id!==x.value).id;
    method.value=previous.split||'mean';
    direction.checked=previous.align??true;
    find('tools').hidden=false;
    ready=true;
    render();
  }

  function selectPoint(name,center=false){
    highlight=name;
    team.value=name;
    const p=points.find(o=>o.name===name);
    const ring=chart.querySelector('.map-ring');
    if(!ring)return;
    ring.setAttribute('visibility',p?'visible':'hidden');
    if(p){
      // Bring the chosen school above overlapping marks without changing its coordinates.
      ring.before(p.marker);
      ring.setAttribute('r',p.size/2+3);
      if(center){
        const viewport=chart.querySelector('.map-viewport');
        viewport.scrollLeft=p.cx-viewport.clientWidth/2;
        viewport.scrollTop=p.cy-viewport.clientHeight/2;
      }
      ring.setAttribute('cx',p.cx);
      ring.setAttribute('cy',p.cy);
      readout.textContent=p.detail;
    }else readout.textContent='Tap a logo or choose any team to see its numbers.';
  }
  function render(){
    if(!ready||signal.aborted)return;
    const mx=available.find(m=>m.id===x.value),my=available.find(m=>m.id===y.value);
    for(const [axis,other] of [[x,y],[y,x]]){
      for(const option of axis.options)option.disabled=option.value===other.value;
    }
    const flipX=flipped(mx,direction.checked),flipY=flipped(my,direction.checked);
    points=plotted(field,mx,my).map(r=>{
      const a=mx.values.get(r.t),b=my.values.get(r.t);
      return {name:r.t,school:schools.get(r.t),a,b,detail:r.t+' ('+r.w+'–'+r.l+') · '+mx.name+' '+format(mx,a)+' · '+my.name+' '+format(my,b)};
    });
    chart.replaceChildren();summary.replaceChildren();readout.replaceChildren();
    team.replaceChildren(new Option('Choose a team',''));
    const warnings=[mx,my].filter(m=>m.invalid.length).map(m=>
      m.name+' outside 0–100% for '+m.invalid.join(', ')+'. Omitted from this map.');
    status.textContent=[points.length+' of '+field.length+' FBS teams with both measures.',coverageNote,...warnings].filter(Boolean).join(' ');
    if(points.length<2){readout.textContent='Choose a different pair of measures to compare more teams.';return;}
    for(const p of [...points].sort((a,b)=>a.name.localeCompare(b.name)))team.add(new Option(p.name,p.name));
    const xs=points.map(p=>p.a),ys=points.map(p=>p.b);
    const midX=split(xs,method.value),midY=split(ys,method.value);
    const label=method.value==='mean'?'Average':'Median';
    const small=chart.clientWidth<550;
    const factor=Number(zoom.value),height=small?400:540;
    const left=small?44:58,top=18,rightMargin=18;
    // Keep the axis labels outside the scrolling area at every zoom level.
    function axisTitle(axis,metric,value,flip){
      const title=document.createElement('div');
      title.className='map-axis map-axis-'+axis;
      const name=document.createElement('strong');
      name.textContent=metric.name;
      const detail=document.createElement('span');
      const position=axis==='y'?'at the top':'to the right';
      detail.textContent=label.toLowerCase()+' '+format(metric,value)+' · '+(flip?'lower':'higher')+' '+position;
      title.append(name,' ',detail);
      return title;
    }
    const yTitle=axisTitle('y',my,midY,flipY),xTitle=axisTitle('x',mx,midX,flipX);
    yTitle.style.height=(height-top-36)+'px';
    yTitle.style.marginTop=top+'px';
    if(small)xTitle.style.gridColumn='1 / -1';
    else{
      xTitle.style.marginLeft=left+'px';
      xTitle.style.marginRight=rightMargin+'px';
    }
    const viewport=document.createElement('div');
    viewport.className='map-viewport';
    viewport.style.height=height+'px';
    viewport.tabIndex=0;
    viewport.setAttribute('aria-label','Quad map. Scroll to explore when zoomed.');
    viewport.setAttribute('role','region');
    chart.append(yTitle,viewport,xTitle);
    const w=viewport.clientWidth*factor,h=height*factor;
    if(!w)return;
    const right=w-rightMargin,bottom=h-36;
    const intervals=small?3:6;
    const xScale=axisScale(mx,xs,left,right,flipX,intervals);
    const yScale=axisScale(my,ys,bottom,top,flipY,intervals);
    const horizontal=xScale.position,vertical=yScale.position;
    const canvas=svg('svg',{viewBox:'0 0 '+w+' '+h,width:w,height:h,role:'img',
      'aria-label':points.length+' teams. X axis, '+xTitle.textContent+'. Y axis, '+yTitle.textContent});
    const add=(tag,attrs,text)=>canvas.append(svg(tag,attrs,text));
    const cx=horizontal(midX),cy=vertical(midY);
    add('rect',{x:left,y:top,width:right-left,height:bottom-top,fill:'var(--plane)',stroke:'var(--grid)'});
    if(direction.checked){
      add('rect',{x:cx,y:top,width:right-cx,height:cy-top,fill:'#339b71','fill-opacity':.09});
      add('rect',{x:left,y:cy,width:cx-left,height:bottom-cy,fill:'#cf8749','fill-opacity':.07});
    }
    for(const [m,scale] of [[mx,xScale],[my,yScale]]){
      const isX=m===mx;
      for(const value of scale.ticks){
        const v=scale.position(value);
        const tick=String(value)+(m.unit==='%'?'%':'');
        add('text',{'data-tick':isX?'x':'y',x:isX?v:left-6,y:isX?bottom+19:v+4,
          'text-anchor':isX?'middle':'end',fill:'var(--ink2)','font-size':small?10:12},tick);
      }
    }
    const line={stroke:'var(--ink2)','stroke-opacity':.75,'stroke-dasharray':'5 4'};
    add('line',{...line,x1:cx,x2:cx,y1:top,y2:bottom});
    add('line',{...line,x1:left,x2:right,y1:cy,y2:cy});
    points.sort((a,b)=>Number(!!a.school)-Number(!!b.school));
    const dark=document.documentElement.dataset.theme==='dark';
    if(logosAvailable){
      const defs=svg('defs',{});
      const sheet=svg('image',{id:'map-logos',href:logoSheet,width:768,height:768});
      sheet.onerror=()=>{
        if(sheet.isConnected && !signal.aborted){logosAvailable=false;render();}
      };
      const crop=svg('clipPath',{id:'map-crop'});
      crop.append(svg('rect',{width:64,height:64}));
      defs.append(sheet,crop);
      canvas.append(defs);
    }
    const labels=[];
    for(const p of points){
      p.cx=horizontal(p.a);p.cy=vertical(p.b);
      const color=p.school?.[dark?'textDark':'textLight']||'var(--ink2)';
      const index=logoIndex[p.name];
      const logo=logosAvailable && Number.isInteger(index);
      p.size=logo ? (p.school?(small?21:30):(small?13:20))+(factor>1?4:0) : 10;
      const half=p.size/2;
      const marker=svg('g',{'data-school':p.name,transform:'translate('+p.cx+' '+p.cy+')'});
      marker.append(svg('title',{},p.detail));
      if(logo){
        // Crop the shared sheet to one tile. Keep the exact map position at the center.
        marker.append(svg('rect',{x:-half,y:-half,width:p.size,height:p.size,fill:'transparent'}));
        const tile=svg('g',{transform:'translate('+(-half)+' '+(-half)+') scale('+p.size/64+')',
          'clip-path':'url(#map-crop)',class:'team-logo','pointer-events':'none'});
        tile.append(svg('use',{href:'#map-logos',x:-(index%12)*64,y:-Math.floor(index/12)*64}));
        marker.append(tile);
      }else{
        marker.append(svg('circle',{r:5,fill:color,stroke:'var(--surface)'}));
      }
      p.marker=marker;
      canvas.append(marker);
      if(p.school){
        schoolLabel(canvas,p,right,small,color,labels);
        const button=document.createElement('button');
        button.type='button';button.style.color=color;
        button.textContent=p.school.id.toUpperCase()+' · '+format(mx,p.a)+' / '+format(my,p.b);
        button.style.order=data.teamConfig.indexOf(p.school);
        button.title=p.detail;button.onclick=()=>selectPoint(p.name,true);summary.append(button);
      }
    }
    add('circle',{class:'map-ring',r:10,fill:'none',stroke:'var(--ink)','stroke-width':2,'pointer-events':'none'});
    canvas.onclick=event=>{
      const pos=new DOMPoint(event.clientX,event.clientY).matrixTransform(canvas.getScreenCTM().inverse());
      const hit=event.target.closest('[data-school]');
      if(hit){selectPoint(hit.dataset.school);return;}
      let closest=null,distance=18;
      for(const p of points){
        const delta=Math.hypot(p.cx-pos.x,p.cy-pos.y);
        if(delta<=distance){closest=p;distance=delta;}
      }
      selectPoint(closest?.name||'');
    };
    viewport.append(canvas);
    viewport.scrollLeft=(viewport.scrollWidth-viewport.clientWidth)/2;
    viewport.scrollTop=(viewport.scrollHeight-viewport.clientHeight)/2;
    selectPoint(points.some(p=>p.name===highlight)?highlight:'',true);
  }
  for(const control of [x,y,direction,method,zoom])control.onchange=render;
  team.onchange=()=>selectPoint(team.value,true);
  find('swap').onclick=()=>{[x.value,y.value]=[y.value,x.value];render();};
  let width=0;
  const observer=new ResizeObserver(([entry])=>{
    if(entry.contentRect.width&&entry.contentRect.width!==width){
      width=entry.contentRect.width;
      render();
    }
  });
  observer.observe(chart);
  signal.addEventListener('abort',()=>observer.disconnect(),{once:true});
  load();
  return {render,state};
}
