// The same model runs in the browser worker, CLI and evaluation suite.
export const RATE = 16000, FFT = 1024, HOP = 512, DT = HOP / RATE;
export const BANDS = 48;
const hz = RATE / FFT;
const edges = [2];
for (let i = 1; i <= BANDS; i++) {
  const bin = Math.round(2 + 20 * (Math.pow(26.5, i / BANDS) - 1));
  edges.push(Math.max(edges[i - 1] + 1, bin));
}
export const limits = edges.map(k => Math.round(k * hz));
const range = (n, fn) => Float64Array.from({length:n}, (_, i) => fn(i));
const hann = range(FFT, i => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / FFT));
const cos = range(FFT/2, i => Math.cos(-2 * Math.PI * i / FFT));
const sin = range(FFT/2, i => Math.sin(-2 * Math.PI * i / FFT));
const reverse = range(FFT, i => {
  let j = 0;
  for (let n = FFT; n > 1; n >>= 1, i >>= 1) j = 2 * j + (i & 1);
  return j;
});

function spectrum(samples, start, re, im) {
  im.fill(0);
  let energy = 0;
  for (let i = 0; i < FFT; i++) {
    const x = samples[i + start];
    re[reverse[i]] = x * hann[i];
    energy += x * x;
  }
  transform(re,im);
  const db = range(BANDS, b => {
    let sum = 0;
    for (let i = edges[b]; i < edges[b+1]; i++) sum += re[i] ** 2 + im[i] ** 2;
    return 10 * Math.log10(1e-11 + sum / (edges[b+1]-edges[b]) / (FFT * FFT / 16));
  });
  return {db, level: 10 * Math.log10(1e-11 + energy / FFT)};
}

// Radix-2 butterflies. Both transforms take bit-reversed input.
function transform(re,im) {
  for (let size = 2; size <= FFT; size *= 2) {
    const half = size / 2;
    for (let a = 0; a < FFT; a += size) {
      for (let i = a, k = 0; i < a + half; i++, k += FFT / size) {
        const j = i + half;
        const x = re[j] * cos[k] - im[j] * sin[k];
        const y = re[j] * sin[k] + im[j] * cos[k];
        re[j] = re[i] - x;
        im[j] = im[i] - y;
        re[i] += x;
        im[i] += y;
      }
    }
  }
}

export function extract(audio) {
  if (audio.length < RATE*5 || audio.length > RATE*90)
    throw new Error("Choose a recording between 5 and 90 seconds.");
  if (!audio.every(Number.isFinite)) throw new Error("The recording contains invalid samples.");
  const re = new Float64Array(FFT), im = new Float64Array(FFT), frames = [];
  for (let i = 0; i + FFT <= audio.length; i += HOP)
    frames.push(spectrum(audio, i, re, im));
  return frames;
}

function dot(a,b) {
  let x = 0;
  for (let i=0; i<a.length; i++) x += a[i] * b[i];
  return x;
}
function quantile(xs,q) {
  const arr = [...xs].sort((a,b)=>a-b);
  return arr[Math.max(0, Math.ceil(q * arr.length) - 1)];
}

// Deflated power iteration on the covariance. Zero-rank inputs are valid.
export function basis(rows, cap = 6) {
  const cov = Array.from({length:BANDS}, (_,i) => range(BANDS, j=>{
    let s = 0;
    for (const row of rows) s += row[i] * row[j];
    return s / rows.length;
  }));
  const axes = [];
  let total = 0, captured = 0;
  for (let i=0; i<BANDS; i++) total += cov[i][i];
  for (let k=0; k<cap && captured < .9*total; k++) {
    let v = range(BANDS, i => Math.sin((i+1) * (k+1)*1.73));
    for (let it=0; it<40; it++) {
      const next = range(BANDS, i => dot(cov[i],v));
      for (const axis of axes) {
        const along = dot(next,axis);
        for (let i=0; i<BANDS; i++) next[i] -= along * axis[i];
      }
      const norm = Math.sqrt(dot(next,next));
      if (norm < 1e-9) return axes;
      v = next.map(n => n / norm);
    }
    const eigenvalue = dot(v,range(BANDS,i=>dot(cov[i],v)));
    if (eigenvalue < 1e-8) break;
    for (let i=0; i<BANDS; i++)
      for (let j=0; j<BANDS; j++) cov[i][j] -= eigenvalue * v[i] * v[j];
    axes.push(v);
    captured += eigenvalue;
  }
  return axes;
}

function fitted(rows) {
  const mean = range(BANDS,b=>rows.reduce((s,r)=>s+r.db[b],0)/rows.length);
  const scale = range(BANDS,b=>Math.max(2,Math.sqrt(
    rows.reduce((s,r)=>s+(r.db[b]-mean[b])**2,0)/rows.length)));
  const normalize = row => row.db.map((x,b)=>(x-mean[b])/scale[b]);
  const vectors = rows.map(normalize), axes = basis(vectors);
  const referenceLevel = quantile(rows.map(f=>f.level),.5);
  function score(frame) {
    const x = normalize(frame);
    const residual = x.slice();
    for (const v of axes) {
      const coeff = dot(x,v);
      for (let b=0; b<BANDS; b++) residual[b] -= coeff*v[b];
    }
    // Keep the three smallest distances without sorting the reference bank.
    let a=Infinity, b=Infinity, c=Infinity, nearest=-1;
    for (let n=0; n<vectors.length; n++) {
      let d=0;
      for (let k=0; k<BANDS && d<c; k++) d += (x[k]-vectors[n][k])**2;
      if (d<a) { c=b; b=a; a=d; nearest=n; }
      else if (d<b) { c=b; b=d; }
      else if (d<c) c=d;
    }
    return {
      nearest, pca:Math.sqrt(dot(residual,residual)/BANDS),
      knn:Math.sqrt((a+b+c)/(3*BANDS)), rms:Math.abs(frame.level-referenceLevel)
    };
  }
  return {score, rank:axes.length, mean, scale};
}

export function analyze(frames, seconds=4) {
  const n = Math.floor((seconds - FFT/RATE)/DT + 1e-8) + 1;
  if (seconds < 3 || seconds > 15 || !Number.isFinite(seconds) || frames.length - n < 25)
    throw new Error("Keep at least one second after the reference.");
  const stop = Math.floor(n * .65);
  const ref = frames.slice(0,stop);
  if (quantile(ref.map(x=>x.level),.5) < -75)
    throw new Error("The reference is almost silent. Choose a clip that starts with audible sound.");
  const model = fitted(ref);
  const scores = frames.map(model.score);
  // A single omitted frame keeps overlapping windows across the split disjoint.
  const calibration = scores.slice(stop+1,n);
  const p = Math.max(.15,quantile(calibration.map(s=>s.pca),.5));
  const k = Math.max(.15,quantile(calibration.map(s=>s.knn),.5));
  for (const s of scores) s.hybrid = .5*(s.pca/p+s.knn/k);
  return {scores,rank:model.rank,mean:model.mean,scale:model.scale,
          start:Math.ceil(seconds/DT),fitEnd:stop,refEnd:n,seconds};
}

export function detect(result, method='hybrid', tail=.025) {
  const {scores,start,fitEnd,refEnd} = result;
  if (!['hybrid','knn','pca','rms'].includes(method) || !(tail>0 && tail<=.2))
    throw new Error('Invalid detector or tail fraction.');
  const distribution = scores.slice(fitEnd+1,refEnd).map(s=>s[method]);
  const floor = {hybrid:.5, rms:1, knn:.1, pca:.1}[method];
  const threshold = Math.max(floor,quantile(distribution,1-tail));
  const ratios = scores.map(s=>s[method]/threshold);
  const events = [];
  let current;
  for (let i=start; i<ratios.length; i++) {
    if (ratios[i] <= 1) continue;
    if (!current || i-current.last > 3) {
      current = {first:i,last:i,peak:i,hits:0};
      events.push(current);
    }
    current.hits++;
    current.last=i;
    if (ratios[i]>ratios[current.peak]) current.peak=i;
  }
  return {method,tail,threshold,ratios,events:events.filter(e=>e.hits>=3)};
}

export function explain(frames,result,index) {
  const neighbor = result.scores[index].nearest;
  return Array.from(frames[index].db,(db,i)=>{
    const delta=db-frames[neighbor].db[i];
    return {band:i,low:limits[i],high:limits[i+1],delta,z:Math.abs(delta)/result.scale[i]};
  }).sort((a,b)=>b.z-a.z);
}


// An audition aid separate from detection. Estimate a reference power spectrum,
// suppress familiar bins with a soft gain, and synthesize via overlap-add.
export function isolate(audio, fitFrames) {
  const noise=new Float64Array(FFT), re=new Float64Array(FFT), im=new Float64Array(FFT);
  const x=new Float64Array(FFT), y=new Float64Array(FFT), out=new Float32Array(audio.length);
  if(!Number.isInteger(fitFrames) || fitFrames<1 || (fitFrames-1)*HOP+FFT>audio.length)
    throw Error('Invalid reference length.');
  for(let i=0; i<fitFrames; i++){
    spectrum(audio,i*HOP,re,im);
    for(let k=0;k<FFT;k++) noise[k]+=(re[k]**2+im[k]**2)/fitFrames;
  }
  for(let start=0;start+FFT<=audio.length;start+=HOP){
    spectrum(audio,start,re,im);
    for(let k=0;k<FFT;k++){
      const power=re[k]**2+im[k]**2;
      const gain=Math.max(0,1-2.2*noise[k]/(power+1e-16));
      x[reverse[k]]=re[k]*gain;
      y[reverse[k]]=-im[k]*gain;
    }
    transform(x,y);
    // The two analysis Hann windows sum to one over their shared interval.
    for(let j=0;j<FFT;j++) out[start+j]+=x[j]/FFT;
  }
  for(let i=0;i<out.length;i++)out[i]=Math.max(-1,Math.min(1,out[i]));
  return out;
}
