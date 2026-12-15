import {query} from './ask-data.js?v=20261215-1';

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
    if(f.terms){detail.append(text('p',f.year+' · Dynasty metric definitions'));continue;}
    const year=f.previousYear?f.previousYear+' → '+f.year:f.year;
    detail.append(text('b',year+' · '+f.scope));
    detail.append(text('p',f.matched+' matches from '+f.eligible+' eligible rows. Showing '+f.rows.length+'.'+(f.available>f.eligible?' Some values are missing.':'')));
    for(const {k,op,v,ref} of f.filters)detail.append(text('div',[k,op,ref?ref+' ('+(typeof v==='number'?Number(v.toFixed(4)):v)+')':v].join(' ')));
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
  if(named.length)return named;
  if(/\b(?:all|both|every|across)\s+(?:published |available )?(?:years?|seasons?)\b|\ball[- ]time\b/i.test(question))return years;
  if(/\b(?:latest|most recent|current|this) (?:year|season)\b/i.test(question))return years.slice(-1);
  return [];
}

export function mountAsk({seasons,dataset}){
  const dialog=$('chat'),input=$('input'),log=$('log'),scroll=$('scroll');
  const history=[],extra=new Map(),years=seasons.map(s=>s.id);
  let pending=null,conversationYears=[],waitingForYear='';
  $('launch').hidden=false;
  const bottom=()=>{scroll.scrollTop=scroll.scrollHeight;};
  const status=s=>{$('status').textContent=s;bottom();};
  function busy(value){
    $('send').disabled=value;
    input.readOnly=value;
  }
  function reset(){
    pending?.abort();pending=null;busy(false);
    history.length=0;conversationYears=[];waitingForYear='';input.value='';
    log.replaceChildren();$('intro').hidden=false;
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
    dialog.showModal();fit();
    input.focus({preventScroll:true});
  };
  $('close').onclick=()=>dialog.close();
  dialog.addEventListener('click',e=>{
    const b=dialog.getBoundingClientRect();
    if(e.target===dialog&&(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom))dialog.close();
  });
  dialog.addEventListener('close',()=>{
    pending?.abort();pending=null;busy(false);status('');$('open').focus({preventScroll:true});
  });
  const samples=[
    `Who led the country in passing yards in ${years[0]}?`,
    years.length>1 ? 'Compare Western’s FOOT rank across all seasons.' : 'How many games did Western win in '+years[0]+'?',
    'What does WAPB mean?'
  ];
  for(const sample of samples){
    const b=text('button',sample);b.type='button';
    b.onclick=()=>{input.value=sample;input.focus();};
    $('prompts').append(b);
  }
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
  function exchange(question,answer,facts){
    const you=text('p',question);you.className='ask-you';
    const reply=text('div',answer);reply.className='ask-reply';
    if(facts)reply.append(showSources(facts));
    log.append(you,reply);$('intro').hidden=true;input.value='';
    history.push({question,answer:answer.slice(0,650)});
    status('');scroll.scrollTop=you.offsetTop-12;
  }
  $('form').onsubmit=async e=>{
    e.preventDefault();
    const message=input.value.trim();
    if(pending||!message)return;
    if(/sk-(?:proj-)?[A-Za-z0-9_-]{20,}/.test(message)){
      status('Please remove the API key from your question.');return;
    }
    const named=seasonChoice(message,years);
    if(named.some(y=>!years.includes(y))){
      status('Available seasons: '+years.join(', ')+'.');return;
    }
    const onlyYear=named.length && !message.replace(/\b(?:the|in|for|seasons?|years?|please|and|all|both|every|latest|most recent|current|this|20\d{2})\b|[\s,.!?&-]/gi,'');
    if(onlyYear&&!waitingForYear&&!history.length){
      conversationYears=named;
      exchange(message,'What would you like to know about '+named.join(' and ')+'?');
      return;
    }
    // Preserve the original question when a season is supplied in a second turn.
    const combined=waitingForYear+' ('+named.join(', ')+')';
    const question=onlyYear&&waitingForYear&&combined.length<=500 ? combined : message;
    const scope=named.length?named:conversationYears;
    const request=new AbortController();
    const {signal}=request;
    pending=request;busy(true);status('Reading your question…');
    // The deployed Worker requires a nonempty selected field, even for definitions.
    const context={question,selected:scope.join(', ')||'unspecified',history:history.slice(-2)};
    async function post(route,payload){
      signal.throwIfAborted();
      const result=await fetch(worker+'/'+route,{method:'POST',signal,credentials:'omit',redirect:'error',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({...context,...payload})});
      const data=await result.json();
      signal.throwIfAborted();
      if(result.status===401)throw Error('The Ask Dynasty Worker still needs its public update.');
      if(!result.ok)throw Error(data.error||'The chat service is unavailable.');
      return data;
    }
    const timeout=setTimeout(()=>request.abort('timeout'),65000);
    try{
      const categories={};
      for(const entry of seasons.filter(s=>!scope.length||scope.includes(s.id))){
        const season=await dataset(entry);
        signal.throwIfAborted();
        for(const [key,block] of Object.entries(season.playerLeaders||{})){
          categories[key]=[...new Set([...(categories[key]||[]),...block.columns])];
        }
      }
      const {plan}=await post('plan',{years,categories});
      signal.throwIfAborted();
      let answer=plan.clarification,facts;
      // A planner guess must never silently choose a year for a new conversation.
      if(!scope.length && plan.kind!=='guide' && (plan.kind!=='clarify'||/season|year|20\d{2}/i.test(answer))){
        waitingForYear=question;
        const choices=years.length>1 ? years.join(', ')+' or all seasons' : years[0];
        exchange(message,'Which season should I check — '+choices+'?');
        return;
      }
      let requested=scope;
      if(plan.kind!=='clarify'){
        status('Checking the season data…');
        if(!scope.length)requested=years; // A definition applies across seasons.
        else if(!named.length&&plan.years.length)requested=plan.years;
        const entries=seasons.filter(s=>requested.includes(s.id));
        if(new Set(requested).size!==entries.length)throw Error('Available seasons: '+years.join(', ')+'.');
        const data=await Promise.all(entries.map(load));
        signal.throwIfAborted();
        facts=query(plan,data);
        while(JSON.stringify(facts).length>15500 && facts.some(f=>f.rows?.length>1)){
          for(const f of facts)if(f.rows?.length>1)f.rows.pop();
        }
        status('Writing the answer…');
        answer=(await post('answer',{facts})).answer;
      }
      signal.throwIfAborted();
      if(!answer)throw Error('Please rephrase that question.');
      if(facts&&plan.kind!=='guide')conversationYears=requested;
      else if(named.length)conversationYears=named;
      waitingForYear='';
      exchange(message,answer,facts);
    }catch(err){
      if(pending!==request)return;
      status(signal.aborted?'The request timed out. Try again.':
        err instanceof TypeError||err instanceof SyntaxError?'Can’t reach Ask Dynasty. Check your connection and Worker deployment.':err.message);
    }finally{
      clearTimeout(timeout);
      if(pending===request){pending=null;busy(false);}
    }
  };
}
