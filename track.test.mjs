import test from 'node:test';
import assert from 'node:assert/strict';
import { RATE } from './engine.mjs';
import { clock, region, survey, pcmWav, checkDuration, trackCsv } from './track.mjs';

test('Time display carries to the next minute at 60 seconds',()=>{
  assert.equal(clock(59.98),'1:00.0');
  assert.equal(clock(609.03),'10:09.0');
});
test('Short recordings, silence and maximum length have defined behavior',()=>{
  assert.throws(()=>checkDuration(.249));
  assert.throws(()=>checkDuration(900.1));
  assert.throws(()=>checkDuration(NaN));
  const silent=survey(new Float32Array(RATE/4));
  assert.equal(silent.quiet,1);
  assert.deepEqual(silent.markers,[]);
  assert.equal(silent.peak,-120);
  const file=new Float32Array(900*RATE);
  assert.equal(survey(file).seconds,900);
  const clip=region(file,898,60);
  assert.equal(clip.start,840);assert.equal(clip.end,900);
  assert.equal(clip.samples.length,60*RATE);
});
test('A sustained level change creates a marker but a constant signal does not',()=>{
  const samples=new Float32Array(30*RATE);
  for(let i=0;i<samples.length;i++)samples[i]=.5*Math.sin(2*Math.PI*400*i/RATE);
  assert.equal(survey(samples).markers.length,0);
  samples.fill(0,0,RATE*10);
  const info=survey(samples);
  assert.ok(info.markers.some(m=>Math.abs(m.time-10)<.11));
  assert.equal(info.first,10);
  assert.ok(Math.abs(info.quiet-1/3)<.001);
  assert.ok(Math.abs(info.peak+6.0206)<.01);
  assert.ok(Math.abs(info.rms-10*Math.log10(1/12))<.01);
});
test('A spectral shift at constant RMS also gives a marker',()=>{
  const tone=Float32Array.from({length:12*RATE},(_,i)=>.25*Math.sin(2*Math.PI*(i<6*RATE?150:3500)*i/RATE));
  assert.ok(survey(tone).markers.some(m=>Math.abs(m.time-6)<.11&&Math.abs(m.delta)<.01));
});
test('Track CSV includes changes, quiet windows and the exact partial end time',()=>{
  const samples=new Float32Array(RATE*4+17);
  samples.fill(.5,RATE*2);
  const [head,...rows]=trackCsv(survey(samples)).trim().split('\n').map(row=>row.split(','));
  assert.equal(head.length,8);
  assert.equal(rows.length,41);
  assert.ok(rows.every(row=>row.length===head.length));
  assert.deepEqual(rows[0],['0','0.1','-120.00','-120.00','1','0','','']);
  assert.equal(rows[20][5],'1');
  assert.ok(Number(rows[20][6])>0);
  assert.equal(rows[20][2],'-6.02');
  assert.equal(Number(rows.at(-1)[1]),samples.length/RATE);
});
test('Excerpt selection is bounded and PCM export preserves size and sign',()=>{
  const src=new Float32Array(RATE*150);
  const clip=region(src,12.25,300);
  assert.equal(clip.start,12.25);
  assert.equal(clip.samples.length,90*RATE);
  const v=new DataView(pcmWav([-2,-.5,0,.5,2]));
  assert.equal(v.byteLength,54);
  assert.equal(v.getUint32(24,true),RATE);
  assert.equal(v.getUint32(40,true),10);
  assert.deepEqual([0,1,2,3,4].map(i=>v.getInt16(44+i*2,true)),[-32768,-16384,0,16384,32767]);
});
