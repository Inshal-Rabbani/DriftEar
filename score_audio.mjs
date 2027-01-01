// Input: headerless little-endian 16 kHz mono signed PCM, with opaque file IDs.
// Only the Python driver sees the labels and joins them after inference.
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {extract, analyze, detect, RATE, HOP} from './engine.mjs';

const dir = process.argv[2];
const pairs = JSON.parse(readFileSync(join(dir, 'pairs.json'), 'utf8'));
function pcm(id) {
  const bytes = readFileSync(join(dir, id));
  return Float32Array.from({length: bytes.length/2}, (_, i) => bytes.readInt16LE(2*i)/32768);
}

function score(audio) {
  let model;
  try {
    model = analyze(extract(audio), 4);
  } catch (err) {
    if (err.message.startsWith('The reference is almost silent')) return {status: 'silent'};
    throw err;
  }
  if (model.start * HOP !== 4 * RATE) throw Error('Unexpected reference boundary');
  const row = {status: 'ok'};
  for (const method of ['hybrid', 'pca', 'knn', 'rms']) {
    const {events, ratios} = detect(model, method, 0.025);
    const test = ratios.slice(model.start).sort((a, b) => a-b);
    if (!test.length || !test.every(Number.isFinite)) throw Error('Invalid score');
    row[method + '_events'] = events.length;
    // Continuous ranking score, independent of the binary any-event decision.
    row[method + '_p95'] = test[Math.ceil(.95 * test.length)-1].toFixed(8);
  }
  return row;
}

for (const [i, [id, ref]] of pairs.entries()) {
  const x = pcm(id), prefix = pcm(ref).subarray(0, 4*RATE);
  if (prefix.length !== 4*RATE) throw Error('Short reference');
  const combined = new Float32Array(prefix.length + x.length);
  combined.set(prefix);
  combined.set(x, prefix.length);
  console.log(JSON.stringify({id, opening: score(x), normal: score(combined)}));
  if ((i+1) % 200 === 0) console.error('Scored', i+1, 'of', pairs.length);
}
