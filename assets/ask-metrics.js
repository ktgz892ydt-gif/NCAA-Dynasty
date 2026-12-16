// Ratios use total opportunities across the requested seasons. Values in
// Ask Dynasty are already in percentage points, unlike raw dashboard cells.
const ratios={
  ppg:'pf g',papg:'pa g',penypg:'penyds g',toppg:'top g',
  ypp:'yds plays',yppa:'ydsa dplays',balance:'car patt',p2r:'pyds ryds',
  ypa:'pyds patt',ypc_pass:'pyds pcomp',ypcar:'ryds car',ypcara:'rydsa cara',ypunt:'puntyds punts'
};
for(const key of ['yds','ydsa','pyds','pydsa','ryds','rydsa'])ratios[key+'Pg']=key+' statGames';
const percentages={
  torate:'give plays',pctpass:'ptd ttd',pctrush:'rtd ttd',passrate:'patt plays',rushshare:'car plays',
  pcpct:'pcomp patt',pcpcta:'pcompa patta',ptdrate:'ptd patt',pintrate:'pint patt',rtdrate:'rtd car',
  d3rate:'d3c d3a',d4rate:'d4c d4a',rzrate:'rzs rza',d3pct:'d3c d3a',d4pct:'d4c d4a',rzpct:'rzs rza',
  d3pcta:'d3ca d3aa',d4pcta:'d4ca d4aa',rzpcta:'rzsa rzaa',fgpct:'fgm fga',xppct:'xpm xpa',
  oeff:'pf yds',deff:'pa ydsa'
};
const divide=(n,d)=>Number.isFinite(n)&&d>0?n/d:null;
const formulas=new Map();
for(const [key,pair] of Object.entries({...ratios,...percentages})){
  const [a,b]=pair.split(' '),scale=Object.hasOwn(percentages,key)?100:1;
  formulas.set(key,sum=>divide(scale*sum(a),sum(b)));
}
formulas.set('mov',sum=>divide(sum('pf')-sum('pa'),sum('g')));
formulas.set('aya',sum=>divide(sum('pyds')+20*sum('ptd')-45*sum('pint'),sum('patt')));
for(const [key,sacks,att] of [['sacktakenrate','sackstaken','patt'],['sackrate','sacks','patta']]){
  formulas.set(key,sum=>divide(100*sum(sacks),sum(sacks)+sum(att)));
}
// Match the season builder, including the four independently capped NFL terms.
for(const suffix of ['','a']){
  const clip=x=>Math.max(0,Math.min(2.375,x));
  for(const rating of ['ncaa','nfl']){
    formulas.set(rating+suffix,sum=>{
      const a=sum('patt'+suffix),c=sum('pcomp'+suffix),y=sum('pyds'+suffix);
      const td=sum('ptd'+suffix),i=sum(suffix?'dint':'pint');
      if(!(a>0))return null;
      return rating==='ncaa'?(8.4*y+330*td+100*c-200*i)/a:
        100*(clip((c/a-.3)*5)+clip((y/a-3)*.25)+clip(td/a*20)+clip(2.375-i/a*25))/6;
    });
  }
}
export const isPooled=k=>formulas.has(k);
export function pooled(key,entries){
  // Missing operands propagate through the formula. Zero attempts in one
  // season are fine when another season supplies a positive denominator.
  const sum=k=>entries.reduce((n,r)=>n+(Number.isFinite(r[k])?r[k]:NaN),0);
  const value=formulas.get(key)(sum);
  return Number.isFinite(value)?value:null;
}

const extra={
  w:true,l:false,winpct:true,pf:true,pa:false,ppg:true,papg:false,yds:true,penyds:false,
  give:false,take:true,fumlost:false,elo:true,bt:true,g2:true,adjem:true,footrank:false
};
export function preference(key,metadata){
  if(/rank$/i.test(key))return false;
  if(/^q(1a|[1-4]|nf)[WL]$/.test(key))return key.endsWith('W');
  const base=key.replace(/Pg$/,'');
  const item=metadata.find(m=>m.key===base);
  if(item)return item.higherBetter;
  return Object.hasOwn(extra,base)?extra[base]:null;
}
export function resolveOrder(plan,metadata){
  if(plan.kind!=='teams'||!plan.sort||!['best','worst'].includes(plan.sortIntent))return plan;
  const key=plan.sort.replace(/^delta:/,'');
  const higher=preference(key,metadata);
  if(higher==null)throw Error('This measure has no preferred direction. Would you like the highest or lowest values?');
  return {...plan,direction:higher===(plan.sortIntent==='best')?'desc':'asc'};
}
