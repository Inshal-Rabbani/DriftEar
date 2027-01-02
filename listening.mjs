// Frozen sound lab evaluation. Does not change either deployed detector.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {RATE,DT,extract,analyze,detect} from './engine.mjs';
import {survey} from './track.mjs';

const cache=process.argv[2]??workerData?.cache;
const rows=JSON.parse(readFileSync(join(cache,'manifest.json'),'utf8'));
const groups=['song','speech','sound'];
const kinds=['control','switch','dip','mute'];
const sources=groups.map(g=>rows.filter(r=>r.domain===g));
function samples(row){
  const b=readFileSync(join(cache,row.index+'.f32'));
  if(b.length!==row.samples*4)throw Error(row.file);
  return new Float32Array(b.buffer,b.byteOffset,row.samples);
}
function center(x,n){
  const start=Math.floor((x.length-RATE*n)/2);
  if(start<0)throw Error('Clip too short');
  return x.subarray(start,start+RATE*n);
}
function edited(x,y,kind,t){
  if(kind==='control')return x;
  const z=x.slice(), fade=RATE*.02, i=t*RATE;
  if(kind==='switch'){
    // Switch at natural levels, interpolating across the first 20 ms to avoid a click.
    for(let j=i;j<z.length;j++){
      const a=Math.min(1,(j-i)/fade);
      z[j]=x[j]*(1-a)+a*y[j];
    }
  }else{
    const stop=kind==='dip'?z.length:i+.4*RATE;
    const gain=kind==='dip'?10**(-12/20):0;
    for(let j=i;j<stop;j++){
      const a=Math.min(1,(j-i)/fade,kind==='mute'?(stop-j)/fade:1);
      z[j]*=1-a*(1-gain);
    }
  }
  return z;
}
function score(x,reference){
  const markers=survey(x).markers.map(m=>m.time);
  try{
    const result=detect(analyze(extract(x),reference),'hybrid',.025);
    return {markers,events:result.events.map(e=>+(e.first*DT).toFixed(3))};
  }catch(e){
    if(!e.message.includes('almost silent'))throw e;
    return {markers,events:null};
  }
}
function processOne(r){
  const group=sources[groups.indexOf(r.domain)];
  const i=group.findIndex(a=>a.index===r.index);
  const partner=group[(i+({song:23,speech:173,sound:773})[r.domain])%group.length];
  if(r.source===partner.source || (r.domain==='sound'&&r.label===partner.label))
    throw Error('Donor overlap: '+r.file);
  const full=samples(r), donor=samples(partner);
  const clean=survey(full);
  const item={...r,natural_markers:clean.markers.length,quiet_pct:+(clean.quiet*100).toFixed(3)};
  const trials=[];
  for(const n of [5,10]){
    if(Math.min(full.length,donor.length)<n*RATE)continue;
    const t=n===5?3.5:6.5, ref=n===5?3:4;
    const x=center(full,n), y=center(donor,n);
    for(const kind of kinds){
      const z=edited(x,y,kind,t);
      const {markers,events}=score(z,ref);
      let energy=0, initialEnergy=0;
      for(let j=t*RATE;j<z.length;j++)energy+=(z[j]-x[j])**2;
      // Audit edits that fall in silence, without changing trial selection.
      for(let j=t*RATE;j<(t+.30)*RATE;j++)initialEnergy+=(z[j]-x[j])**2;
      const initialDb=10*Math.log10(Math.max(1e-12,initialEnergy/(.30*RATE)));
      const delta=10*Math.log10(Math.max(1e-12,energy/(z.length-t*RATE)));
      trials.push({file:r.file,domain:r.domain,seconds:n,reference:ref,at_s:t,condition:kind,
        donor:kind==='switch'?partner.file:'',difference_dbfs:delta.toFixed(2),
        changed_samples:Number(energy>0),initial_delta_dbfs:initialDb.toFixed(2),
        marker_onsets:markers.join('|'),event_onsets:events===null?'unavailable':events.join('|')});
    }
  }
  return {item,trials};
}
function csv(path,values){
  const keys=Object.keys(values[0]);
  const lines=[keys.join(',')];
  for(const obj of values){
    const row=keys.map(k=>String(obj[k]));
    if(row.some(s=>/[,\n"\r]/.test(s)))throw Error('Invalid identifier');
    lines.push(row.join(','));
  }
  writeFileSync(path,lines.join('\n')+'\n');
}
if(isMainThread){
  const dest=process.argv[3]||'.';
  const count=4;
  mkdirSync(dest,{recursive:true});
  const parts=await Promise.all(Array.from({length:count},(_,id)=>new Promise((resolve,reject)=>{
    const worker=new Worker(new URL(import.meta.url),{workerData:{id,count,cache}});
    worker.once('message',resolve);
    worker.once('error',reject);
    worker.on('exit',code=>{if(code)reject(Error('Worker exit '+code));});
  })));
  const results=parts.flat().sort((a,b)=>a.item.index-b.item.index);
  csv(join(dest,'listening_sources.csv'),results.map(r=>r.item));
  csv(join(dest,'listening_trials.csv'),results.flatMap(r=>r.trials));
  console.log(results.length+' sources, '+results.reduce((n,r)=>n+r.trials.length,0)+' inputs');
}else{
  const {id,count}=workerData;
  const results=[];
  for(const r of rows){
    if(r.index%count!==id)continue;
    results.push(processOne(r));
    if(id===0&&results.length%100===0)console.log('Processed through source '+r.index);
  }
  parentPort.postMessage(results);
}
