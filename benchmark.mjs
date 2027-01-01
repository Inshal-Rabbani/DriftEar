import {extract,analyze,detect,DT} from './engine.mjs';
import {scene} from './scenes.mjs';

export function evaluate(seeds=12) {
  const rows = [];
  for (const kind of ['fan','belt','steady']) {
    for (let seed=101;seed<101+seeds;seed++) {
      const {samples,truth}=scene(kind,seed);
      const result=analyze(extract(samples),4);
      for (const method of ['hybrid','pca','knn','rms']) {
        const {events}=detect(result,method);
        const hits = new Set();
        let tp=0,fp=0,fn=0,tn=0;
        for (const e of events) for (let i=e.first;i<=e.last;i++) hits.add(i);
        for (let i=result.start;i<result.scores.length;i++) {
          const time=(i+1)*DT;
          const positive=truth.some(([a,b])=>a<=time && time<b);
          if (positive) hits.has(i)?tp++:fn++;
          else hits.has(i)?fp++:tn++;
        }
        rows.push({kind,seed,method,tp,fp,fn,tn,events:events.length});
      }
    }
  }
  return rows;
}
export function report(rows) {
  const sum = key => rows.reduce((s,r)=>s+r[key],0);
  const tp=sum('tp'),fp=sum('fp'),fn=sum('fn'),tn=sum('tn');
  const ratio = (a,b) => b ? +(a/b).toFixed(4) : null;
  return {tp,fp,fn,tn,precision:ratio(tp,tp+fp),recall:ratio(tp,tp+fn),
          f1:ratio(2*tp,2*tp+fp+fn),falsePositiveRate:ratio(fp,fp+tn)};
}
if (process.argv[1]?.endsWith('benchmark.mjs')) {
  const rows=evaluate();
  const summary = ['hybrid','pca','knn','rms'].map(method=>
    ({method,...report(rows.filter(r=>r.method===method))}));
  const csv = [Object.keys(rows[0]).join(','),...rows.map(r=>Object.values(r).join(','))].join('\n')+'\n';
  const {readFileSync,writeFileSync} = await import('node:fs');
  const file = new URL('benchmark.csv',import.meta.url);
  if (process.argv.includes('--write')) writeFileSync(file,csv);
  if (process.argv.includes('--check') && readFileSync(file,'utf8').replaceAll('\r','')!==csv)
    throw Error('Benchmark changed. Review the differences and regenerate benchmark.csv.');
  console.table(summary);
}
