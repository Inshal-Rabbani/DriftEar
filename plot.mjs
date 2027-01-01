import {limits, BANDS, DT} from './engine.mjs';

export function coordinates(canvas) {
  return {left:43,width:canvas.clientWidth - 48};
}

const palette = [[28,13,32],[52,25,54],[86,37,70],[133,49,73],
                 [192,61,59],[245,89,38],[255,165,80],[255,241,202]];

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
  const top=8,mid=Math.round(h*.625),base=h-26,right=left+width;
  const x=t=>left+width*t/duration;
  const {ratios,events}=state;
  const max=Math.max(1.8,...ratios.slice(model.start))*1.14;
  const y=v=>base-(base-mid-11)*Math.min(v,max)/max;
  const line=(a,b,c,e,col,l=1)=>{
    ctx.strokeStyle=col;ctx.lineWidth=l;ctx.beginPath();ctx.moveTo(a,b);
    ctx.lineTo(c,e);ctx.stroke();
  };
  ctx.drawImage(img,left,top,width,mid-top);
  ctx.font='11px "DM Mono",monospace';
  ctx.textBaseline='middle';
  ctx.textAlign='right';
  for (const i of [48,39,30,20,10,0]) {
    const v=limits[i],py=mid-(mid-top)*i/BANDS;
    ctx.fillStyle='#675962';
    ctx.fillText(v>=1000?(v/1000).toFixed(1)+'k':v+'Hz',left-7,py);
    line(left,py,right,py,'#ffffff28');
  }
  const segments=width<430?4:6;
  for(let i=0;i<=segments;i++) {
    const t=i*duration/segments;
    line(x(t),top,x(t),mid,'#fff3f12c');
    line(x(t),mid,x(t),base,'#44273b19');
    ctx.textAlign=i===0?'left':i===segments?'right':'center';
    ctx.fillStyle='#675962';
    ctx.fillText((Number.isInteger(t)?t:t.toFixed(1))+'s',x(t),h-9);
  }
  const split=x(model.seconds);
  ctx.fillStyle='#3922370c';ctx.fillRect(left,mid,split-left,base-mid);
  line(left,top,split,top,'#30192e',4);
  line(split,top,split,mid,'#fff4e0b0',1.4);
  line(split,mid,split,base,'#665263');
  line(left,base,right,base,'#d7cbcc');
  ctx.setLineDash([3,4]);line(left,y(1),right,y(1),'#80687899');ctx.setLineDash([]);
  ctx.textAlign='right';ctx.fillStyle='#675962';ctx.fillText('1×',left-7,y(1));ctx.fillText('0',left-7,base);
  for (const e of events) {
    const a=x(e.first*DT), b=x((e.last+2)*DT);
    ctx.fillStyle='#f557211c';ctx.fillRect(a,mid,b-a,base-mid);
    line(a,top,b,top,'#fc6029',4);
    line(a,top,a,mid,'#ff9c6c80');line(b,top,b,mid,'#ff9c6c80');
  }
  ctx.beginPath();
  for(let i=model.start;i<ratios.length;i++) {
    const point=[x((i+1)*DT),y(ratios[i])];
    if(i===model.start)ctx.moveTo(...point);else ctx.lineTo(...point);
  }
  ctx.strokeStyle='#392039';ctx.lineWidth=1.4;ctx.stroke();
  ctx.lineTo(right,base);ctx.lineTo(x((model.start+1)*DT),base);ctx.closePath();
  ctx.fillStyle='#3920390c';ctx.fill();
  const cursor=x((pos+1)*DT);
  line(cursor,top,cursor,mid,'#fff8f5',1.3);
  line(cursor,mid,cursor,base,'#e44816',1.2);
  for (const e of events) {
    ctx.fillStyle='#ec4a16';ctx.beginPath();
    ctx.arc(x((e.peak+1)*DT),y(ratios[e.peak]),3.5,0,Math.PI*2);ctx.fill();
  }
  ctx.fillStyle='#fff8f5';ctx.beginPath();ctx.arc(cursor,top+3,3,0,Math.PI*2);ctx.fill();
}
