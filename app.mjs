import {initImport} from './import.mjs?v=2';
import {DT,RATE,detect,explain,isolate} from './engine.mjs';
import {clock} from './track.mjs?v=2';
import {scene} from './scenes.mjs';
import {heatmap,plot,coordinates} from './plot.mjs?v=41';

const $ = id => document.getElementById(id);
const map=$('map'), marker=$('cursor'), ref=$('reference');
const worker=new Worker('./worker.mjs?v=51',{type:'module'});
let residual,selectedFrame,audio,frames,model,analysis,img,position=0,ctx,source,raf,full=false,selection;
let startTime=0;
const sec=i=>(i*DT).toFixed(2)+' s';
const score=i=>analysis.ratios[i].toFixed(2)+'×';
const range=e=>sec(e.first)+' – '+sec(e.last+2);
const number=n=>String(n).padStart(2,'0');
const duration=()=>audio.length/RATE;
const error=msg=>{$('notice').textContent=msg;};
function ready(on) {
  for(const id of ['model','sense','reference','cursor','play','base','hear','solo','export','scene','file'])
    $(id).disabled=!on;
  for(const b of $('events').children)b.disabled=!on;
  studio.sync(!on);
}
function stop() {
  if(source){source.onended=null;source.stop();source=null;}
  cancelAnimationFrame(raf);
  full=false;
  for(const [id,text] of Object.entries({play:'Play clip',base:'Reference',hear:'Selection',solo:'Isolate added sound'})){
    $(id).textContent=text;$(id).removeAttribute('data-playing');
  }
}
function load(samples,offset=0) {
  startTime=offset;
  showDetail(true);
  stop();
  audio=samples;img=null;frames=null;model=null;analysis=null;selection=null;
  ref.replaceChildren();
  for(let n=3;n<=Math.min(15,Math.floor(duration()-1));n++)
    ref.add(new Option('First '+n+' s',String(n)));
  ref.value=duration()>=5.1?'4':'3';
  $('events').replaceChildren();
  map.getContext('2d').clearRect(0,0,map.width,map.height);
  refit(true);
}
function refit(first=false) {
  stop();residual=null;ready(false);error('Learning the reference sound…');
  // Transferring just the excerpt avoids cloning a long track's entire backing buffer.
  const input=first?audio.slice():undefined;
  worker.postMessage({audio:input,seconds:+ref.value}, first?[input.buffer]:[]);
}
function failure(msg) {
  ready(false);$('scene').disabled=false;$('file').disabled=false;
  ref.disabled=false; studio.sync(false); showDetail(false); $('config').hidden=false;
  $('count').textContent='No analysis available';
  $('events').replaceChildren();$('bands').replaceChildren();
  for(const key of ['meta','score','time','explanation','stamp','fit'])$(key).textContent='';
  $('eventname').textContent='Inspector';
  model=null;
  map.getContext('2d').clearRect(0,0,map.width,map.height);
  error(msg);
}
worker.onmessage=({data})=>{
  if(data.error){failure(data.error);return;}
  ({model,frames}=data);
  showDetail(true);
  if(!img)img=heatmap(frames);
  marker.max=frames.length-1;
  $('meta').textContent=duration().toFixed(1)+' s  ·  48 bands';
  $('fit').textContent=model.fitEnd+' fitting frames, '+(model.refEnd-model.fitEnd-1)+
    ' calibration frames and '+model.rank+' PCA directions. Each window spans 64 ms and advances by 32 ms.';
  ready(true); error(''); rescore();
};
worker.onerror=()=>failure('Could not start the model. Serve this folder over HTTP or open the hosted demo.');
function draw() {
  if(model && analysis && img)plot(map,img,model,analysis,position,duration());
}
function rescore() {
  stop();
  analysis=detect(model,$('model').value,+$('sense').value);
  const events=analysis.events;
  $('count').textContent=events.length+' detected event'+(events.length===1?'':'s');
  const list=$('events');list.replaceChildren();
  if(!events.length) list.textContent='No sustained changes crossed the selected threshold. Try another sensitivity or detector.';
  const peakMax=Math.max(1,...events.map(e=>analysis.ratios[e.peak]));
  events.forEach((e,i)=>{
    const b=document.createElement('button');
    b.className='event';
    b.innerHTML='<i>'+number(i+1)+'</i><span>'+range(e)+'<small>Peak at '+sec(e.peak+1)+'</small></span><b>'+score(e.peak)+'</b>';
    // Each trace uses the same vertical scale as the other events in this clip.
    const trace=document.createElementNS('http://www.w3.org/2000/svg','svg');
    const curve=document.createElementNS(trace.namespaceURI,'polyline');
    trace.setAttribute('viewBox','0 0 72 30');trace.setAttribute('aria-hidden','true');
    const samples=analysis.ratios.slice(e.first,e.last+1);
    curve.setAttribute('points',samples.map((v,j)=>[(1+70*j/(samples.length-1)).toFixed(2),
      (28-26*v/peakMax).toFixed(2)].join(',')).join(' '));
    curve.setAttribute('stroke','currentColor');curve.setAttribute('stroke-width','1.45');
    curve.setAttribute('fill','none');curve.setAttribute('stroke-linejoin','round');
    trace.append(curve);b.lastElementChild.before(trace);
    b.onclick=()=>{stop();inspect(e.peak);};
    list.append(b);
  });
  inspect(events[0]?.peak??model.start);
}
function move(i) {
  position=Math.min(frames.length-1,Math.max(0,Math.round(i)));
  marker.value=position;
  marker.style.setProperty('--progress',(100*position/Math.max(1,Number(marker.max)))+'%');
  marker.setAttribute('aria-valuetext',sec(position+1));
  $('stamp').textContent=sec(position+1);
  draw();
}
function inspect(i) {
  move(i);
  selectedFrame=position;
  const n=analysis.events.findIndex(e=>position>=e.first && position<=e.last);
  selection=analysis.events[n];
  Array.from($('events').children).forEach((b,k)=>b.setAttribute('aria-pressed',String(k===n)));
  const inRef=position<model.start;
  $('eventname').textContent=inRef?'Reference':selection?'Event '+number(n+1):'Inspection';
  $('time').textContent=sec(position+1);
  $('score').textContent=inRef?'—':score(position);
  $('score').classList.toggle('active',Boolean(selection));
  const changes=explain(frames,model,position);
  $('bands').replaceChildren();
  for (const b of changes.slice(0,3)){
    const row=document.createElement('div');row.className='band';
    row.innerHTML='<span>'+b.low+'–'+b.high+' Hz</span><span>'+(b.delta>0?'+':'')+
      b.delta.toFixed(1)+' dB</span><div><i class="'+(b.delta<0?'neg':'')+'" style="width:'+
      (100*b.z/Math.max(.01,changes[0].z))+'%"></i></div>';
    $('bands').append(row);
  }
  const atSource=startTime>0?'Track time '+clock(startTime+(position+1)*DT)+'. ':'';
  $('explanation').textContent=atSource+'Closest reference at '+
    sec(model.scores[position].nearest+1)+'. Ranked by change relative to normal variation.'+
    (analysis.method==='rms'?' Volume alone sets this score.':'');
}
async function play(target) {
  studio.pause();
  const playing=source && source.button===target;
  stop();
  move(selectedFrame);
  if(playing)return;
  try{
    ctx??=new AudioContext();
    await ctx.resume();
    stop();
    const total=duration(), near=(1+model.scores[position].nearest)*DT;
    const span=selection?Math.min((selection.last-selection.first+2)*DT+.16,model.seconds):.9;
    let start=selection?Math.max(0,selection.first*DT-.08):Math.max(0,(position+1)*DT-span/2);
    if(selection && (position+1)*DT>=start+span)start=Math.max(0,(position+1)*DT-span/2);
    if(target==='base')start=Math.min(model.seconds-span,Math.max(0,near-span/2));
    full=target==='play';
    if(full)start=0;
    const length=full?total:Math.min(span,total-start);
    const buffer=ctx.createBuffer(1,audio.length,RATE);
    if(target==='solo') residual??=isolate(audio,model.fitEnd);
    buffer.copyToChannel(target==='solo'?residual:audio,0);
    const gain=ctx.createGain(), now=ctx.currentTime;
    gain.gain.setValueAtTime(0,now);
    gain.gain.linearRampToValueAtTime(.65,now+.012);
    gain.gain.setValueAtTime(.65,now+length-.012);
    gain.gain.linearRampToValueAtTime(0,now+length);
    source=ctx.createBufferSource();source.buffer=buffer;source.button=target;
    source.connect(gain).connect(ctx.destination);
    const selected=selectedFrame;
    source.onended=()=>{stop();inspect(selected);};
    source.start(now,start,length);
    $(target).textContent='Stop';$(target).setAttribute('data-playing','');
    function tick(){
      if(!source)return;
      move((start+ctx.currentTime-now)/DT-1);
      raf=requestAnimationFrame(tick);
    }
    tick();
  }catch{stop();error('Playback is unavailable in this browser. The analysis still works.');}
}
function showDetail(show) {
  for(const id of ['inspector','eventPanel','config'])$(id).hidden=!show;
}
function demo(){
  $('scene').value='fan';
  load(scene('fan',4).samples);
}
const studio=initImport({
  load,stop,demo,show:showDetail,
  short(){
    model=frames=audio=analysis=img=residual=selection=null;
    error('');$('events').replaceChildren();$('fit').textContent='';
    worker.postMessage({clear:true});
  },
  lock(busy){
    ready(!busy&&Boolean(model));
    if(!busy) {
      $('scene').disabled=false;
      $('file').disabled=false;
      ref.disabled=false;
    }
  }
});

$('export').onclick=()=>{
  const data=['seconds,stage,detector,percentile,score,threshold,ratio,event,reference_seconds,band_low_hz,band_high_hz,delta_db,track_seconds'];
  let n=0;
  for(let i=0;i<frames.length;i++){
    const b=explain(frames,model,i)[0], s=model.scores[i], a=analysis;
    while(a.events[n] && a.events[n].last<i)n++;
    const hit=a.events[n]?.first<=i?n+1:0;
    const stage=i<model.fitEnd?'fit':i===model.fitEnd?'gap':i<model.refEnd?'calibrate':i<model.start?'gap':'test';
    data.push([((i+1)*DT).toFixed(3),stage,a.method,100*(1-a.tail),s[a.method],a.threshold,a.ratios[i],
      hit,((s.nearest+1)*DT).toFixed(3),b.low,b.high,b.delta,(startTime+(i+1)*DT).toFixed(3)].join(','));
  }
  const url=URL.createObjectURL(new Blob([data.join('\n')+'\n'],{type:'text/csv'}));
  const link=document.createElement('a');link.href=url;link.download='driftear-scores.csv';link.click();
  setTimeout(()=>URL.revokeObjectURL(url),3000);
};
map.onclick=e=>{
  if(!model || marker.disabled)return;
  stop();
  const {left,width}=coordinates(map);
  inspect((e.clientX-map.getBoundingClientRect().left-left)/width*duration()/DT-1);
};
ref.onchange=()=>refit();
$('model').onchange=$('sense').onchange=rescore;
$('scene').onchange=()=>{
  studio.clearTrack();
  load(scene($('scene').value,4).samples);
};
marker.oninput=()=>{stop();inspect(+marker.value);};
for (const id of ['play','base','hear','solo']) $(id).onclick=()=>play(id);
new ResizeObserver(draw).observe(map);
document.fonts.ready.then(draw);
load(scene('fan',4).samples);
