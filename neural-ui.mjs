import {features, levels, predict, readModels} from './neural.mjs';

const $ = id=>document.getElementById(id);
const put=(id,text)=>{ $(id).textContent=text; };
const fmt=x=>x.toLocaleString('en-US');
const pct=x=>(100*x).toFixed(2)+'%';
const names={fan:'Fan',pump:'Pump',slider:'Slide rail',valve:'Valve',ToyCar:'Toy car',ToyConveyor:'Toy conveyor'};
const metrics={accuracy:'Accuracy',recall:'Recall',fpr:'False alarm rate',balanced_accuracy:'Balanced accuracy'};
const node=(tag,text,cls='')=>{
  const e=document.createElement(tag);
  if(cls) e.className=cls;
  if(text!==null) e.textContent=text;
  return e;
};
async function get(url,binary=false) {
  const r=await fetch(url);
  if (!r.ok) throw Error('File unavailable: '+url);
  return binary?r.arrayBuffer():r.json();
}
let data, examples, token=0, last;
const cache=new Map();
const selected=()=>[$('mode').value+'_'+$('cut').value,$('baseline').value];
const getText=id=>$(id).selectedOptions[0].text;

function compare() {
  const g=$('cohort').value, [mode,base]=selected(), view=data.summary[g];
  const r=view[mode], old=view[base];
  put('population',fmt(r.n)+' matched recordings  ·  '+fmt(r.tp+r.fn)+' anomalous  ·  '+fmt(r.tn+r.fp)+' normal');
  const cards=[];
  for(const [field,label] of Object.entries(metrics)) {
    const delta=(r[field]-old[field])*100;
    const cls=delta===0?'':(field==='fpr'?delta<0:delta>0)?'better':'worse';
    const div=node('div',null), line=node('p',null);
    line.append(node('span',pct(old[field])+'  →  '),node('b',(delta>0?'+':'')+delta.toFixed(2)+' pp',cls));
    div.append(node('h3',label),node('strong',pct(r[field])),line);
    cards.push(div);
  }
  $('kpis').replaceChildren(...cards);
  const measure=$('measure').value;
  for (const [m,title] of Object.entries(names)) {
    const btn=$('select-'+m), table=data.summary[m];
    const x=table[base][measure], y=table[mode][measure];
    const bars=node('span',null,'tracks'), labels=node('span',null,'labels');
    for(const v of [x,y]) {
      const track=node('i',null), value=node('em',null);
      value.style.width=pct(v);
      track.append(value); bars.append(track); labels.append(node('span',(100*v).toFixed(1)+'%'));
    }
    btn.replaceChildren(node('span',title),bars,labels);
    btn.setAttribute('aria-label',title+' '+metrics[measure]+', original '+pct(x)+', selected '+pct(y));
    btn.setAttribute('aria-pressed',String(g===m));
  }
  put('which',getText('cohort'));
  const counts=[['tp','Detected faults'],['fn','Missed faults'],['fp','False alarms'],['tn','Correct rejections']];
  $('matrix').replaceChildren(...counts.map(([k,txt])=>{
    const cell=node('div',txt);cell.prepend(node('b',fmt(r[k])));return cell;
  }));
  $('miniStats').replaceChildren(...[['precision','Precision'],['f1','F1'],['auc','ROC AUC']].map(([k,name])=>{
    const cell=node('span',name);cell.append(node('b',k==='precision'?pct(r[k]):r[k].toFixed(3)));return cell;
  }));
  put('tradeoff','Original → selected model. False alarms went from '+fmt(old.fp)+' to '+fmt(r.fp)+
      '. Missed faults went from '+fmt(old.fn)+' to '+fmt(r.fn)+'. Changes above are in percentage points (pp).');
  $('operating').replaceChildren(...levels.map(p=>{
    const v=view[$('mode').value+'_'+p];
    const tr=node('tr',null,p===Number($('cut').value)?'focus':'');
    const cells=['P'+p,pct(v.accuracy),pct(v.recall),fmt(v.fp)+' ('+pct(v.fpr)+')',fmt(v.fn),v.f1.toFixed(3)];
    cells.forEach((c,i)=>tr.append(node(i?'td':'th',c)));
    return tr;
  }));
}

function bindReport() {
  for(const [id,label] of Object.entries(names)) {
    $('cohort').add(new Option(label,id)); $('kind').add(new Option(label,id));
    const btn=node('button',label);
    btn.id='select-'+id;
    btn.onclick=()=>{ $('cohort').value=$('cohort').value===id?'all':id;compare(); };
    $('families').append(btn);
  }
  for(const id of ['cohort','mode','cut','baseline','measure']) $(id).onchange=compare;
  $('reset').onclick=()=>{
    for(const id of ['cohort','mode','baseline','measure']) $(id).selectedIndex=0;
    $('cut').value='90'; compare();
  };
  compare();
}

function wav(buffer, expected) {
  const v=new DataView(buffer);
  const id=i=>String.fromCharCode(...new Uint8Array(buffer,i,4));
  const bad='Use a 16 kHz mono WAV in uncompressed 16-bit PCM format.';
  if(v.byteLength<44 || id(0)!=='RIFF' || id(8)!=='WAVE') throw Error(bad);
  let ok=false, samples=null;
  for(let p=12;p+8<=buffer.byteLength;) {
    const n=v.getUint32(p+4,true), start=p+8;
    if(start+n>buffer.byteLength) throw Error('Truncated WAV.');
    if(id(p)==='fmt ' && n>=16) {
      ok=v.getUint16(start,true)===1 && v.getUint16(start+2,true)===1 &&
         v.getUint32(start+4,true)===16000 && v.getUint16(start+14,true)===16;
    }
    if(id(p)==='data') {
      if(n!==expected*32000) throw Error('Use exactly '+expected+' seconds of 16 kHz mono PCM16 audio.');
      samples=Float64Array.from({length:n/2},(_,i)=>v.getInt16(start+i*2,true)/32768);
    }
    p=start+n+n%2;
  }
  if(!ok || !samples) throw Error(bad);
  if(!samples.some(v=>v!==0)) throw Error('The recording contains only silence.');
  return samples;
}

async function models(machine) {
  if(!cache.has(machine)) {
    const obj=data.models[machine];
    const buf=await get(machine+'.dear?v='+obj.sha256.slice(0,12),true);
    if(globalThis.crypto?.subtle) {
      const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',buf));
      if(Array.from(digest,x=>x.toString(16).padStart(2,'0')).join('')!==obj.sha256)
        throw Error('Model integrity check failed. Reload the page.');
    }
    cache.set(machine,readModels(buf));
  }
  return cache.get(machine);
}
const duration=m=>m==='ToyCar'?11:10;
function clearScan() {
  token++; last=null; $('outcome').hidden=true;
  const m=$('kind').value, id=$('device').value;
  const [fit,scale,cal]=data.models[m].devices[id].counts;
  put('trained',fmt(fit)+' fit  ·  '+fmt(scale)+' score scaling  ·  '+fmt(cal)+' cutoff calibration');
  put('format',duration(m)+' s · 16 kHz mono · PCM16 WAV. Your audio stays on this device.');
  put('scanStatus','Select an example or open a matching WAV.');
}
function changeKind() {
  const ids=Object.keys(data.models[$('kind').value].devices).sort();
  $('device').replaceChildren(...ids.map(id=>new Option('ID '+id,id)));
  clearScan();
}
function verdict() {
  if(!last) return;
  const {result,source,truth}=last;
  const t=result.thresholds[levels.indexOf(Number($('sensitivity').value))];
  const flag=result.score>t;
  put('scanStatus',source);
  put('answer',flag?'Flagged':'No alarm');
  $('answer').classList.toggle('worse',flag);
  put('scoreNow',result.score.toFixed(3)); put('threshold',t.toFixed(3));
  const correct=(truth==='anomaly')===flag;
  put('truth',truth?'Dataset label: '+(truth==='anomaly'?'anomalous':'normal')+' · '+(correct?'Correct':flag?'False alarm':'Missed fault'):
      'A score above the cutoff triggers an alarm. The score is not a probability.');
  $('views').replaceChildren(...['Frequency spectrum','Short bursts and variation','Repetition and rhythm'].map((label,i)=>{
    const e=node('div',label);e.append(node('b',result.parts[i].toFixed(2)));return e;
  }));
  $('outcome').hidden=false;
}
async function scan(label,file) {
  clearScan();
  const m=$('kind').value,id=$('device').value,req=token;
  put('scanStatus','Preparing the recording and device model…');
  try {
    let row,source;
    if(file) {
      if(file.size>2*1024*1024) throw Error('Use a WAV under 2 MiB.');
      row=features(wav(await file.arrayBuffer(),duration(m)));
      source=file.name;
    } else {
      examples??=await get('example_features.json');
      const ex=examples[m+'/'+id+'/'+label];
      row=ex.features; source=ex.filename;
    }
    if(req!==token) return;
    const bank=await models(m);
    if(req!==token) return;
    last={result:predict(row,bank[id]),source,truth:label}; verdict();
  } catch(err) { if(req===token) put('scanStatus',err.message); }
}
function route() {
  const scanner=location.hash==='#scanner';
  $('scanner').hidden=!scanner; $('benchmark').hidden=scanner;
  $(scanner?'tabScanner':'tabResults').setAttribute('aria-current','page');
  $(scanner?'tabResults':'tabScanner').removeAttribute('aria-current');
}
try {
  data=await get('neural_metrics.json');
  bindReport(); changeKind();
  $('kind').onchange=changeKind; $('device').onchange=clearScan;
  $('sensitivity').onchange=verdict;
  $('healthy').onclick=()=>scan('normal');
  $('fault').onclick=()=>scan('anomaly');
  $('audio').onchange=e=>{
    const file=e.target.files[0]; e.target.value='';
    if(file) scan(null,file);
  };
  $('loading').hidden=true; route(); window.addEventListener('hashchange',route);
} catch(err) { put('loading','Results unavailable. '+err.message); }
