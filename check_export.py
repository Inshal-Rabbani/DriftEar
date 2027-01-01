"""Check Python vs. browser inference for all recordings using the downloaded descriptors."""
import argparse
import csv
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
import numpy as np

from real_audio import ARCHIVES, ROOT


def check(machine, models, features):
    with (models/f'{machine}.csv').open() as f:
        names = ['test/'+r['filename'] for r in csv.DictReader(f)]
    with np.load(features/f'{machine}.npz', allow_pickle=False) as archive:
        idx = {name: i for i,name in enumerate(archive['names']) if name.startswith('test/')}
        if set(names) != set(idx) or len(names) != len(idx):
            raise ValueError('Inconsistent prediction identifiers')
        data = archive['x'][[idx[n] for n in names]]
    with TemporaryDirectory() as folder:
        raw = Path(folder)/'descriptors.i16'
        data.astype('<i2').tofile(raw)
        subprocess.run(['node', str(ROOT/'check_export.mjs'), str(models), machine, str(raw)], check=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--models', type=Path, required=True)
    parser.add_argument('--features', type=Path, required=True)
    parser.add_argument('--machine', choices=['all', *ARCHIVES], default='all')
    args = parser.parse_args()
    for key in ARCHIVES if args.machine=='all' else [args.machine]:
        check(key, args.models, args.features)
