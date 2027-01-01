"""Pool clip-level counts and compute ROC AUC from the saved DCASE predictions."""
import argparse
import csv
import io
import math
import re
from itertools import groupby
from pathlib import Path

from real_audio import ARCHIVES, METHODS, PROTOCOLS, ROOT

GROUPS = {'MIMII': ['fan', 'pump', 'slider', 'valve'], 'ToyADMOS': ['ToyCar', 'ToyConveyor']}


def read_csv(path):
    with path.open(newline='') as f:
        return list(csv.DictReader(f))


def validate(rows):
    seen = set()
    refs = {}
    for row in rows:
        name, kind, mid = row['filename'], row['machine'], row['machine_id']
        if kind not in ARCHIVES or (kind, name) in seen:
            raise ValueError(f'Unexpected or duplicate recording: {kind}/{name}')
        seen.add((kind, name))
        match = re.fullmatch(r'(normal|anomaly)_id_(\d+)_\d+\.wav', name)
        if not match or match.groups() != (row['label'], mid):
            raise ValueError(f'Inconsistent ID or label for {name}')
        ref = refs.setdefault((kind, mid), row['train_reference'])
        if ref != row['train_reference'] or not ref.startswith('normal_id_' + mid + '_'):
            raise ValueError(f'Inconsistent training reference for {name}')
        for p in PROTOCOLS:
            if row[p + '_status'] == 'silent':
                continue
            if row[p + '_status'] != 'ok':
                raise ValueError('Unknown scoring status')
            for m in METHODS:
                key = f'{p}_{m}_'
                if int(row[key+'events']) < 0 or not math.isfinite(float(row[key+'p95'])):
                    raise ValueError(f'Invalid prediction for {name}')
    if {kind for kind, _ in seen} != set(ARCHIVES):
        raise ValueError('Need the test results for all six machine types')


def auc(pairs):
    # Probability a positive outranks a negative, counting ties as half.
    neg = pos = wins = 0
    for _, group in groupby(sorted(pairs), key=lambda x: x[0]):
        labels = [label for score, label in group]
        p = sum(labels)
        n = len(labels) - p
        wins += p * (neg + n/2)
        pos += p
        neg += n
    return wins/(pos*neg) if neg and pos else None


def metrics(rows, protocol, detector):
    valid = [r for r in rows if r[protocol+'_status'] == 'ok']
    key = f'{protocol}_{detector}_'
    tp = fp = fn = tn = 0
    scores = []
    for r in valid:
        positive = r['label'] == 'anomaly'
        alarm = int(r[key+'events']) > 0
        tp += alarm and positive
        fp += alarm and not positive
        fn += not alarm and positive
        tn += not alarm and not positive
        scores.append((float(r[key+'p95']), positive))
    n = len(valid)
    if not (tp + fn and tn + fp):
        raise ValueError('Both classes are needed for evaluation')
    recall, fpr = tp/(tp+fn), fp/(fp+tn)
    return dict(scored=n, skipped=len(rows)-n, tp=tp, fp=fp, fn=fn, tn=tn,
                accuracy=(tp+tn)/n, majority_accuracy=max(tp+fn, tn+fp)/n,
                balanced_accuracy=(recall+1-fpr)/2, precision=tp/(tp+fp) if tp+fp else None,
                recall=recall, specificity=1-fpr, false_alarm_rate=fpr,
                f1=2*tp/(2*tp+fp+fn), roc_auc=auc(scores))


def summarize(rows):
    scopes = {'all': list(ARCHIVES), **GROUPS, **{k: [k] for k in ARCHIVES}}
    for label, kinds in scopes.items():
        subset = [r for r in rows if r['machine'] in kinds]
        for protocol in PROTOCOLS:
            for detector in METHODS:
                values = metrics(subset, protocol, detector)
                yield dict(group=label, reference=protocol, detector=detector,
                           **{k: round(v, 8) if isinstance(v, float) else v for k, v in values.items()})


def render(rows):
    stream = io.StringIO()
    writer = csv.DictWriter(stream, list(rows[0]), lineterminator='\n')
    writer.writeheader()
    writer.writerows(rows)
    return stream.getvalue()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--scores', type=Path, help='Directory containing the six raw CSVs')
    parser.add_argument('--write', action='store_true', help='Save regenerated results in the repo')
    options = parser.parse_args()
    clips, totals = ROOT/'recordings.csv', ROOT/'real_metrics.csv'
    if options.scores:
        rows = [row for m in ARCHIVES for row in read_csv(options.scores / f'{m}.csv')]
    else:
        rows = read_csv(clips)
    validate(rows)
    stats = list(summarize(rows))
    for row in stats:
        if row['detector'] == 'hybrid':
            print(f"{row['group']:12} {row['reference']:8} n={row['scored']:4} "
                  f"accuracy={row['accuracy']:.2%} recall={row['recall']:.2%} "
                  f"false alarm rate={row['false_alarm_rate']:.2%} AUC={row['roc_auc']:.4f}")
    for path, data in [(clips, rows), (totals, stats)]:
        if options.write:
            path.write_text(render(data), newline='')
        elif path.read_text() != render(data):
            raise SystemExit(f'{path.name} differs from the saved benchmark')
    print(f"{'Wrote' if options.write else 'Verified'} {len(rows)} recordings and {len(stats)} metric rows.")
