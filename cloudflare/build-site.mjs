// Wrangler runs this before dev and deploy. Only publish files used by the browser.
import {mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const output=join(root,'dist/dynasty');
const read=path=>readFileSync(join(root,path));
const json=path=>JSON.parse(read(path));
const files=new Map();
const add=(path,content=read(path))=>files.set(path,content);
const addJSON=(path,value)=>add(path,JSON.stringify(value)+'\n');

add('index.html');
add('_headers',read('cloudflare/_headers'));
for(const folder of ['assets','assets/views']){
  for(const file of readdirSync(join(root,folder),{withFileTypes:true})){
    if(file.isFile() && /^[\w-]+\.(js|css|webp)$/.test(file.name))add(folder+'/'+file.name);
  }
}
const manifest=json('data/seasons.json');
const seasons=manifest.seasons.filter(s=>s.published===true);
const years=new Set(seasons.map(s=>s.id));
if(manifest.schemaVersion!==1 || years.size!==seasons.length || !years.has(manifest.defaultSeason)){
  throw Error('Check the published seasons and default year in data/seasons.json.');
}
addJSON('data/seasons.json',{...manifest,seasons});
for(const {id,dataPath} of seasons){
  if(!/^\d{4}$/.test(id)||dataPath!=='data/seasons/'+id+'/season.json')throw Error('Invalid season path.');
  const bytes=read(dataPath), season=JSON.parse(bytes);
  if(String(season.season)!==id || season.metadata?.id!==id || season.metadata.status!=='finalized' || !season.scoreboard?.length){
    throw Error('Missing or unfinished season '+id);
  }
  add(dataPath,bytes);
  const stats='data/seasons/'+id+'/inputs/national-regular-stats.json';
  if(Object.hasOwn(season.sourceChecksums,stats))add(stats);
}
const comparisons=json('data/comparisons.json');
addJSON('data/comparisons.json',{...comparisons,
  comparisons:comparisons.comparisons.filter(c=>c.seasons.every(year=>years.has(year)))});

// Rebuild from scratch so a removed season cannot remain in a later deployment.
rmSync(output,{recursive:true,force:true});
for(const [path,bytes] of files){
  const target=join(output,path);
  mkdirSync(dirname(target),{recursive:true});
  writeFileSync(target,bytes);
}
console.log('Packaged '+files.size+' public files for Dynasty HQ ('+[...years].join(', ')+').');
