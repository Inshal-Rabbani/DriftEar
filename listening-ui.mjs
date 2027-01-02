const $=id=>document.getElementById(id);
const text=(id,value)=>{$(id).textContent=value;};
const fmt=n=>Number(n).toLocaleString('en-US');
const pct=n=>(100*n).toFixed(2)+'%';
const names={pooled:'All available',song:'Songs',speech:'Speech',sound:'Everyday sounds'};
const edits={switch_hits:'Source switch',dip_hits:'Volume drop',mute_hits:'Brief mute'};
let rows;
function bar(name,value,domain){
  const line=document.createElement(domain?'button':'div');
  line.className='machine';
  if(domain){
    line.setAttribute('aria-pressed',String($('group').value===domain));
    line.onclick=()=>{$('group').value=domain;render();$('groups').querySelector('[aria-pressed=true]').focus({preventScroll:true});};
  }
  const label=document.createElement('span'),track=document.createElement('span');
  label.textContent=name;
  track.className='track';
  const fill=document.createElement('i');
  fill.style.width=pct(value);
  track.append(fill);
  const score=document.createElement('b');
  score.textContent=pct(value);
  line.append(label,track,score);
  return line;
}
function render(){
  const seconds=$('length').value,detector=$('which').value,tolerance=$('window').value;
  const subset=rows.filter(r=>r.seconds===seconds&&r.detector===detector&&r.tolerance===tolerance);
  const short=seconds==='5';
  $('group').querySelector('[value=sound]').disabled=!short;
  if(!short&&$('group').value==='sound')$('group').value='pooled';
  const selected=subset.find(r=>r.domain===$('group').value);
  const n=Number(selected.usable),missing=Number(selected.unavailable);
  text('ba',pct(selected.balanced));
  text('hits',pct(selected.recall));
  text('hitCount',fmt(selected.hits)+' of '+fmt(3*n)+' edit attempts');
  text('fp',pct(selected.control_rate));
  text('flagCount',fmt(selected.control_flags)+' of '+fmt(n)+' originals');
  text('used',fmt(n));
  text('coverage',missing?fmt(missing)+' quiet openings excluded':'All selected clips scored');
  text('status',(short?'5 s clips · All three audio groups available.':'10 s clips · Only songs and speech with enough audio.')+
    (detector==='event'?' First '+(short?'3':'4')+' s set the reference.':' Markers compare nearby windows.'));
  const order=['song','speech','sound','pooled'];
  $('groups').replaceChildren(...order.filter(g=>subset.some(r=>r.domain===g))
    .map(g=>bar(names[g],subset.find(r=>r.domain===g).balanced,g)));
  $('edits').replaceChildren(...Object.entries(edits).map(([k,name])=>bar(name,selected[k]/n)));
  const target=short?'3.5':'6.5';
  const rule=tolerance==='any'?'anywhere in the clip':'within '+tolerance+' s of that point';
  text('story','Each edit starts at '+target+' s. We count a flag '+rule+' and check the same window in the original. Natural pauses and transitions can also trigger a flag.');
  text('paired','Of '+fmt(selected.hits)+' flagged edits, '+fmt(selected.new_hits)+' had no matching flag in the original. '+fmt(selected.missed)+' edits went undetected.');
  $('values').hidden=false;
}
try{
  const r=await fetch('listening_metrics.csv');
  if(!r.ok)throw Error('Missing results');
  const [header,...values]=(await r.text()).trim().split(/\r?\n/);
  const keys=header.split(',');
  rows=values.map(v=>Object.fromEntries(v.split(',').map((value,i)=>[keys[i],value])));
  if(rows.length!==56)throw Error('Incomplete results');
  for(const select of document.querySelectorAll('#options select'))select.onchange=render;
  render();
}catch{
  text('status','Results could not load. Open the study above or download the summary CSV.');
}
