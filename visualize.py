"""Cross-check clip predictions with scikit-learn and build the public dashboard."""
import argparse
import json
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.font_manager import FontProperties
import numpy as np
import pandas as pd
from sklearn import metrics as sk
from summarize_audio import ARCHIVES, GROUPS, ROOT

NAMES = {'fan': 'Fan', 'pump': 'Pump', 'slider': 'Slide rail', 'valve': 'Valve',
         'ToyCar': 'Toy car', 'ToyConveyor': 'Toy conveyor'}
BG, MUTED, INK, PLUM, ORANGE = '#faf8f3', '#675962', '#30192e', '#30192e', '#ee4b16'


def inspect(data, expected):
    """Check every metric against an independent implementation before rendering."""
    report = {}
    for item in expected.to_dict('records'):
        g, p, m = (item[k] for k in ('group', 'reference', 'detector'))
        key = f'{p}_{m}_'
        kinds = list(ARCHIVES) if g == 'all' else GROUPS.get(g, [g])
        subset = data[data.machine.isin(kinds)]
        scored = subset[subset[p+'_status'] == 'ok']
        truth = scored.filename.str.startswith('anomaly_').to_numpy()
        pred = scored[key+'events'].to_numpy() > 0
        score = scored[key+'p95'].to_numpy()
        tn, fp, fn, tp = sk.confusion_matrix(truth, pred, labels=[False, True]).ravel()
        checks = dict(scored=len(truth), skipped=len(subset)-len(truth),
                      tn=tn, fp=fp, fn=fn, tp=tp,
                      accuracy=sk.accuracy_score(truth, pred),
                      majority_accuracy=max(truth.mean(), 1-truth.mean()),
                      balanced_accuracy=sk.balanced_accuracy_score(truth, pred),
                      precision=sk.precision_score(truth, pred, zero_division=np.nan),
                      recall=sk.recall_score(truth, pred), f1=sk.f1_score(truth, pred),
                      specificity=sk.recall_score(~truth, ~pred),
                      false_alarm_rate=sk.recall_score(~truth, pred),
                      roc_auc=sk.roc_auc_score(truth, score))
        for field, actual in checks.items():
            if not np.isclose(actual, item[field], atol=5.1e-9, rtol=0, equal_nan=True):
                raise ValueError(f'Metric mismatch: {g}/{p}/{m}/{field}')
        fpr, tpr, _ = sk.roc_curve(truth, score)
        # Sample the curve only for display. AUC is always based on all scores.
        ix = np.unique(np.linspace(0, len(fpr)-1, min(350, len(fpr)), dtype=int))
        row = {k: (None if pd.isna(v) else v) for k, v in item.items()}
        row['roc'] = np.column_stack([fpr[ix], tpr[ix]]).round(5).tolist()
        report[f'{g}/{p}/{m}'] = row
    if len(report) != 72:
        raise ValueError('Expected 9 groups × 2 protocols × 4 detectors')
    return report


def overview(report, path):
    """A compact summary sized for the repository README."""
    main = report['all/opening/hybrid']
    fig = plt.figure(figsize=(12, 6.65), facecolor=BG)
    def label(x, y, text, color=INK, size=11, weight='normal', **kwargs):
        face='Fraunces_400Regular' if size>=20 else ('Manrope_700Bold' if weight=='bold' else 'Manrope_400Regular')
        prop=FontProperties(fname=str(ROOT/(face+'.ttf')), size=size)
        fig.text(x, y, text, color=color, fontproperties=prop, va='center', **kwargs)
    label(.046, .928, 'DriftEar    /    Original detector', PLUM, 10, 'bold')
    label(.952, .928, f"DCASE 2020    /    {main['scored']:,} clips", MUTED, 10, 'bold', ha='right')
    label(.045, .838, 'Alarm rates by machine type', INK, 27, 'bold')
    label(.046, .765, 'Default PCA + 3-NN   ·   Four-second opening reference   ·   One or more events per clip', MUTED, 12)
    for x, color, txt in [(.047, PLUM, 'Anomalous recordings'), (.325, ORANGE, 'Normal recordings (false alarms)')]:
        fig.text(x, .665, '●', color=color, size=15, va='center')
        label(x+.022, .665, txt, INK, 11)
    label(.955, .665, 'CLIPS', MUTED, 10, 'bold', ha='right')
    ax = fig.add_axes([.199, .218, .643, .388], facecolor=BG)
    ax.set(xlim=(-.01, 1.01), ylim=(-.5, 5.5))
    ax.spines[:].set_visible(False)
    ax.tick_params(length=0, labelsize=10, pad=9, colors=MUTED)
    ax.set_yticks([])
    ax.set_xticks(np.arange(0, 1.01, .2), [f'{i}%' for i in range(0,101,20)])
    ax.grid(axis='x', color='#e4dcda', lw=.9, zorder=0)
    for i, (name, title) in enumerate(NAMES.items()):
        r = report[f'{name}/opening/hybrid']
        y = 5-i
        a, b = r['recall'], r['false_alarm_rate']
        ax.plot([0,1], [y,y], color='#e4dcda', lw=1, zorder=1)
        ax.plot([a,b], [y,y], color='#baa5ac', lw=2, zorder=2)
        # Separate nearly coincident dots vertically so both counts remain visible.
        offset = .115 if abs(a-b) < .027 else 0
        ax.scatter([a,b], [y+offset,y-offset], s=84, c=[PLUM, ORANGE], ec=BG, lw=1.5, zorder=3)
        l = .218 + (y+.5)*.388/6
        label(.046, l, title, INK, 12, 'bold')
        label(.955, l, f"{r['scored']:,}", MUTED, 11, ha='right')
    label(.046, .068, f"Overall accuracy  {main['accuracy']:.1%}", INK, 13, 'bold')
    label(.397, .068, f"Anomalies flagged  {main['recall']:.1%}", PLUM, 12, 'bold')
    label(.953, .068, f"False alarms  {main['false_alarm_rate']:.1%}", '#b33309', 12, 'bold', ha='right')
    fig.savefig(path, dpi=160, facecolor=BG)
    plt.close(fig)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true', help='Compare dashboard data without rewriting it')
    args = parser.parse_args()
    data = pd.read_csv(ROOT/'recordings.csv', dtype={'machine_id': str})
    expected = pd.read_csv(ROOT/'real_metrics.csv')
    result = inspect(data, expected)
    dest = ROOT/'evaluation.json'
    encoded = json.dumps(result, allow_nan=False, separators=(',', ':')) + '\n'
    if args.check:
        if json.loads(dest.read_text()) != result:
            raise SystemExit('Dashboard data differs from the predictions')
    else:
        dest.write_text(encoded)
        overview(result, ROOT/'real_audio.png')
    print(f'Checked all {len(result)} metric rows using {len(data):,} recordings.')
