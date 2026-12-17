// Conversation state is based on successful lookups, never the active dashboard tab.
export function remember(results,years){
  const lookups=[];
  for(const {q,data,items} of results){
    if(!items.some(f=>!f.unavailable))continue;
    const {kind,category,player,teams,fields,filters,sort,direction,matchups,mode,limit,filterStage,
      display,xField,yField,summarize}=q;
    lookups.push({years:data.map(d=>String(d.season.season)),
      kind,category,player,teams,fields,filters,sort,direction,matchups,mode,limit,filterStage,
      display,xField,yField,summarize});
  }
  if(!lookups.length)return null;
  return {years:years.filter(y=>lookups.some(q=>q.years.includes(y))),lookups};
}

function explicitYears(question,years){
  const named=[...new Set(question.match(/\b20\d{2}\b(?!\s*(?:yards?|yds?|points?|passes|attempts)\b)/gi)||[])];
  if(named.length===2&&/20\d{2}\s*(?:through|to|[-–—])\s*20\d{2}/i.test(question)&&named.every(y=>years.includes(y))){
    const [a,b]=named.sort();return years.filter(y=>y>=a&&y<=b);
  }
  if(named.length===1&&years.includes(named[0])){
    if(/\bsince\s+20\d{2}\b/i.test(question))return years.filter(y=>y>=named[0]);
    if(/\b(?:except|excluding)\s+20\d{2}\b/i.test(question))return years.filter(y=>y!==named[0]);
  }
  if(named.length)return named;
  if(/^(?:all|both)[.!?]?$|\b(?:all|both|every|across|each)\s+(?:published |available )?(?:years?|seasons?)\b|\b(?:all[- ]time|so far|by year|by season|year over year)\b/i.test(question))return years;
  if(/\b(?:first|earliest|opening) (?:year|season)\b/i.test(question)&&
     /\b(?:last|latest|most recent|final) (?:year|season)\b/i.test(question))return years;
  if(/\b(?:latest|most recent|current|this|last|final) (?:year|season)\b/i.test(question))return years.slice(-1);
  if(/\b(?:first|earliest|opening) (?:year|season)\b/i.test(question))return years.slice(0,1);
  return null;
}

const relative=/\b(?:(following|next|previous|prior|same|that) (?:season|year)|(?:season|year) (after|before))\b/i;
const continuation=/\b(?:do the same|same (?:thing|comparison|analysis|criteria|filters?)|go back to|those (?:close |one-score )?(?:games|wins|losses|teams|players))\b/i;

export function periodFor(message,years,previous,pendingYears){
  const named=explicitYears(message,years);
  const match=message.match(relative);
  let period=named;
  if(!named&&match){
    const reference=(match[1]||match[2]).toLowerCase();
    const anchor=previous?.years||pendingYears;
    if(!anchor&&['prior','previous','before'].includes(reference))period=years.slice(-2,-1);
    else if(!anchor)throw Error('Which season should I start from? Available seasons: '+years.join(', ')+'.');
    else if(['same','that'].includes(reference))period=anchor;
    else{
      if(anchor.length!==1)throw Error('Which season should I count from? Available seasons: '+years.join(', ')+'.');
      const step=['following','next','after'].includes(reference)?1:-1;
      const target=years[years.indexOf(anchor[0])+step];
      period=target?[target]:[];
    }
  }
  if(!period&&/\boverall\b/i.test(message))period=years;
  if(!period&&pendingYears)period=pendingYears;
  if(!period&&previous&&continuation.test(message))period=previous.years;
  if(period&&(!period.length||period.some(y=>!years.includes(y)))){
    throw Error('Available seasons: '+years.join(', ')+'.');
  }
  return {years:period||years,fixed:!!period,named:named||[]};
}

// The planner may split an explicit multi-year request, but an ungrounded
// year guess must never narrow a new topic or override a resolved season.
export function lookupYears(message,period,q,previous){
  const phrase=q.yearPhrase?.trim().toLowerCase();
  const scope=period.years;
  if(scope.length===1)return scope;
  if(phrase&&message.toLowerCase().includes(phrase)){
    // A quoted statistic such as “2027 yards” cannot select a season.
    if(/^20\d{2}$/.test(phrase)&&!period.named.includes(phrase))return scope;
    const named=explicitYears(phrase,scope);
    if(named?.length&&named.every(y=>scope.includes(y)))return named;
    if(q.years?.length&&/\b(?:years?|seasons?)\b/.test(phrase)&&
       /\b(?:first|second|third|fourth|fifth|sixth|last|past|most recent)\b/.test(phrase)){
      if(q.years.some(y=>!scope.includes(y)))throw Error('Available seasons: '+scope.join(', ')+'.');
      return q.years;
    }
  }
  if(!period.fixed&&previous){
    if(q.usePreviousPeriod===true)return previous.years;
    // Older Workers have no continuity flag. Accept only clear follow-ups.
    if(q.usePreviousPeriod==null&&/^(?:and |what about |how about |why |what if |how did they |what was their )/i.test(message))
      return previous.years;
  }
  return scope;
}

// On a straight team swap, preserve a single unambiguous set of constraints
// if the planner omitted it. Never transfer a filter to a different dataset.
export function retainFilters(message,q,previous){
  if(!previous||q.filters.length)return q;
  const swap=message.match(/^(?:do (?:the )?same|same (?:thing|analysis|comparison)) (?:for|with) (.+?)(?:,? (?:then )?compare the two)?[.!?]*$/i);
  if(!swap)return q;
  const name=swap[1].trim().toLowerCase();
  const isTeam=previous.lookups.concat(q).some(p=>p.teams.some(t=>t.toLowerCase()===name));
  if(!isTeam&&!/^(?:western|central|eastern)(?: michigan)?$|^[wce]mu$/.test(name))return q;
  const candidates=previous.lookups.filter(p=>p.kind===q.kind&&p.category===q.category);
  if(candidates.length!==1)return q;
  const {filters}=candidates[0];
  if(!filters.length||filters.some(f=>f.value.startsWith('@')||['team','opponent'].includes(f.field)))return q;
  return {...q,filters};
}
