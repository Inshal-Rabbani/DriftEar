"""Reconcile both benchmarks one-to-one and generate the published machine report."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil

import numpy as np
import pandas as pd
from sklearn.metrics import confusion_matrix, roc_auc_score, f1_score

from deep_model import MODES, LEVELS, ROOT, load_models
from real_audio import ARCHIVES
from summarize_audio import GROUPS

KEY = ['machine', 'machine_id', 'filename', 'label']
NAMES = {'fan':'Fan','pump':'Pump','slider':'Slide rail','valve':'Valve',
         'ToyCar':'Toy car','ToyConveyor':'Toy conveyor'}


def read(path):
    return pd.read_csv(path, dtype={'machine_id': str})


def join_predictions(deep):
    baseline = read(ROOT/'recordings.csv')
    if not (len(baseline) == len(deep) == 10868):
        raise ValueError('Incorrect recording count')
    if baseline.duplicated(KEY[:3]).any() or deep.duplicated(KEY[:3]).any():
        raise ValueError('Duplicate recordings')
    if not (deep.label == deep.filename.str.split('_').str[0]).all():
        raise ValueError('Mismatched labels')
    if not (baseline[['opening_status','normal_status']] == 'ok').all().all():
        raise ValueError('Baseline has missing predictions')
    joined = baseline.merge(deep, how='outer', on=KEY, validate='one_to_one', indicator=True)
    if not (joined._merge == 'both').all() or joined.isna().any().any():
        raise ValueError('The new test files do not match the baseline')
    return joined


def measure(y, pred, score):
    tn, fp, fn, tp = map(int, confusion_matrix(y, pred, labels=[False, True]).ravel())
    tpr, fpr = tp/(tp+fn), fp/(fp+tn)
    return dict(n=len(y), tp=tp, fp=fp, fn=fn, tn=tn, accuracy=(tp+tn)/len(y),
                balanced_accuracy=(1+tpr-fpr)/2, recall=tpr, fpr=fpr,
                precision=tp/(tp+fp) if tp+fp else 0., f1=float(f1_score(y, pred)),
                auc=float(roc_auc_score(y, score)))


def groups(d):
    yield 'all', d
    for label, machines in GROUPS.items():
        yield label, d[d.machine.isin(machines)]
    for machine in ARCHIVES:
        yield machine, d[d.machine == machine]
    for (m, mid), rows in d.groupby(['machine','machine_id']):
        yield m+'-'+mid, rows


def summarize(d):
    result = {}
    for group, chunk in groups(d):
        y = chunk.label == 'anomaly'
        table = {}
        for ref in ('opening','normal'):
            table[ref] = measure(y, chunk[ref+'_hybrid_events']>0, chunk[ref+'_hybrid_p95'])
        for mode in MODES:
            for lev in LEVELS:
                name = f'{mode}_{lev}'
                if not chunk[name].isin([0,1]).all():
                    raise ValueError('Invalid decision')
                table[name] = measure(y, chunk[name] == 1, chunk[mode])
        result[group] = table
    return result


def write_examples(folder, dest, deep):
    examples = {}
    for m in ARCHIVES:
        with np.load(folder/f'{m}.npz', allow_pickle=False) as f:
            files, data = f['names'].tolist(), f['x']
        fit_features = {x.tobytes() for k, x in zip(files, data, strict=True) if k.startswith('train/')}
        if any(x.tobytes() in fit_features for k, x in zip(files, data, strict=True) if k.startswith('test/')):
            raise ValueError(f'Exact descriptor shared across train and test for {m}')
        # Fix the example choice independently of predictions, including mistakes.
        for mid, rows in deep[deep.machine == m].groupby('machine_id'):
            for label in ['normal','anomaly']:
                name = rows[rows.label == label].filename.min()
                raw = data[files.index('test/'+name)]
                examples[f'{m}/{mid}/{label}'] = dict(filename=name, features=raw.tolist())
    if len(examples) != 46:
        raise ValueError('Expected one example per class and machine ID')
    dest.write_text(json.dumps(examples, separators=(',', ':'))+'\n')


def hashfile(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def registry(models):
    result = {}
    for m in ARCHIVES:
        path = models/f'{m}.dear'
        devices = {}
        for mid, net in load_models(path).items():
            devices[mid] = dict(counts=net['counts'].astype(int).tolist(),
                                thresholds=net['thresholds'].tolist())
        result[m] = dict(sha256=hashfile(path), devices=devices)
    return result


def report(d, models):
    view = summarize(d)
    catalog = registry(models)
    for m, info in catalog.items():
        for mid, cfg in info['devices'].items():
            chunk = d[(d.machine == m) & (d.machine_id == mid)]
            if chunk.empty:
                raise ValueError('Missing test cohort')
            for i, level in enumerate(LEVELS):
                for j, mode in enumerate(MODES):
                    cut = cfg['thresholds'][i][j]
                    if not ((chunk[mode]>cut) == chunk[f'{mode}_{level}']).all():
                        raise ValueError(f'Inconsistent cutoff for {m}/{mid} {mode}/{level}')
    table = pd.DataFrame([dict(group=g, model=k, **v) for g,t in view.items() for k,v in t.items()])
    return dict(summary=view, models=catalog), table


def publish(predictions, source, dest, verify):
    data = join_predictions(predictions)
    obj, table = report(data, source)
    text = json.dumps(obj, allow_nan=False, separators=(',', ':'))+'\n'
    csv = table.to_csv(index=False, float_format='%.8f', lineterminator='\n')
    if verify:
        if json.loads((dest/'neural_metrics.json').read_text()) != obj:
            raise ValueError('Dashboard numbers or model hashes changed')
        if (dest/'neural_metrics.csv').read_text() != csv:
            raise ValueError('Published metrics differ from clip-level predictions')
    else:
        for m in ARCHIVES:
            if source.resolve() != dest.resolve():
                shutil.copyfile(source/f'{m}.dear', dest/f'{m}.dear')
        (dest/'neural_metrics.json').write_text(text)
        (dest/'neural_metrics.csv').write_text(csv)
        predictions.to_csv(dest/'neural_predictions.csv', index=False, float_format='%.9f')
    print('Verified', len(data), 'matched recordings and', len(table), 'comparisons')
    print(table[(table.group == 'all') | (table.model == 'blend_90') &
                table.group.isin([*ARCHIVES,*GROUPS])].round(4).to_string(index=False))


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--build', type=Path, help='Directory of per-machine models and prediction CSVs')
    ap.add_argument('--features', type=Path, help='Descriptor directory for browser examples')
    args = ap.parse_args()
    if args.build:
        if not args.features:
            ap.error('Pass --features with --build')
        pred = pd.concat([read(args.build/f'{m}.csv') for m in ARCHIVES], ignore_index=True)
        publish(pred, args.build, ROOT, False)
        write_examples(args.features, ROOT/'example_features.json', pred)
    else:
        publish(read(ROOT/'neural_predictions.csv'), ROOT, ROOT, True)
