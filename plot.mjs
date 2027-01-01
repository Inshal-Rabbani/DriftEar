import {limits, BANDS, DT} from './engine.mjs';

export function coordinates(canvas) {
  return {left:48,width:canvas.clientWidth - 60};
}

const palette = [[7,14,29],[21,36,74],[46,68,139],[49,136,182],
                 [69,220,202],[205,246,207],[255,183,109],[255,104,75]];

export function heatmap(frames) {
  const field = document.createElement('canvas');
  field.width=frames.length;
  field.height=BANDS;
  const ctx=field.getContext('2d'), image=ctx.createImageData(field.width,field.height);
  const levels=frames.flatMap(f=>Array.from(f.db)).sort((a,b)=>a-b);
  const low=levels[Math.floor(.04*levels.length)];
  const scale=7/Math.max(16,levels[Math.floor(.996*levels.length)]-low);
  frames.forEach(({db},i)=>db.forEach((v,b)=>{
    const t=Math.max(0,Math.min(6.999,(v-low)*scale)), n=Math.floor(t);
    const offset=4*((BANDS-b-1)*field.width+i);
    for (let j=0;j<3;j++)
      image.data[offset+j]=palette[n][j]+(t-n)*(palette[n+1][j]-palette[n][j]);
    image.data[offset+3]=255;
  }));
  ctx.putImageData(image,0,0);
  return field;
}

export function plot(canvas,img,model,state,pos,duration) {
  const {left,width}=coordinates(canvas);
  const w=canvas.clientWidth,h=canvas.clientHeight,d=Math.min(window.devicePixelRatio||1,2);
  if (canvas.width!==Math.round(w*d)||canvas.height!==Math.round(h*d)){
    canvas.width=Math.round(w*d);canvas.height=Math.round(h*d);
  }
  const ctx=canvas.getContext('2d');
  ctx.setTransform(d,0,0,d,0,0);
  ctx.clearRect(0,0,w,h);
  const top=8,mid=Math.round(h*.57),base=h-25,right=left+width;
  const x=t=>left+width*t/duration;
  const {ratios,events}=state;
  const max=Math.max(1.8,...ratios.slice(model.start))*1.10;
  const y=v=>base-(base-mid-10)*Math.min(v,max)/max;
  const line=(a,b,c,e,col,l=1)=>{
    ctx.strokeStyle=col;ctx.lineWidth=l;ctx.beginPath();ctx.moveTo(a,b);
    ctx.lineTo(c,e);ctx.stroke();
  };
  ctx.fillStyle='#081421';
  ctx.fillRect(left,top,width,base-top);
  ctx.drawImage(img,left,top,width,mid-top);
  ctx.font='11px ui-monospace,monospace';
  ctx.textBaseline='middle';
  ctx.textAlign='right';
  for (const i of [48,39,30,20,10,0]){
    const v=limits[i],py=mid-(mid-top)*i/BANDS;
    ctx.fillStyle='#a4b8cd';
    ctx.fillText(v>=1000?(v/1000).toFixed(1)+'k':v+'Hz',left-7,py);
    line(left,py,right,py,'#c2ffff23');
  }
  const step=duration/(width<450?4:6);
  for(let i=0;i<=(width<450?4:6);i++) {
    const t=i*step;
    line(x(t),top,x(t),base,'#cadaf825');
    ctx.textAlign=i===0?'left':t>duration-.01?'right':'center';
    ctx.fillStyle='#a4b8cd';
    ctx.fillText((Number.isInteger(t)?t:t.toFixed(1))+'s',x(t),h-10);
  }
  ctx.fillStyle='#74fbd024';
  ctx.fillRect(left,top,x(model.seconds)-left,base-top);
  line(x(model.seconds),top,x(model.seconds),base,'#73f6cc',1.5);
  ctx.setLineDash([4,4]);line(left,y(1),right,y(1),'#b4bdd1a0');ctx.setLineDash([]);
  ctx.textAlign='right';ctx.fillStyle='#b4bdd1';
  ctx.fillText('1×',left-7,y(1));
  ctx.fillText('0',left-7,base);
  ctx.beginPath();
  for(let i=model.start;i<ratios.length;i++) {
    const point=[x((i+1)*DT),y(ratios[i])];
    if(i===model.start)ctx.moveTo(...point);else ctx.lineTo(...point);
  }
  ctx.strokeStyle='#96acff';ctx.lineWidth=1.6;ctx.stroke();
  for (const e of events) {
    const a=x(e.first*DT), b=x((e.last+2)*DT);
    ctx.fillStyle='#ff965128';ctx.fillRect(a,top,b-a,base-top);
    line(a,top,b,top,'#ffb077',3);
    ctx.fillStyle='#ffaf7c';ctx.beginPath();
    ctx.arc(x((e.peak+1)*DT),y(ratios[e.peak]),3.5,0,Math.PI*2);ctx.fill();
  }
  const cursor=x((pos+1)*DT);
  line(cursor,top,cursor,base,'#fff',1.5);
  ctx.fillStyle='white';ctx.beginPath();ctx.arc(cursor,top,3,0,Math.PI*2);ctx.fill();
}
