"""Fit one normal-only model per machine ID, reload its saved weights and score every test clip."""
import argparse
import csv
import hashlib
from pathlib import Path
import re

import numpy as np
from threadpoolctl import threadpool_limits

from deep_model import LEVELS, MODES, descriptor, fit_device, load_models, save_models, scores
from real_audio import ARCHIVES


def read_features(path):
    with np.load(path, allow_pickle=False) as archive:
        names, x = archive['names'].tolist(), archive['x']
    if len(names) != len(set(names)) or x.shape != (len(names), 1536) or x.dtype != '<i2':
        raise ValueError('Invalid feature archive')
    if not all(re.fullmatch(r'(train/normal|test/(normal|anomaly))_id_\d+_\d+\.wav', n) for n in names):
        raise ValueError('Invalid split or filename')
    return np.array(names), descriptor(x)


def device_id(name):
    return name.split('_id_')[1].split('_')[0]


def partition(names, machine):
    # Select fit, score-scaling and cutoff data strictly from normal train files.
    mids = sorted({device_id(k) for k in names if k.startswith('train/')})
    for mid in mids:
        idx = sorted((i for i, k in enumerate(names) if k.startswith(f'train/normal_id_{mid}_')),
                     key=lambda i: names[i])
        seed = 20270101 + 100*list(ARCHIVES).index(machine) + int(mid)
        yield mid, seed, np.random.default_rng(seed).permutation(idx)


def fit(machine, names, x, dest):
    models = {}
    for mid, seed, train in partition(names, machine):
        models[mid] = fit_device(x[train], seed)
        print(machine, mid, 'fit | scale | calibrate', models[mid]['counts'].astype(int), flush=True)
    save_models(dest, models)


def score_test(machine, names, x, models):
    test = [i for i,k in enumerate(names) if k.startswith('test/')]
    result = []
    if not test or {device_id(names[i]) for i in test} != set(models):
        raise ValueError('Unexpected test IDs')
    for mid, net in models.items():
        indices = [i for i in test if device_id(names[i]) == mid]
        # Only numeric descriptors and the preselected ID model enter inference.
        values = scores(x[indices], net)
        if not np.isfinite(values).all():
            raise ValueError('Non-finite model output')
        for i, v in zip(indices, values, strict=True):
            filename = names[i].split('/')[-1]
            row = dict(machine=machine, machine_id=mid, filename=filename, label=filename.split('_')[0])
            for m, method in enumerate(MODES):
                row[method] = f'{v[m]:.9f}'
                for p, level in enumerate(LEVELS):
                    row[f'{method}_{level}'] = int(v[m] > net['thresholds'][p,m])
            result.append(row)
    if len(result) != len(test):
        raise ValueError('Not all test recordings were scored')
    return sorted(result, key=lambda row: row['filename'])


def run(machine, source, dest, reuse=False):
    path = source / f'{machine}.npz'
    dest.mkdir(exist_ok=True, parents=True)
    names, x = read_features(path)
    model_path = dest / f'{machine}.dear'
    if not reuse:
        fit(machine, names, x, model_path)
    models = load_models(model_path)
    rows = score_test(machine, names, x, models)
    with (dest/f'{machine}.csv').open('w', newline='') as f:
        writer = csv.DictWriter(f, rows[0].keys(), lineterminator='\n')
        writer.writeheader()
        writer.writerows(rows)
    print(machine, 'scored', len(rows), 'model SHA-256', hashlib.sha256(model_path.read_bytes()).hexdigest())


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('machine', choices=[*ARCHIVES, 'all'])
    ap.add_argument('--features', type=Path, default=Path('features'))
    ap.add_argument('--output', type=Path, required=True)
    ap.add_argument('--reuse', action='store_true', help='Read the saved .dear files instead of refitting')
    args = ap.parse_args()
    with threadpool_limits(limits=1):
        for kind in ARCHIVES if args.machine == 'all' else [args.machine]:
            run(kind, args.features, args.output, args.reuse)
