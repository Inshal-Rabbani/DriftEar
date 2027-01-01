// Inference-only counterpart of deep_features.py and deep_model.py.
// The weights are plain float32 arrays. No model-supplied JavaScript runs here.
export const levels = [80,90,95,99];
const borders = [1,2,3,4,6,8,11,15,20,26,34,45,60,82,115,170,257];
const vec = (n, fn) => Float64Array.from({length:n}, (_,i)=>fn(i));
const hann = vec(1024,i=>.5-.5*Math.cos(2*Math.PI*i/1024));
const cos = vec(512,i=>Math.cos(2*Math.PI*i/1024));
const sin = vec(512,i=>-Math.sin(2*Math.PI*i/1024));
const db = x=>10*Math.log10(Math.max(x,1e-14));
const mean = v=>v.reduce((a,b)=>a+b,0)/v.length;

function transform(x) {
  const n = x.length, re = new Float64Array(x), im = new Float64Array(n);
  for (let i=1,j=0;i<n;i++) {
    let k=n>>1;
    for (;j&k;k>>=1) j^=k;
    j^=k;
    if (i<j) [re[i],re[j]]=[re[j],re[i]];
  }
  for (let size=2; size<=n; size*=2) {
    const half=size>>1;
    for (let a=0;a<n;a+=size) {
      for (let i=a,k=0;i<a+half;i++,k+=1024/size) {
        const j=i+half;
        const r=cos[k]*re[j]-sin[k]*im[j], h=sin[k]*re[j]+cos[k]*im[j];
        re[j]=re[i]-r; im[j]=im[i]-h;
        re[i]+=r; im[i]+=h;
      }
    }
  }
  return vec(n/2+1,i=>re[i]**2+im[i]**2);
}

export function features(samples) {
  if (![160000,176000].includes(samples.length)) throw Error('Expected a 10 or 11 second recording.');
  const n=1+Math.floor((samples.length-1024)/512);
  const avg=new Float64Array(512), log=new Float64Array(512);
  const bands=Array.from({length:64},()=>new Float64Array(n));
  for (let j=0;j<n;j++) {
    const p=transform(vec(1024,i=>samples[512*j+i]*hann[i]));
    for (let i=0;i<512;i++) {
      const y=p[i+1]/65536;
      avg[i]+=y/n; log[i]+=db(y)/n;
      bands[i>>3][j]+=y/8;
    }
  }
  const row=[...avg.map(db),...log];
  for (const a of bands) for (let i=0;i<n;i++) a[i]=db(a[i]);
  for (const [k,b] of bands.entries()) {
    const m=mean(b), sorted=b.slice().sort();
    const d=vec(n-1,i=>Math.abs(b[i+1]-b[i])).sort();
    row[1024+k]=m;
    row[1088+k]=Math.sqrt(mean(b.map(y=>(y-m)**2)));
    row[1152+k]=sorted[Math.floor(.95*n)];
    row[1216+k]=sorted[n-2];
    row[1280+k]=Math.sqrt(mean(d.map(y=>y*y)));
    row[1344+k]=d[n-4];
  }
  for (let k=0;k<8;k++) {
    const env=new Float64Array(512);
    for (let b=k*8;b<k*8+8;b++) for (let i=0;i<n;i++) env[i]+=bands[b][i]/8;
    const m=mean(env.subarray(0,n));
    for (let i=0;i<n;i++) env[i]-=m;
    const spectrum=transform(env);
    for (let i=0;i<16;i++) row[1408+i*8+k]=db(mean(spectrum.subarray(borders[i],borders[i+1]))/n);
  }
  return Int16Array.from(row,y=>Math.min(32767,Math.max(-32767,Math.round(100*y))));
}

export function readModels(buf) {
  const decode=(a,b)=>new TextDecoder().decode(new Uint8Array(buf,a,b));
  if (decode(0,8)!=='DEAR0001') throw Error('Unexpected model file.');
  const size = new DataView(buf).getUint32(8,true);
  const layout=JSON.parse(decode(12,size)), devices={};
  for (const [id,entries] of Object.entries(layout)) {
    const net={};
    for (const [key,[offset,shape]] of Object.entries(entries)) {
      net[key]=new Float32Array(buf,12+size+4*offset,shape.reduce((a,b)=>a*b,1));
    }
    devices[id]=net;
  }
  return devices;
}

function energy(x) {
  const sq=x.map(y=>y*y).sort();
  const top=sq.subarray(sq.length-Math.ceil(.02*x.length));
  return Math.log(1e-8+.65*Math.sqrt(mean(sq))+.35*Math.sqrt(mean(top)));
}

function applyLayer(x,w,b,linear) {
  const a=Float64Array.from(b);
  for (let i=0,k=0;i<x.length;i++) for (let j=0;j<a.length;j++) a[j]+=x[i]*w[k++];
  return linear?a:a.map(v=>Math.max(0,v));
}

export function predict(row,net) {
  const z=vec(1024,i=>{
    const value=i < 512 ? .65*row[i]+.35*row[512+i]:row[512+i];
    return (value/100-net.center[i])/net.spread[i];
  });
  let a=z.map(v=>Math.max(-6,Math.min(6,v))), hidden;
  for (let i=0;i<6;i++) {
    a=applyLayer(a,net['w'+i],net['b'+i],i===5);
    if (i===2) hidden=a;
  }
  const residuals=[],bounds=[0,512,896,1024];
  for (let g=0;g<3;g++) {
    const s=bounds[g], sub=z.slice(s,bounds[g+1]);
    residuals[g]=energy(sub.map((v,i)=>v-a[s+i]));
    const axes=net['axes'+g], x=sub.map((v,i)=>v-net['mu'+g][i]), r=x.slice();
    for (let j=0;j<axes.length;j+=x.length) {
      let dot=0;
      for (let k=0;k<x.length;k++) dot+=axes[j+k]*x[k];
      for (let k=0;k<x.length;k++) r[k]-=axes[j+k]*dot;
    }
    residuals[g+3]=energy(r);
  }
  const h=hidden.map((v,i)=>(v-net.lc[i])/net.ls[i]);
  const dist=vec(net.bank.length/h.length,j=>{
    let sum=0;
    for (let i=0;i<h.length;i++) sum+=(h[i]-net.bank[h.length*j+i])**2;
    return Math.sqrt(sum);
  }).sort();
  residuals[6]=Math.log(1e-8+mean(dist.subarray(0,3)));
  const parts=residuals.map((v,i)=>(v-net.median[i])/net.scale[i]);
  const pool=x=>.55*Math.max(...x)+.45*mean(x);
  const neural=.85*pool(parts.slice(0,3))+.15*parts[6], linear=pool(parts.slice(3,6));
  const score=.65*neural+.35*linear;
  if (!Number.isFinite(score)) throw Error('Invalid input or model parameters.');
  return {score,neural,linear,parts,thresholds:levels.map((_,i)=>net.thresholds[3*i])};
}
