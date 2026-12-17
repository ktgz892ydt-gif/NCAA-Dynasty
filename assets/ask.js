import {query} from './ask-data.js?v=20261216-2';
import {present,attachMaps} from './ask-results.js?v=20261217-1';

const worker='https://ask-dynasty.p64zwdpy7n.workers.dev';
const $=id=>document.getElementById('ask-'+id);
const text=(tag,content)=>{
  const node=document.createElement(tag);
  node.textContent=content;
  return node;
};
function showSources(facts){
  const detail=document.createElement('details');
  detail.append(text('summary','Show data'));
  for(const f of facts){
    if(f.lookup&&String(f.lookup)!==detail.dataset.lookup){
      detail.dataset.lookup=String(f.lookup);
      detail.append(text('b',f.subject));
    }
    if(f.unavailable){detail.append(text('p',f.unavailable));continue;}
    if(f.terms){
      detail.append(text('p',f.year+' · Dynasty metric definitions'));
      for(const [key,value] of Object.entries(f.terms))detail.append(text('p',key+' · '+value));
      for(const [key,value] of Object.entries(f.methods||{}))detail.append(text('p',key+' · '+JSON.stringify(value)));
      continue;
    }
    const year=f.previousYear?f.previousYear+' → '+f.year:f.year;
    detail.append(text('b',year+' · '+f.scope));
    if(f.map)detail.append(text('p',f.map.description));
    detail.append(text('p',f.matched+' matches from '+f.eligible+' eligible rows. Previewing '+f.rows.length+'.'+(f.available>f.eligible?' Some values are missing.':'')));
    for(const [field,stats] of Object.entries(f.summary||{})){
      detail.append(text('p',field+' · '+Object.entries(stats).map(([k,v])=>k+' '+v).join(' · ')));
    }
    if(f.gameSummary){
      const g=f.gameSummary;
      detail.append(text('p',g.wins+' wins · '+g.losses+' losses · '+g.pointsFor+' points scored · '+g.pointsAgainst+' allowed'));
    }
    for(const {k,op,v,ref} of f.filters)detail.append(text('div',[k,op,ref?ref+' ('+(typeof v==='number'?Number(v.toFixed(4)):v)+')':v].join(' ')));
    for(const [k,n] of Object.entries(f.recordedAmongMatches||{}))detail.append(text('p',k+' available for '+n+' of '+f.matched+' matches.'));
    for(const row of f.rows){
      const line=Object.entries(row).filter(([k])=>k!=='estimated').map(([k,v])=>['name','team'].includes(k)?v||'Unverified':k+' '+(v??'—'));
      detail.append(text('p',line.join(' · ')+(row.estimated?' · estimated':'')));
    }
    if(f.tiesAtCut)detail.append(text('p','More rows tie at the cutoff.'));
  }
  return detail;
}

// Resolve season choices independently of the dashboard's active tab.
function seasonChoice(question,years){
  if(/^(?:all|both)[.!?]?$/i.test(question))return years;
  const named=[...new Set(question.match(/\b20\d{2}\b(?!\s*(?:yards?|yds?|points?|passes|attempts)\b)/gi)||[])];
  if(named.length===2&&/20\d{2}\s*(?:through|to|[-–—])\s*20\d{2}/i.test(question)&&named.every(y=>years.includes(y))){
    const [a,b]=named.sort();return years.filter(y=>y>=a&&y<=b);
  }
  if(named.length===1&&years.includes(named[0])){
    if(/\bsince\s+20\d{2}\b/i.test(question))return years.filter(y=>y>=named[0]);
    if(/\b(?:except|excluding)\s+20\d{2}\b/i.test(question))return years.filter(y=>y!==named[0]);
  }
  if(named.length)return named;
  if(/\b(?:all|both|every|across)\s+(?:published |available )?(?:years?|seasons?)\b|\ball[- ]time\b/i.test(question))return years;
  if(/\b(?:latest|most recent|current|this) (?:year|season)\b/i.test(question))return years.slice(-1);
  return [];
}

const bytes=value=>new TextEncoder().encode(JSON.stringify(value)).length;
function fitPayload(payload,limit){
  // Keep the current question, coverage and exact counts ahead of old turns and sample rows.
  const compact={...payload,history:[...payload.history]};
  while(bytes(compact)>limit&&compact.history.length)compact.history.shift();
  if(compact.facts){
    compact.facts=compact.facts.map(f=>({...f,rows:f.rows?.slice()}));
    while(bytes(compact)>limit){
      const largest=compact.facts.filter(f=>f.rows?.length>1).sort((a,b)=>b.rows.length-a.rows.length)[0];
      if(!largest)break;
      largest.rows.pop();
    }
  }
  if(bytes(compact)>limit)throw Error('That comparison is too large. Try fewer metrics or split it into two questions.');
  return compact;
}

// Answer simple plot requests using the chart itself. Keep additional analysis
// on the normal path with the map coverage and orientation included.
function mapAnswer(message,results){
  if(results.length!==1)return '';
  const {q,items}=results[0];
  if(q.display!=='map'||q.kind!=='teams'||q.filters.length||q.summarize?.length||
     /\b(why|who|which|how many|explain|analy[sz]e|compare|describe|interpret|identify|ranked|outliers?|extremes?|correlation|trend|stands? out)\b/i.test(message))return '';
  const seasons=items.filter(f=>!f.year.includes(','));
  if(!seasons.length||seasons.some(f=>!f.map))return '';
  return seasons.map(f=>f.map.description).join('\n\n');
}

function action(name,path,fn){
  const button=text('button',name);button.type='button';
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
  const line=document.createElementNS(svg.namespaceURI,'path');line.setAttribute('d',path);
  svg.append(line);button.prepend(svg);button.onclick=fn;return button;
}

export function mountAsk({seasons,dataset,navigate,mapAlignment}){
  const dialog=$('chat'),input=$('input'),log=$('log'),scroll=$('scroll');
  const history=[],extra=new Map(),years=seasons.map(s=>s.id);
  let pending=null,nextYears=null,finishTyping=null;
  const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
  $('launch').hidden=false;
  const bottom=()=>{scroll.scrollTop=scroll.scrollHeight;};
  const status=s=>{$('status').textContent=s;bottom();};
  function busy(value){
    $('send').disabled=value;$('send').hidden=value;$('stop').hidden=!value;
    dialog.setAttribute('aria-busy',String(value));
    input.readOnly=value;
  }
  function resizeInput(){
    input.style.height='auto';input.style.height=input.scrollHeight+'px';
  }
  input.oninput=resizeInput;
  $('expand').onclick=()=>{
    const expanded=dialog.classList.toggle('expanded');
    $('expand').setAttribute('aria-pressed',String(expanded));
    $('expand').title=expanded?'Restore chat':'Expand chat';
    $('expand').setAttribute('aria-label',$('expand').title);
    resizeInput();input.focus();
  };
  $('stop').onclick=()=>pending?.abort('stop');
  $('skip').onclick=()=>{finishTyping?.();input.focus({preventScroll:true});};
  document.addEventListener('visibilitychange',()=>{if(document.hidden)finishTyping?.();});
  reducedMotion.addEventListener('change',()=>{if(reducedMotion.matches)finishTyping?.();});
  function reset(){
    finishTyping?.({discard:true});
    pending?.abort();pending=null;busy(false);
    history.length=0;nextYears=null;input.value='';$('help').open=false;
    log.replaceChildren();resizeInput();
    status('');input.focus();
  }
  $('reset').onclick=reset;
  // iOS and Android can shrink the visual viewport when the keyboard opens.
  const fit=()=>{
    const view=window.visualViewport;
    if(!view||!dialog.open)return;
    const inset=Math.max(0,innerHeight-view.height-view.offsetTop);
    dialog.style.bottom=inset>50?inset+'px':'';
    dialog.style.maxHeight=view.height+'px';
  };
  window.visualViewport?.addEventListener('resize',fit);
  $('open').onclick=()=>{
    dialog.showModal();fit();resizeInput();
    input.focus({preventScroll:true});
  };
  $('close').onclick=()=>dialog.close();
  dialog.addEventListener('click',e=>{
    const b=dialog.getBoundingClientRect();
    if(e.target===dialog&&(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom))dialog.close();
  });
  dialog.addEventListener('close',()=>{
    finishTyping?.();pending?.abort();busy(false);status('');$('open').focus({preventScroll:true});
  });
  input.onkeydown=e=>{
    if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();$('form').requestSubmit();}
  };
  async function load(entry){
    const season=await dataset(entry);
    const path='data/seasons/'+entry.id+'/inputs/national-regular-stats.json';
    if(Object.hasOwn(season.sourceChecksums||{},path)&&!extra.has(path)){
      const r=await fetch(path,{cache:'no-cache'});
      if(!r.ok)throw Error('Could not load national statistics for '+entry.id+'.');
      extra.set(path,await r.json());
    }
    return {season,stats:extra.get(path)};
  }
  function reveal(reply,answer){
    const ends=Array.from(answer.matchAll(/\S+/gu),m=>m.index+m[0].length);
    if(reducedMotion.matches||document.hidden||ends.length<2){
      log.append(reply);
      return;
    }
    // Keep partial text out of the live log. Announce the finished reply once.
    const preview=text('div',answer.slice(0,ends[0]));
    preview.className='ask-typing';
    preview.setAttribute('aria-hidden','true');
    log.append(preview);
    $('skip').hidden=false;
    const start=performance.now(),msPerWord=Math.min(50,6000/(ends.length-1));
    let frame,shown=1;
    finishTyping=({discard=false}={})=>{
      cancelAnimationFrame(frame);
      finishTyping=null;
      $('skip').hidden=true;
      if(!discard)preview.replaceWith(reply);
    };
    function tick(now){
      const count=1+Math.floor((now-start)/msPerWord);
      if(count>shown){
        const follow=scroll.scrollHeight-scroll.clientHeight-scroll.scrollTop<24;
        if(count>=ends.length){
          // Keep the answer in view when a large result table appears.
          finishTyping();
          if(follow&&!reply.querySelector('.ask-grid'))bottom();
          return;
        }
        preview.textContent=answer.slice(0,ends[count-1]);
        shown=count;
        if(follow)bottom();
      }
      frame=requestAnimationFrame(tick);
    }
    frame=requestAnimationFrame(tick);
  }
  function exchange(question,answer,facts,results=[]){
    const you=text('p',question);you.className='ask-you';
    const reply=text('div',answer);reply.className='ask-reply';
    if(results.length){
      const {scopes,content}=present(results,params=>{dialog.close();navigate(params);});
      log.append(you,scopes);
      reply.append(content);
    }else log.append(you);
    if(facts)reply.append(showSources(facts));
    const tools=document.createElement('div');tools.className='ask-tools';
    const copy=action('Copy','M9 9h11v12H9zM5 15H3V3h12v2',async()=>{
      try{await navigator.clipboard.writeText(answer);copy.lastChild.textContent='Copied';}
      catch{copy.lastChild.textContent='Copy unavailable';}
      setTimeout(()=>copy.lastChild.textContent='Copy',1800);
    });
    tools.append(copy,action('Edit question','M4 16 16 4l4 4L8 20l-5 1zM14 6l4 4',()=>{
      if(pending)return;
      input.value=question;resizeInput();input.focus();
    }));
    reply.append(tools);
    reveal(reply,answer);input.value='';resizeInput();
    history.push({question,answer:answer.slice(0,650)});
    status('');scroll.scrollTop=you.offsetTop-12;
  }
  $('form').onsubmit=async e=>{
    e.preventDefault();
    const message=input.value.trim();
    if(pending||!message)return;
    finishTyping?.();$('help').open=false;
    if(/sk-(?:proj-)?[A-Za-z0-9_-]{20,}/.test(message)){
      status('Please remove the API key from your question.');return;
    }
    const named=seasonChoice(message,years);
    if(named.some(y=>!years.includes(y))){
      status('Available seasons: '+years.join(', ')+'.');return;
    }
    const onlyYear=named.length && !message.replace(/\b(?:the|in|for|seasons?|years?|please|and|all|both|every|latest|most recent|current|this|20\d{2})\b|[\s,.!?&-]/gi,'');
    if(onlyYear&&!history.length){
      nextYears=named;
      exchange(message,'What would you like to know about '+named.join(' and ')+'?');
      return;
    }
    // A standalone opening year applies to the next question.
    const scope=named.length?named:nextYears||years;
    const entries=seasons.filter(s=>scope.includes(s.id));
    const byYear=/\b(?:by (?:year|season)|each (?:year|season)|year[- ](?:over|by)[- ]year|season[- ]by[- ]season|single[- ]season)\b/i.test(message);
    const change=/\b(?:improv\w*|declin\w*|chang\w*|regress\w*|increase\w*|decrease\w*|(?:gained|dropped|jumped) (?:the most |[0-9]+ )?(?:spots|places)|delta|got(?:ten)? (?:better|worse))\b/i.test(message);
    const overall=scope.length>1 && !byYear && !change && (!named.length||named===years||/\boverall\b/i.test(message));
    const outgoing=text('p',message);outgoing.className='ask-you';
    log.append(outgoing);input.value='';resizeInput();
    const request=new AbortController();
    const {signal}=request;
    pending=request;busy(true);status('Reading your question…');
    const selected=scope.length===years.length&&years.length>1?'all seasons':scope.join(', ');
    const context={question:message,selected,history:history.slice(-6),queryVersion:2,
      scope:{years:entries.map(s=>s.id),mode:overall?'overall across all selected seasons':change?'change':'season results'}};
    async function post(route,payload){
      signal.throwIfAborted();
      const result=await fetch(worker+'/'+route,{method:'POST',signal,credentials:'omit',redirect:'error',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify(fitPayload({...context,...payload},route==='plan'?11900:23900))});
      const data=await result.json();
      signal.throwIfAborted();
      if(result.status===401)throw Error('The Ask Dynasty Worker still needs its public update.');
      if(!result.ok)throw Error(data.error||'The chat service is unavailable.');
      return data;
    }
    const timeout=setTimeout(()=>request.abort('timeout'),65000);
    try{
      const categories={},teamFields={},leaderKeys=new Set(),lower=new Set(),neutral=new Set();
      for(const entry of entries){
        const season=await dataset(entry);
        signal.throwIfAborted();
        for(const k of Object.keys(season.nationalLeaders||{}))leaderKeys.add(k);
        for(const {group,key,name,pick,fmt,higherBetter} of season.statMeta){
          if(higherBetter===false)lower.add(key);
          if(higherBetter==null)neutral.add(key);
          const section=teamFields[group]??={};
          section[key]=(pick||name)+(fmt==='mmss'?' (seconds)':'');
        }
        for(const [key,block] of Object.entries(season.playerLeaders||{})){
          categories[key]=[...new Set([...(categories[key]||[]),...block.columns])];
        }
      }
      const {plan}=await post('plan',{years:context.scope.years,categories,teamFields,lowerBetter:[...lower],neutral:[...neutral],leaderKeys:[...leaderKeys]});
      signal.throwIfAborted();
      const results=[];
      let answer=plan.clarification,facts;
      const batch=Array.isArray(plan.queries);
      const queries=batch?plan.queries:plan.kind==='clarify'?[]:[plan];
      if(queries.length){
        if(queries.length>4)throw Error('Please split this into two questions.');
        status('Checking the dynasty data…');
        const data=await Promise.all(entries.map(load));
        signal.throwIfAborted();
        facts=[];
        for(const [i,q] of queries.entries()){
          // Only explicit phrases in this message may narrow the available years.
          const phrase=q.yearPhrase?.trim().toLowerCase();
          const scoped=batch&&phrase&&message.toLowerCase().includes(phrase)&&
            /\b(?:20\d{2}|(?:first|last|most recent|latest|previous|earliest|current|same|that|prior|opening|final|past|this)\b.*(?:years?|seasons?)|since)\b/.test(phrase);
          const selectedData=scoped&&q.years?.length?data.filter(d=>q.years.includes(String(d.season.season))):data;
          const subject=[q.category||q.kind,...q.teams,q.player].filter(Boolean).join(' · ');
          const label=queries.length>1?{lookup:i+1,subject}:{};
          try{
            if(!selectedData.length||scoped&&q.years.some(y=>!scope.includes(y)))throw Error('Available seasons: '+scope.join(', ')+'.');
            const diff=batch?q.mode==='change'&&change:change;
            const combine=batch?!diff&&!byYear&&q.mode!=='seasons'&&selectedData.length>1:overall;
            const visual={...q};
            // Older plans sometimes return only an ordered pair of fields.
            if(!visual.display||visual.display==='auto'){
              if(visual.kind==='teams'&&visual.fields.length>=2&&/\b(quad ?map|scatter ?plot|plot|x[- ]axis)\b/i.test(message))
                visual.display='map';
              else if(!visual.display&&/\b(chart|graph|plot)\b/i.test(message))visual.display='bar';
            }
            if(visual.kind==='teams'&&['bar','map'].includes(visual.display)){
              const fields=[...new Set([...q.fields,q.xField,q.yField].filter(Boolean))];
              visual.fields=fields;
            }
            const rows=query(visual,selectedData,{overall:combine,change:diff});
            attachMaps(rows,selectedData,visual,mapAlignment());
            results.push({q:visual,data:selectedData,items:rows});
            facts.push(...rows.map(row=>({...label,...row})));
          }catch(error){
            if(queries.length===1||error instanceof TypeError)throw error;
            results.push({q,data:selectedData,items:[{unavailable:subject+' · '+error.message}]});
            facts.push({...label,unavailable:error.message});
          }
        }
        if(facts.every(f=>f.unavailable))throw Error([...new Set(facts.map(f=>f.unavailable))].join(' '));
        status('Writing the answer…');
        const payload=fitPayload({...context,facts},23900);
        facts=payload.facts;
        answer=mapAnswer(message,results) || (await post('answer',payload)).answer;
      }
      signal.throwIfAborted();
      if(!answer)throw Error('Please rephrase that question.');
      nextYears=null;outgoing.remove();
      exchange(message,answer,facts,results);
    }catch(err){
      outgoing.remove();
      if(pending!==request)return;
      input.value=message;resizeInput();
      if(!dialog.open)return;
      status(signal.reason==='stop'?'Stopped. Edit your question or send it again.':signal.aborted?'The request timed out. Try again.':
        err instanceof TypeError||err instanceof SyntaxError?'Can’t reach Ask Dynasty. Check your connection and Worker deployment.':err.message);
    }finally{
      clearTimeout(timeout);
      if(pending===request){pending=null;busy(false);if(dialog.open)input.focus({preventScroll:true});}
    }
  };
}
