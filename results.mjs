const $ = id => document.getElementById(id);
const put = (id, value) => { $(id).textContent = value; };
const pct = x => (100*x).toFixed(1)+'%';
const fmt = n => n.toLocaleString('en-US');
const machines = [...$('group').options].slice(3);
let report;

function update() {
  const g = $('group').value, ref = $('ref').value, model = $('detector').value;
  const lookup = key => report[[key,ref,model].join('/')];
  const r = lookup(g);
  const pos = r.tp+r.fn, neg = r.fp+r.tn;
  put('status', fmt(r.scored)+' recordings  ·  '+fmt(pos)+' anomalous  ·  '+fmt(neg)+' normal  ·  '+r.skipped+' skipped');
  put('acc', pct(r.accuracy));
  put('ba', pct(r.balanced_accuracy));
  put('correct', fmt(r.tp+r.tn)+' correct decisions');
  put('recall', pct(r.recall));
  put('caught', fmt(r.tp)+' of '+fmt(pos)+' anomalies');
  put('fpr', pct(r.false_alarm_rate));
  put('false', fmt(r.fp)+' of '+fmt(neg)+' normal clips');
  put('subset', $('group').selectedOptions[0].textContent);
  for (const id of ['tp','fn','fp','tn']) put(id, fmt(r[id]));
  put('base', 'Always predicting '+(pos>neg?'anomaly':'normal')+' would score '+pct(r.majority_accuracy)+
      ' accuracy here. Both classes count equally in balanced accuracy.');
  put('protocol', ref === 'opening'
      ? 'Each clip supplies its own four-second reference. A persistent fault can sound normal to the detector if it is already present at the start.'
      : 'Each test clip follows four seconds from a normal training clip with the same machine ID. This also gives the detector four more seconds to trigger an alarm.');
  put('auc', 'AUC '+r.roc_auc.toFixed(3));
  $('roc').setAttribute('points',r.roc.map(([x,y])=>[(38+252*x).toFixed(2),(174-162*y).toFixed(2)].join(',')).join(' '));
  for (const opt of machines) {
    const row = $('row-'+opt.value);
    const metric = lookup(opt.value);
    const [a,b] = [metric.recall, metric.false_alarm_rate].map(pct);
    row.querySelectorAll('i').forEach((bar,i)=>bar.style.width=[a,b][i]);
    row.querySelectorAll('b span').forEach((label,i)=>label.textContent=[a,b][i]);
    row.setAttribute('aria-pressed', String(g===opt.value));
    row.setAttribute('aria-label',opt.textContent+' across all recordings of this type. Recall '+a+', false alarms '+b+'.');
  }
  $('dashboard').hidden=false;
}
try {
  const response = await fetch('evaluation.json');
  if (!response.ok) throw Error('Missing data');
  report = await response.json();
  for (const opt of machines) {
    const row = document.createElement('button');
    row.className='machine';
    row.id='row-'+opt.value;
    row.innerHTML='<span></span><span class="tracks"><span class="track"><i></i></span><span class="track"><i></i></span></span><b><span class="mint"></span><span class="orange"></span></b>';
    row.firstChild.textContent=opt.textContent;
    row.onclick=()=>{ $('group').value = $('group').value===opt.value?'all':opt.value; update(); };
    $('rates').append(row);
  }
  $('controls').onchange=update;
  $('controls').onreset = event => {
    // The native reset fires before the browser restores each selection.
    event.preventDefault();
    for (const select of event.currentTarget.querySelectorAll('select')) {
      select.selectedIndex = [...select.options].findIndex(o => o.defaultSelected);
      if (select.selectedIndex < 0) select.selectedIndex = 0;
    }
    update();
  };
  update();
} catch {
  put('status','Could not load the results. Open the published report above or serve this directory over HTTP.');
}
