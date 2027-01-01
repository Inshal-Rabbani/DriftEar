"""Evaluate DriftEar on the labeled test split of DCASE 2020 Task 2 development data."""
import argparse
import csv
import hashlib
import io
import json
from pathlib import Path
import re
import subprocess
import tempfile
import wave
import zipfile

ROOT = Path(__file__).resolve().parent
# Published integrity checksums at https://zenodo.org/records/3678171
ARCHIVES = {
    'fan': '649bdfc06263ae7a838963f43b6641e6',
    'pump': '90e7091ef722b7238a7f1009365779cd',
    'slider': 'da24a757719f0d94d5aa2d646bbfdc86',
    'valve': '34d2672f55bb041589ef79c10dc89934',
    'ToyCar': '4dec75ca8d9f666aa9e4c1894a740501',
    'ToyConveyor': '03b6aa1bfd09a39d53af0ba39f71fa91',
}
METHODS = ('hybrid', 'pca', 'knn', 'rms')
PROTOCOLS = ('opening', 'normal')


def download(machine, cache):
    cache.mkdir(parents=True, exist_ok=True)
    archive = cache / f'dev_data_{machine}.zip'
    tmp = archive.with_suffix('.part')
    if not archive.exists():
        urls = [f'https://zenodo.org/records/3678171/files/{archive.name}?download=1',
                f'https://zenodo.org/api/records/3678171/files/{archive.name}/content']
        for url in urls:
            print('Fetching', url, flush=True)
            result = subprocess.run(['curl', '-fsSL', '--retry', '3', '--retry-delay', '45',
                                     '--retry-max-time', '210', '--connect-timeout', '25',
                                     '--speed-limit', '1000', '--speed-time', '90',
                                     '--max-time', '1800', '--write-out',
                                     'HTTP %{http_code}, %{size_download} bytes, %{time_total} s\n',
                                     '-o', str(tmp), url])
            if result.returncode == 0 and zipfile.is_zipfile(tmp):
                break
        else:
            raise RuntimeError(f'Could not fetch {archive.name}')
    source = archive if archive.exists() else tmp
    with source.open('rb') as f:
        digest = hashlib.file_digest(f, 'md5').hexdigest()
    if digest != ARCHIVES[machine]:
        raise ValueError(f'Archive checksum mismatch for {source}: {digest}')
    if source != archive:
        tmp.replace(archive)
    print('Verified', archive.name, digest, flush=True)
    return archive


def prepare(z, work, machine):
    train, test = {}, []
    for path in sorted(z.namelist()):
        if not path.lower().endswith('.wav') or '__MACOSX/' in path:
            continue
        match = re.search(r'(?:^|/)(train|test)/((normal|anomaly)_id_(\d+)_\d+\.wav)$', path)
        if not match:
            raise ValueError(f'Unrecognized WAV path: {path}')
        split, name, label, mid = match.groups()
        if split == 'train':
            if label != 'normal':
                raise ValueError('Unexpected training label')
            train.setdefault(mid, path)
        else:
            test.append((mid, label, name, path))
    if not test or len(set(t[2] for t in test)) != len(test):
        raise ValueError('Missing or duplicate test files')
    if set(train) != set(t[0] for t in test):
        raise ValueError('Machine ID mismatch across splits')

    def unpack(path, key):
        with wave.open(io.BytesIO(z.read(path))) as w:
            if (w.getnchannels(), w.getframerate(), w.getsampwidth(), w.getcomptype()) != (1, 16000, 2, 'NONE'):
                raise ValueError(f'Unexpected format: {path} {w.getparams()}')
            n = w.getnframes()
            raw = w.readframes(n)
            if len(raw) != 2*n:
                raise ValueError(f'Truncated audio: {path}')
        (work / key).write_bytes(raw)
        return n

    for mid, path in train.items():
        unpack(path, f'ref{mid}')
    pairs, rows = [], []
    for i, (mid, label, name, path) in enumerate(test):
        key = str(i)
        samples = unpack(path, key)
        pairs.append((key, f'ref{mid}'))
        rows.append(dict(machine=machine, machine_id=mid, filename=name, label=label,
                         samples=samples, train_reference=Path(train[mid]).name))
    (work / 'pairs.json').write_text(json.dumps(pairs))
    print(machine, len(rows), 'test clips,', len(train), 'normal references', flush=True)
    return rows


def evaluate(archive, machine, destination):
    with tempfile.TemporaryDirectory() as td:
        with zipfile.ZipFile(archive) as z:
            rows = prepare(z, Path(td), machine)
        result = subprocess.run(['node', str(ROOT / 'score_audio.mjs'), td],
                                check=True, stdout=subprocess.PIPE, text=True)
    for i, (row, line) in enumerate(zip(rows, result.stdout.splitlines(), strict=True)):
        record = json.loads(line)
        if record['id'] != str(i):
            raise ValueError('Output order mismatch')
        for protocol in PROTOCOLS:
            for k, v in record[protocol].items():
                row[f'{protocol}_{k}'] = v
    columns = list(rows[0])[:6]
    for p in PROTOCOLS:
        columns.append(f'{p}_status')
        columns.extend(f'{p}_{m}_{k}' for m in METHODS for k in ['events', 'p95'])
        valid = [r for r in rows if r[f'{p}_status'] == 'ok']
        correct = sum((r[f'{p}_hybrid_events'] > 0) == (r['label'] == 'anomaly') for r in valid)
        print(machine, p, 'correct', correct, 'of', len(valid), 'skipped', len(rows)-len(valid))
    destination.mkdir(parents=True, exist_ok=True)
    with (destination / f'{machine}.csv').open('w', newline='') as f:
        writer = csv.DictWriter(f, columns, lineterminator='\n')
        writer.writeheader()
        writer.writerows(rows)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('machine', choices=[*ARCHIVES, 'all'])
    parser.add_argument('--cache', type=Path, required=True, help='Directory for verified source ZIPs')
    parser.add_argument('--output', type=Path, default=Path('scores'))
    args = parser.parse_args()
    print('Engine SHA-256', hashlib.sha256((ROOT / 'engine.mjs').read_bytes()).hexdigest(), flush=True)
    for kind in ARCHIVES if args.machine == 'all' else [args.machine]:
        evaluate(download(kind, args.cache), kind, args.output)
