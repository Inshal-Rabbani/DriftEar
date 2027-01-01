import {extract,analyze} from './engine.mjs';
let frames;
self.onmessage=({data:{audio,seconds,clear}})=>{
  try {
    if(clear) { frames=null;return; }
    if(audio) frames=extract(audio);
    if(!frames) throw Error('Choose a recording first.');
    self.postMessage({frames,model:analyze(frames,seconds)});
  } catch(error) {
    self.postMessage({error:error.message});
  }
};
