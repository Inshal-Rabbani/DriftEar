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
  put('tradeoff','False alarms went from '+fmt(old.fp)+' to '+fmt(r.fp)+
      '. Missed faults went from '+fmt(old.fn)+' to '+fmt(r.fn)+'. Changes above are in percentage points (pp).');
  $('operating').replaceChildren(...levels.map(p=>{
    const v=view[$('mode').value+'_'+p];
    const tr=node('tr',null,p===Number($('cut').value)?'focus':'');
    const cells=['P'+p,pct(v.accuracy),pct(v.recall),fmt(v.fp)+' ('+pct(v.fpr)+')',fmt(v.fn),v.f1.toFixed(3)];
    cells.forEach((c,i)=>tr.append(node(i?'td':'th',c)));
    return tr;
  }));
  // Put the four cutoffs across the top on phones, with one metric per row.
  const compact=$('compact');
  if(compact) {
    const fields=[['Cutoff',(_,p)=>'P'+p],['Accuracy',v=>pct(v.accuracy)],['Recall',v=>pct(v.recall)],
      ['False alarms',v=>fmt(v.fp)],['False alarm %',v=>pct(v.fpr)],['Missed faults',v=>fmt(v.fn)],['F1',v=>v.f1.toFixed(3)]];
    compact.replaceChildren(...fields.map(([title,format],i)=>{
      const tr=node('tr',null), heading=node('th',title);
      heading.scope='row'; tr.append(heading);
      for(const p of levels){
        const value=format(view[$('mode').value+'_'+p],p);
        const cell=node(i?'td':'th',value,p===Number($('cut').value)?'focus':'');
        if(!i) cell.scope='col';
        tr.append(cell);
      }
      return tr;
    }));
  }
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
// Line drawings identify the selected profile. They are independent of the measured scores.
function drawProfile(kind) {
  const repeat=(n,item)=>Array.from({length:n},(_,i)=>'<g transform="rotate('+(360*i/n)+')">'+item+'</g>').join('');
  const ring=(r)=>'<circle r="'+r+'"/>';
  const bolt='<circle cy="-72" r="2.3"/>';
  const ink='<circle r="7" fill="currentColor"/>';
  const accent='<circle r="4.5" fill="#ee4b16" stroke="none"/>';
  const wheel='<circle r="23"/><circle r="15"/>'+repeat(5,'<path d="M0 -5V-15"/>')+ink+accent;
  const drawings={
    fan:'<rect x="-84" y="-84" width="168" height="168" rx="20"/>'+repeat(4,'<circle cx="70" cy="70" r="4"/>')+ring(77)+ring(73)+
      repeat(7,'<path d="M-9 -18C-12 -37 -5 -68 22 -64Q46 -55 41 -42Q18 -40 11 -16Z" fill="#ede7e3"/>')+ring(20)+ring(16)+ink+accent,
    pump:ring(78)+ring(71)+repeat(12,'<circle cy="-74.5" r="1.8"/>')+
      repeat(9,'<path d="M0 -22C-28 -36 -39 -43 -32 -58M3 -22Q-22 -42 -15 -63"/>')+ring(66)+ring(22)+ring(14)+ink+accent,
    valve:'<path d="M-89 -26H89V26H-89ZM-100 -36H-89V36H-100ZM89 -36H100V36H89Z"/><circle fill="#faf8f3" r="76"/>'+ring(69)+repeat(6,'<path d="M-5 -18L-8 -68H8L5 -18" fill="#eeeae6"/>')+ring(18)+ink+accent,
    slider:'<rect x="-110" y="-48" width="220" height="96" rx="4"/><path d="M-110 -41H110M-110 41H110M-110 -15H110M-110 15H110"/>'+
      repeat(2,'<circle cx="-94" cy="0" r="5"/><circle cx="-73" cy="0" r="5"/>')+
      '<rect x="-53" y="-69" width="106" height="138" rx="6" fill="#faf8f3"/><path d="M-42 -69V69M42 -69V69M-28 -69V69M28 -69V69"/>'+repeat(4,'<circle cx="35" cy="35" r="4"/>')+ring(12)+accent,
    ToyCar:'<path d="M-96 22H-111V-13L-78 -20L-49 -52H27L64 -19L99 -10L112 12V22H92M-42 22H39M-41 -43H-14V-18H-65ZM-6 -43H24L51 -18H-6ZM-12 -17V14H34M-2 -9H9"/><g transform="translate(-69 21)">'+wheel+'</g><g transform="translate(66 21)">'+wheel+'</g>',
    ToyConveyor:'<path d="M-96 9H96A26 26 0 0 1 96 61H-96A26 26 0 0 1 -96 9ZM-71 61V78H-60V61M71 61V78H60V61M-45 8V-55H26V8M-19 -55V-35H0V-55M-36 -4H-23" />'+[-94,-47,0,47,94].map(x=>'<g transform="translate('+x+' 35) scale(.82)">'+wheel+'</g>').join('')
  };
  $('deviceArt').innerHTML='<svg viewBox="-155 -110 310 220" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round">'+
    '<g stroke="#a997a0" stroke-width=".8"><path stroke-dasharray="3 4" d="M-146 0H146M0 -105V105"/>'+
    repeat(4,'<path d="M-95 -86V-95H-86"/>')+'</g>'+drawings[kind]+'</svg>';
}


function clearScan() {
  token++; last=null;
  $('standby').hidden=false;
  $('scanStatus').classList.remove('error'); $('outcome').hidden=true;
  const m=$('kind').value, id=$('device').value;
  const [fit,scale,cal]=data.models[m].devices[id].counts;
  put('deviceName',names[m]+' / '+id);
  put('trained',fmt(fit)+' fit  ·  '+fmt(scale)+' scaling  ·  '+fmt(cal)+' calibration');
  drawProfile(m);
  put('format',duration(m)+' s · 16 kHz mono · PCM16');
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
  $('standby').hidden=true;
  const lo=Math.min(0,result.score,t),hi=Math.max(0,result.score,t);
  const scale=v=>(6+88*(v-lo)/Math.max(.001,hi-lo))+'%';
  $('meterBar').style.width=scale(result.score);
  $('meterLine').style.left=scale(t);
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
  } catch(err) { if(req===token) { $('scanStatus').classList.add('error'); put('scanStatus',err.message); } }
}
function route() {
  const scanner=location.hash==='#scanner';
  document.title='DriftEar · '+(scanner?'Machine scanner':'Model comparison');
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
  const drop=$('drop');
  for(const ev of ['dragover','dragleave','drop']) drop.addEventListener(ev,e=>{
    e.preventDefault();
    drop.classList.toggle('over',ev==='dragover');
    if(ev==='drop' && e.dataTransfer.files.length) scan(null,e.dataTransfer.files[0]);
  });
  $('loading').hidden=true; route(); window.addEventListener('hashchange',route);
} catch(err) { put('loading','Results unavailable. '+err.message); }
