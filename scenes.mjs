import {RATE} from './engine.mjs';

// Procedural, non-musical test signals. Truth intervals are evaluation-only.
export function scene(type='fan', seed=7) {
  let state=seed>>>0;
  function rand() {
    state=(Math.imul(1664525,state)+1013904223)>>>0;
    return state/4294967296;
  }
  const randomPhase=rand()*6.28, base=132+rand()*36;
  const tau = 2*Math.PI, samples = new Float32Array(18*RATE);
  const truth = {
    fan:[[5.52,6.94],[9.13,10.29],[13.22,15.18]],
    belt:[[6.3,7.87],[10.2,11.8],[14.3,15.7]],
    steady:[]
  }[type];
  if (!truth) throw new Error('Unknown example');
  let phase=0, low=0, smooth=0;
  for (let i=0; i<samples.length; i++) {
    const t=i/RATE, white=rand()+rand()+rand()-1.5;
    low+=.24*(white-low);
    smooth+=.08*(low-smooth);
    phase+=tau*(base+1.4*Math.sin(2.5*t+randomPhase)+.32*low)/RATE;
    const tone=.118*Math.sin(phase)+.055*Math.sin(2*phase+.3)+.024*Math.sin(4*phase)
      +.016*Math.sin(7*phase)+.011*Math.sin(9*phase);
    let s=(tone+.072*low+.072*smooth+.008*white)*(1+.09*Math.sin(4*t+randomPhase));
    for (let j=0;j<truth.length;j++) {
      const [a,b]=truth[j];
      if (t<a || t>=b) continue;
      const u=t-a;
      const envelope=Math.min(1,u/.035,(b-t)/.035);
      const strength=.86+.22*Math.cos(randomPhase+j);
      let change;
      if (type==='fan') {
        if (j===0) change=.028*Math.sin(tau*(1170*u+410*u*u));
        if (j===1) change=.104*(white-low)*(.25+.75*Math.cos(tau*5*u)**8);
        if (j===2) change=.017*Math.sin(tau*2780*u)+.02*Math.sin(tau*(920*u+52*u*u));
      } else {
        if (j===0) change=.11*white*Math.exp(-25*(u%.13));
        if (j===1) change=-.85*s;
        if (j===2) change=.014*Math.sin(tau*(3400*u-470*u*u));
      }
      s+=change*envelope*strength;
    }
    samples[i]=s;
  }
  return {samples,truth};
}

