import assert from 'node:assert/strict';
import {test} from 'node:test';
import {extract, analyze, detect, explain, isolate, limits, RATE, DT, BANDS} from './engine.mjs';
import {scene} from './scenes.mjs';
import {report} from './benchmark.mjs';

const audio=scene('fan',4).samples, frames=extract(audio), model=analyze(frames);
const signal=()=>Float32Array.from({length:RATE*8},(_,i)=>
  .18*Math.sin(2*Math.PI*500*i/RATE)+(i>=RATE*5?.11*Math.sin(2*Math.PI*2500*i/RATE):0));

test('the spectrum locates a 500 Hz sinusoid',()=>{
  const bins=extract(signal())[5].db;
  const k=bins.indexOf(Math.max(...bins));
  assert.equal(bins.length,BANDS);
  assert.ok(limits[k]<=500 && limits[k+1]>=500);
});
test('the fitting, calibration and test windows do not share samples',()=>{
  assert.ok((model.fitEnd+1)*DT<model.seconds);
  assert.ok((model.refEnd+1)*DT<=model.start*DT+1e-9);
  assert.ok(model.scores.every(x=>x.nearest<model.fitEnd));
  assert.ok(model.rank>0 && model.rank<=6);
});
test('future changes do not affect the model or threshold',()=>{
  const muted=audio.slice();
  muted.fill(0, RATE*4);
  const other=analyze(extract(muted));
  assert.deepEqual(other.mean,model.mean);
  assert.equal(detect(other).threshold,detect(model).threshold);
});
test('each generated fan interval has a detected peak',()=>{
  const {events}=detect(model);
  assert.equal(events.length,3);
  for (const [a,b] of scene('fan',4).truth)
    assert.ok(events.some(e=>a<=(e.peak+1)*DT && (e.peak+1)*DT<=b));
});
test('steady demo has no sustained alerts',()=>{
  assert.equal(detect(analyze(extract(scene('steady',4).samples))).events.length,0);
});
test('inspector identifies an added frequency',()=>{
  const f=extract(signal()), m=analyze(f);
  const changed=explain(f,m,200)[0];
  assert.ok(changed.low<=2500 && changed.high>=2500 && changed.delta>30);
  assert.ok(detect(m).events.length>0);
});
test('spectral subtraction attenuates the reference and preserves an added tone',()=>{
  const x=signal(), y=isolate(x,64);
  const energy=(a,f)=>Math.abs(a.slice(6*RATE,7*RATE).reduce((s,n,i)=>
    s+n*Math.sin(2*Math.PI*f*i/RATE),0));
  assert.ok(energy(y,500)<energy(x,500)*.01);
  assert.ok(energy(y,2500)>energy(x,2500)*.95);
  assert.ok(y.every(Number.isFinite));
});
test('short, non-finite and silent recordings fail clearly',()=>{
  assert.throws(()=>extract([0,1]),/5 and 90/);
  assert.throws(()=>extract(new Float32Array(5*RATE).fill(NaN)),/invalid/);
  assert.throws(()=>analyze(extract(new Float32Array(5*RATE))),/silent/);
  assert.throws(()=>analyze(frames,2),/reference/);
});
test('sensitivity cannot raise the threshold',()=>{
  for(const m of ['hybrid','pca','knn','rms']){
    assert.ok(detect(model,m,.1).threshold<=detect(model,m,.01).threshold);
    assert.ok(detect(model,m).ratios.every(Number.isFinite));
  }
});
test('bridge at most two gaps and discard isolated spikes',()=>{
  const scores=[0,0,1,1,1,0,2,0,2,0,0,2,0,0,0,5].map(rms=>({rms}));
  const out=detect({scores,start:5,fitEnd:1,refEnd:5},'rms');
  assert.deepEqual(out.events,[{first:6,last:11,peak:6,hits:3}]);
});
test('micro F1 uses pooled counts',()=>{
  assert.equal(report([{tp:2,fp:2,fn:0,tn:0},{tp:1,fp:0,fn:1,tn:20}]).f1,.6667);
});
