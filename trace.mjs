// Bridge for the Python audio plot. Read a mono Float32LE signal from stdin.
import {readFileSync} from 'node:fs';
import {analyze, detect, extract, DT} from './engine.mjs';

const bytes = readFileSync(0);
if (bytes.length % 4) throw Error('Invalid Float32 buffer');
const samples = Float32Array.from({length: bytes.length/4}, (_, i) => bytes.readFloatLE(4*i));
const model = analyze(extract(samples), 4);
const {events, ratios} = detect(model);
console.log(JSON.stringify({
  times: ratios.map((_, i) => (i+1)*DT).slice(model.start),
  ratios: ratios.slice(model.start),
  events: events.map(e => [e.first*DT, (e.last+2)*DT])
}));
