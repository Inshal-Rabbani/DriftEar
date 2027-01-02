// Whole-file overview. The machine classifier never receives these measurements.
import { RATE } from './engine.mjs';

export const maxBytes = 100 * 1024 * 1024;
export const maxSeconds = 15 * 60;
const hop = RATE / 10;
const db = power => 10 * Math.log10(Math.max(1e-12, power));

export function clock(seconds) {
  const ticks = Math.round(10 * Math.max(0, seconds));
  return String(Math.floor(ticks / 600)) + ':' +
    String(Math.floor(ticks / 10) % 60).padStart(2, '0') + '.' + ticks % 10;
}

export function checkDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds < .25 || seconds > maxSeconds)
    throw Error('Choose audio between 0.25 seconds and 15 minutes.');
}

// Measure 100 ms windows. Two one-pole filters separate coarse low, mid and high content.
// Compare adjacent contexts so a quiet intro does not define the entire track.
export function survey(samples) {
  const seconds = samples.length / RATE;
  checkDuration(seconds);
  const width = Math.min(2500, samples.length);
  const peaks = new Float32Array(width);
  let peak = 0, total = 0, quiet = 0, first = -1, slow = 0, fast = 0;
  const rows = [], levels = [];
  const a = 1 - Math.exp(-2 * Math.PI * 250 / RATE);
  const b = 1 - Math.exp(-2 * Math.PI * 2500 / RATE);
  for (let i=0; i<samples.length; i+=hop) {
    const end = Math.min(i+hop, samples.length), size = end-i;
    let e=0, lo=0, mid=0, hi=0, localPeak=0;
    for (let j=i; j<end; j++) {
      const x=samples[j], v=Math.abs(x);
      if (!Number.isFinite(v)) throw Error('Invalid audio samples.');
      const bin=Math.floor(j*width/samples.length);
      if (v>peaks[bin]) peaks[bin]=v;
      if (v>localPeak) localPeak=v;
      slow+=a*(x-slow);
      fast+=b*(x-fast);
      lo+=slow*slow;
      mid+=(fast-slow)**2;
      hi+=(x-fast)**2;
      e+=x*x;
    }
    peak=Math.max(peak,localPeak);
    total+=e;
    const level=db(e/size);
    levels.push({rms:level,peak:db(localPeak*localPeak),quiet:level < -50});
    if (level < -50) quiet+=size;
    if (first<0 && level > -65) first=i/RATE;
    // Floor very quiet bins so low-level codec noise does not dominate.
    rows.push([level,db(lo/size),db(mid/size),db(hi/size)].map(v=>Math.max(-65,v)));
  }
  const span=Math.min(12,Math.floor(rows.length/4));
  const candidates=[];
  if (span>=2) {
    for(let i=span;i+span<=rows.length;i++) {
      const diff=[0,0,0,0];
      for(let j=0;j<span;j++)
        for(let k=0;k<4;k++) diff[k]+=(rows[i+j][k]-rows[i-1-j][k])/span;
      const contrast=Math.hypot(diff[0],diff[1],diff[2],diff[3])/2;
      if (contrast>=4) candidates.push({time:i/10,contrast,delta:diff[0]});
    }
  }
  const markers=[];
  const distance=Math.max(1.5,Math.min(12,seconds/20));
  for (const c of candidates.sort((x,y)=>y.contrast-x.contrast)) {
    if(markers.every(m=>Math.abs(m.time-c.time)>=distance)) markers.push(c);
    if(markers.length===8) break;
  }
  markers.sort((x,y)=>x.time-y.time);
  return {seconds,peaks,levels,first:Math.max(0,first),markers,quiet:quiet/samples.length,
          peak:db(peak*peak),rms:db(total/samples.length)};
}

// One row per measured window including a partial final window. A change
// describes the boundary at the start of the row, not the previous row.
export function trackCsv({levels,markers,seconds}) {
  const changes=new Map(markers.map(m=>[Math.round(m.time*10),m]));
  const lines=['start_seconds,end_seconds,rms_dbfs,peak_dbfs,quiet,change,level_delta_db,contrast_db'];
  levels.forEach(({rms,peak,quiet},i)=>{
    const m=changes.get(i);
    lines.push([i/10,Math.min((i+1)/10,seconds),rms.toFixed(2),peak.toFixed(2),
      Number(quiet),Number(!!m),m?.delta.toFixed(2)??'',m?.contrast.toFixed(2)??''].join(','));
  });
  return lines.join('\n')+'\n';
}

// Always keep the requested window in bounds, including near the end of a track.
export function region(samples, offset, length) {
  if(!Number.isFinite(offset) || !Number.isFinite(length)) throw Error('Invalid time.');
  const count=Math.min(samples.length,Math.round(RATE*Math.max(5,Math.min(length,90))));
  const from=Math.max(0,Math.min(samples.length-count,Math.round(offset*RATE)));
  return {start:from/RATE, end:(from+count)/RATE, samples:samples.subarray(from,from+count)};
}

export function pcmWav(samples) {
  const buffer=new ArrayBuffer(44+samples.length*2);
  const v=new DataView(buffer);
  function tag(pos, text) { for(let i=0;i<text.length;i++) v.setUint8(pos+i,text.charCodeAt(i)); }
  tag(0,'RIFF');v.setUint32(4,buffer.byteLength-8,true);tag(8,'WAVE');tag(12,'fmt ');
  v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);
  v.setUint32(24,RATE,true);v.setUint32(28,RATE*2,true);
  v.setUint16(32,2,true);v.setUint16(34,16,true);tag(36,'data');
  v.setUint32(40,samples.length*2,true);
  for(let i=0;i<samples.length;i++)
    v.setInt16(44+2*i,Math.max(-32768,Math.min(32767,Math.round(samples[i]*32768))),true);
  return buffer;
}

