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

export function mountAsk({seasons,dataset,selected}){
  const dialog=$('chat'),input=$('input'),code=$('code'),log=$('log'),scroll=$('scroll');
  const history=[],extra=new Map();
  let pass='',pending=null,lastYear='';
  const dismiss=()=>{$('tip').hidden=true;};
  $('launch').hidden=false;
  $('dismiss').onclick=dismiss;
  setTimeout(dismiss,7000);
  window.addEventListener('scroll',dismiss,{once:true,passive:true});
  const bottom=()=>{scroll.scrollTop=scroll.scrollHeight;};
  const status=s=>{$('status').textContent=s;bottom();};
  function busy(value){
    $('send').disabled=value;
    input.readOnly=value;
    code.readOnly=value;
  }
  function reset(){
    pending?.abort();pending=null;busy(false);
    history.length=0;pass='';code.required=true;code.value='';input.value='';
    log.replaceChildren();$('intro').hidden=false;$('lock').hidden=false;
    status('');code.focus();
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
  function open(){
    dismiss();
    if(lastYear!==selected()){
      lastYear=selected();history.length=0;log.replaceChildren();$('intro').hidden=false;
      input.value='';status('');
    }
    $('year').textContent=lastYear+' season · '+seasons.length+' seasons available';
    dialog.showModal();fit();
    $('close').focus({preventScroll:true});
  }
  $('open').onclick=open;$('greet').onclick=open;
  $('close').onclick=()=>dialog.close();
  dialog.addEventListener('click',e=>{
    const b=dialog.getBoundingClientRect();
    if(e.target===dialog&&(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom))dialog.close();
  });
  dialog.addEventListener('close',()=>{
    pending?.abort();pending=null;busy(false);status('');$('open').focus({preventScroll:true});
  });
  for(const sample of ['Compare Western, Central and Eastern by FOOT.','Who led the country in passing yards?','Which win helped Western’s WAPB most?']){
    const b=text('button',sample);b.type='button';
    b.onclick=()=>{input.value=sample;(pass||code.value?input:code).focus();};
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
  $('form').onsubmit=async e=>{
    e.preventDefault();
    const question=input.value.trim(),token=pass||code.value.trim();
    if(pending||!question)return;
    if(token.length<16){status('Enter the group access code.');return;}
    if(token.startsWith('sk-')||/sk-(?:proj-)?[A-Za-z0-9_-]{20,}/.test(question)){
      status('Use the group code here. Never enter an API key.');return;
    }
    const request=new AbortController();
    const {signal}=request;
    pending=request;busy(true);status('Reading your question…');
    const context={question,selected:lastYear,history:history.slice(-2)};
    async function post(route,payload){
      signal.throwIfAborted();
      const result=await fetch(worker+'/'+route,{method:'POST',signal,credentials:'omit',redirect:'error',
        headers:{'Content-Type':'application/json',Authorization:'Bearer '+encodeURIComponent(token)},
        body:JSON.stringify({...context,...payload})});
      const data=await result.json();
      signal.throwIfAborted();
      if(result.status===401){
        pass='';code.required=true;code.value='';$('lock').hidden=false;code.focus();
      }
      if(!result.ok)throw Error(data.error||'The chat service is unavailable.');
      return data;
    }
    const timeout=setTimeout(()=>request.abort('timeout'),65000);
    try{
      const current=await dataset(seasons.find(s=>s.id===lastYear));
      const categories=Object.fromEntries(Object.entries(current.playerLeaders||{}).map(([k,v])=>[k,v.columns]));
      const {plan}=await post('plan',{years:seasons.map(s=>s.id),categories});
      signal.throwIfAborted();
      pass=token;code.required=false;code.value='';$('lock').hidden=true;
      let answer=plan.clarification,facts;
      if(plan.kind!=='clarify'){
        status('Checking the season data…');
        const years=new Set(plan.years.length?plan.years:[lastYear]);
        const entries=seasons.filter(s=>years.has(s.id));
        if(years.size!==entries.length)throw Error('Available seasons: '+seasons.map(s=>s.id).join(', ')+'.');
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
      const you=text('p',question);you.className='ask-you';
      const reply=text('div',answer);reply.className='ask-reply';
      if(facts)reply.append(showSources(facts));
      log.append(you,reply);$('intro').hidden=true;input.value='';
      history.push({question,answer:answer.slice(0,650)});
      status('');scroll.scrollTop=you.offsetTop-12;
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
