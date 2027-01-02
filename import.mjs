import { RATE } from './engine.mjs';
import { checkDuration, clock, maxBytes, maxSeconds, pcmWav, region, survey, trackCsv } from './track.mjs?v=2';

const $ = id => document.getElementById(id);
const formatDb = x => x<=-120 ? '−∞' : x.toFixed(1);
const player=$('original'), wave=$('wave'), seek=$('seek'), length=$('length');
let current, mic, importing=false, animation;

function feedback(text,failed=false) {
  $('importInfo').textContent=text;
  $('importInfo').hidden=!text;
  $('importInfo').classList.toggle('warning',failed);
}

function paint() {
  if(!current || !wave.clientWidth)return;
  const {info,part}=current;
  const w=wave.clientWidth,h=wave.clientHeight,d=Math.min(window.devicePixelRatio||1,2);
  if(wave.width!==Math.round(w*d)||wave.height!==Math.round(h*d)){
    wave.width=Math.round(w*d);wave.height=Math.round(h*d);
  }
  const ctx=wave.getContext('2d'), x=t=>t/info.seconds*w;
  ctx.setTransform(d,0,0,d,0,0);ctx.clearRect(0,0,w,h);
  ctx.fillStyle='#eee6e3';ctx.fillRect(x(part.start),0,x(part.end-part.start),h);
  const cursor=x(player.currentTime||0);
  const cols=Math.floor(w/3), peaks=info.peaks;
  const gain=.46*h/Math.max(.015,Math.max(...peaks));
  for(let i=0;i<cols;i++){
    let v=0;
    for(let j=Math.floor(i*peaks.length/cols);j<(i+1)*peaks.length/cols;j++) v=Math.max(v,peaks[j]);
    const height=Math.max(.7,v*gain);
    ctx.fillStyle=i*3<cursor?'#d23d0e':'#30192e';
    ctx.fillRect(i*3,h/2-height,2,height*2);
  }
  ctx.fillStyle='#ee4b16';
  for(const change of info.markers) ctx.fillRect(x(change.time)-1,0,2,7);
  ctx.fillRect(Math.min(w-2,cursor),0,2,h);
}
function refresh() {
  if(!current)return;
  const now=player.currentTime||0;
  seek.value=now;
  $('where').textContent=clock(now)+' / '+clock(current.info.seconds);
  seek.setAttribute('aria-valuetext',$('where').textContent);
  paint();
}
function clearTrack() {
  player.pause();cancelAnimationFrame(animation);
  player.removeAttribute('src');player.load();
  if(current) URL.revokeObjectURL(current.url);
  current=null;
  $('exportLabel').textContent='Export CSV';
  $('track').hidden=true;$('dropTrack').hidden=false;
  $('local')?.remove();$('changes').replaceChildren();$('file').value='';
  feedback('');
}
function setControls(locked) {
  for(const k of ['record','file','clearTrack','length','useTime','saveTrack','saveWav','trackPlay','seek']) $(k).disabled=locked;
  for(const b of $('changes').querySelectorAll('button'))b.disabled=locked;
}
function endTracks(stream) {
  for(const track of stream?.getTracks()||[]) track.stop();
}

export function initImport(lab) {
  function sync(locked=false){ setControls(locked||importing||Boolean(mic)); }
  function lock(on){
    lab.lock(on);
    sync(on);
  }
  function excerpt(offset) {
    if(!current)return;
    lab.stop();player.pause();
    const {samples,info}=current;
    const part=region(samples,offset,Number(length.value));
    current.part=part;
    const start=clock(part.start), end=clock(part.end);
    $('rangeInfo').textContent=info.seconds<5?
      'This clip is shorter than 5 seconds. Playback, level readings and WAV export are available.':
      'Inspecting '+start+' – '+end+' below. Spectrogram times start at zero for this excerpt.';
    $('inspectTools').hidden=length.options.length<2;
    $('useTime').hidden=part.samples.length===samples.length;
    $('saveWav').textContent=part.samples.length===samples.length?'Save WAV':'Save excerpt';
    $('saveWav').title='Download this excerpt as a 16 kHz mono WAV';
    refresh();
    lab.show(info.seconds>=5);
    if(info.seconds>=5) lab.load(part.samples,part.start);
    else lab.short();
  }
  function seekTo(time) {
    if(!current)return;
    lab.stop();
    player.currentTime=Math.max(0,Math.min(time,current.info.seconds));
    refresh();
  }
  function chooseMarker(time) {
    // A full-track marker only moves the playhead, leaving reference settings intact.
    if(current.part.samples.length===current.samples.length){seekTo(time);return;}
    const context=Math.min(6,Number(length.value)*.5);
    seekTo(time);
    excerpt(Math.max(0,time-context));
  }
  function showTrack(samples,info,file,url,recording) {
    clearTrack();
    current={samples,info,file,url};
    $('exportLabel').textContent='Clip CSV';
    $('filename').textContent=file.name;
    $('track').hidden=false;$('dropTrack').hidden=true;
    const stats=[
      ['Duration',clock(info.seconds)],['Peak',formatDb(info.peak)+' dBFS'],
      ['RMS',formatDb(info.rms)+' dBFS'],['Quiet time',(100*info.quiet).toFixed(1)+'%']
    ];
    $('fileStats').replaceChildren(...stats.map(([label,value])=>{
      const box=document.createElement('span'), val=document.createElement('b');
      val.textContent=value;box.append(label+' ',val);return box;
    }));
    length.replaceChildren();
    if(info.seconds<=90)length.add(new Option('Full recording',String(info.seconds)));
    for(const n of [5,10,15,30,60,90])if(n<info.seconds)length.add(new Option(n+' s',String(n)));
    if(info.seconds>90)length.value='60';
    if(info.first>1.0 && info.first+Number(length.value)>info.seconds){
      const best=[60,30,15,10,5].find(n=>n<=info.seconds-info.first);
      if(best)length.value=String(best);
    }
    const list=$('changes');
    if(info.markers.length){
      const label=document.createElement('span');label.textContent='Sound changes';list.append(label);
      for(const m of info.markers){
        const button=document.createElement('button');
        button.textContent=clock(m.time);
        button.title='Jump to '+clock(m.time)+' · '+(m.delta>0?'+':'')+m.delta.toFixed(1)+' dB level change';
        button.onclick=()=>chooseMarker(m.time);list.append(button);
      }
    }
    const option=new Option(recording?'Microphone':'My audio','local');
    option.id='local';$('scene').add(option);$('scene').value='local';
    seek.max=info.seconds;
    player.src=url;
    $('trackPlay').textContent='Play track';$('trackPlay').removeAttribute('data-playing');
    player.volume=.7;
    $('saveRecording').hidden=!recording;
    excerpt(info.first>.5?Math.max(0,info.first-.2):0);
    if(info.peak<=-100)feedback('This recording is nearly silent. Try a louder file or check your microphone.',true);
    else if(info.first>1 && current.part.start===0 && info.seconds>=10)
      feedback('A quiet opening can hide changes. Try a shorter excerpt beginning at an audible moment.');
  }
  async function openFile(file, recording=false) {
    if(!file||importing||mic||$('file').disabled)return;
    $('file').value='';
    if(!file.size||file.size>maxBytes) {
      feedback('Choose a nonempty audio file up to 100 MiB.',true);return;
    }
    importing=true;player.pause();lab.stop();lock(true);
    feedback('Reading audio on this device…');
    const url=URL.createObjectURL(file);
    let installed=false;
    try {
      // Check metadata first where available. Recorded WebM can lack a finite duration.
      const preflight=document.createElement('audio');
      const duration=await new Promise(resolve=>{
        const timer=setTimeout(()=>finish(NaN),3500);
        function finish(t){
          clearTimeout(timer);preflight.onloadedmetadata=preflight.onerror=null;
          preflight.removeAttribute('src');preflight.load();resolve(t);
        }
        preflight.onloadedmetadata=()=>finish(preflight.duration);
        preflight.onerror=()=>finish(NaN);preflight.preload='metadata';preflight.src=url;
      });
      if(duration>maxSeconds+.2&&Number.isFinite(duration))throw Error('This file is over 15 minutes. Choose a shorter recording.');
      const decoder=new OfflineAudioContext(1,1,RATE);
      const buffer=await decoder.decodeAudioData(await file.arrayBuffer());
      checkDuration(buffer.duration);
      const mono=new Float32Array(buffer.length);
      for(let i=0;i<buffer.numberOfChannels;i++) {
        const channel=buffer.getChannelData(i);
        for(let j=0;j<channel.length;j++)mono[j]+=channel[j]/buffer.numberOfChannels;
      }
      feedback('Measuring levels and finding sound changes…');
      await new Promise(done=>setTimeout(done,0));
      const info=survey(mono);
      importing=false;lock(false);
      showTrack(mono,info,file,url,recording);
      installed=true;
    } catch(e) {
      importing=false;lock(false);
      feedback(e.name==='EncodingError'||e.name==='NotSupportedError'?
        'This browser could not decode that file. Try a WAV or MP3.':e.message,true);
    } finally {
      if(!installed)URL.revokeObjectURL(url);
      $('file').value='';
    }
  }
  function save(url,name) {
    const link=document.createElement('a');
    link.href=url;link.download=name;link.click();
  }
  $('saveTrack').onclick=()=>{
    const url=URL.createObjectURL(new Blob([trackCsv(current.info)],{type:'text/csv;charset=utf-8'}));
    save(url,'driftear-track.csv');
    setTimeout(()=>URL.revokeObjectURL(url),10000);
  };
  $('saveWav').onclick=()=>{
    const url=URL.createObjectURL(new Blob([pcmWav(current.part.samples)],{type:'audio/wav'}));
    save(url,'driftear-'+current.part.start.toFixed(2)+'s.wav');
    setTimeout(()=>URL.revokeObjectURL(url),10000);
  };
  $('saveRecording').onclick=()=>save(current.url,current.file.name);
  $('clearTrack').onclick=()=>{lab.stop();clearTrack();lab.demo();};
  $('useTime').onclick=()=>excerpt(player.currentTime);
  length.onchange=()=>excerpt(player.currentTime);
  $('file').onchange=e=>openFile(e.target.files[0]);
  seek.oninput=()=>seekTo(Number(seek.value));
  $('trackPlay').onclick=async()=>{
    if(!player.paused){player.pause();return;}
    lab.stop();
    try {await player.play();}
    catch{feedback('The browser cannot play the source. Try the excerpt player or save the WAV.',true);}
  };
  player.onplay=()=>{
    $('trackPlay').textContent='Pause';$('trackPlay').setAttribute('data-playing','');
    function tick(){refresh();if(!player.paused) animation=requestAnimationFrame(tick);}
    cancelAnimationFrame(animation);tick();
  };
  player.onpause=()=>{
    cancelAnimationFrame(animation);
    $('trackPlay').textContent='Play track';$('trackPlay').removeAttribute('data-playing');refresh();
  };
  player.onseeked=refresh;
  new ResizeObserver(paint).observe(wave);
  for(const type of ['dragover','dragleave','drop'])document.addEventListener(type,event=>{
    if(type==='dragover'&&!event.dataTransfer.types.includes('Files'))return;
    if(type!=='dragleave')event.preventDefault();
    if(type==='dragleave'&&event.relatedTarget)return;
    const over=type==='dragover'&&!$('file').disabled;
    document.body.classList.toggle('overFile',over);
    if(type==='drop'&&event.dataTransfer.files.length) {
      if(event.dataTransfer.files.length!==1)feedback('Drop one recording at a time.',true);
      else openFile(event.dataTransfer.files[0]);
    }
  });
  function idle(session) {
    if(session!==mic)return;
    clearInterval(session.timer);endTracks(session.stream);mic=null;
    $('mic').hidden=true;lock(false);
  }
  function finish(cancel=false) {
    const session=mic;
    if(!session)return;
    if(!cancel)$('finishMic').disabled=true;
    session.cancel=cancel;
    clearInterval(session.timer);
    if(session.recorder?.state==='recording')session.recorder.stop();
    endTracks(session.stream);
    if(cancel){idle(session);feedback('Recording discarded.');}
    else $('micState').textContent='Preparing recording…';
  }
  $('record').onclick=async()=>{
    if(mic||importing)return;
    if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){
      feedback('Microphone recording is unavailable here. Use Open audio to choose a file.',true);return;
    }
    lab.stop();player.pause();feedback('');
    const session={};mic=session;lock(true);
    $('mic').hidden=false;$('micClock').textContent='0:00.0';
    $('micState').textContent='Waiting for microphone permission…';$('finishMic').disabled=true;
    try {
      const stream=await navigator.mediaDevices.getUserMedia({audio:true});
      if(mic!==session){endTracks(stream);return;}
      session.stream=stream;
      const recorder=new MediaRecorder(stream), chunks=[];
      session.recorder=recorder;
      recorder.ondataavailable=e=>{if(e.data.size&&!session.cancel)chunks.push(e.data);};
      recorder.onerror=()=>{session.cancel=true;idle(session);feedback('Recording interrupted. Check your microphone.',true);};
      recorder.onstop=()=>{
        if(session.cancel||session!==mic)return;
        const mime=chunks[0]?.type||recorder.mimeType;
        const ext=mime.includes('mp4')?'m4a':mime.includes('ogg')?'ogg':'webm';
        const file=new File(chunks,'Voice recording.'+ext,{type:mime});
        idle(session);openFile(file,true);
      };
      recorder.start(1000);
      const start=performance.now();
      $('micState').textContent='Recording · 5 min maximum';
      session.timer=setInterval(()=>{
        const t=(performance.now()-start)/1000;
        $('micClock').textContent=clock(t);$('finishMic').disabled=t<.5;
        if(t>=300)finish();
      },100);
    } catch {
      if(session!==mic)return;
      idle(session);feedback('Microphone unavailable. Check browser permission or open an audio file.',true);
    }
  };
  $('cancelMic').onclick=()=>finish(true);
  $('finishMic').onclick=()=>finish();
  window.addEventListener('pagehide',()=>{finish(true);player.pause();lab.stop();});
  return {sync,clearTrack,pause:()=>player.pause()};
}

