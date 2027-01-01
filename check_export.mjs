// Verify that the browser can reproduce the Python predictions on saved features.
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {strict as assert} from 'node:assert';
import {features, levels, predict, readModels} from './neural.mjs';

const root = fileURLToPath(new URL('./',import.meta.url));
const binary = path=>Uint8Array.from(readFileSync(path)).buffer;
const csv = file=>readFileSync(file,'utf8').trim().split(/\r?\n/);
function check(item, result, context) {
  for(const f of ['blend','linear','neural']) {
    const value = f==='blend'?result.score:result[f];
    assert.ok(Math.abs(Number(item[f])-value)<1e-6, context+' / '+f+' changed');
  }
  for(const [i,level] of levels.entries()) {
    assert.equal(Number(result.score > result.thresholds[i]),Number(item['blend_'+level]),context);
  }
}
function readTable(file) {
  const [columns,...lines]=csv(file), names=columns.split(',');
  return lines.map(line=>Object.fromEntries(line.split(',').map((value,i)=>[names[i],value])));
}
if(process.argv.length>2) {
  const [dir,machine,raw] = process.argv.slice(2);
  const devices=readModels(binary(join(dir,machine+'.dear')));
  const rows=readTable(join(dir,machine+'.csv'));
  const input=new Int16Array(binary(raw));
  assert.equal(input.length,rows.length*1536);
  rows.forEach((row,i)=>{
    const f=input.subarray(i*1536,(i+1)*1536);
    check(row,predict(f,devices[row.machine_id]),machine+'/'+row.filename);
  });
  console.log(machine,rows.length,'Python / JS prediction checks passed');
} else {
  const rows = readTable(join(root,'neural_predictions.csv'));
  const examples = JSON.parse(readFileSync(join(root,'example_features.json'),'utf8'));
  const banks = {};
  for (const [key,sample] of Object.entries(examples)) {
    const [machine,id,label] = key.split('/');
    banks[machine] ??= readModels(binary(join(root,machine+'.dear')));
    const item = rows.find(r=>r.machine===machine && r.filename===sample.filename);
    assert.ok(item && item.label===label && item.machine_id===id,key);
    check(item,predict(sample.features,banks[machine][id]),key);
  }
  assert.equal(Object.keys(examples).length,46);
  assert.equal(Object.keys(banks).length,6);
  const silence=features(new Float64Array(160000));
  assert.equal(silence.length,1536);
  assert.equal(silence[0],-14000);
  console.log('Verified 46 real browser examples and all six exported model files');
}
