"""Prepare non-waveform clip descriptors from verified DCASE 2020 Task 2 archives."""
import argparse
import io
import re
import wave
import zipfile
from pathlib import Path

import numpy as np
from scipy.fft import rfft

from real_audio import ARCHIVES, download

# Periodic Hann. Frame step 32 ms. Discard only the DC bin.
WIN = .5 - .5*np.cos(2*np.pi*np.arange(1024)/1024)
BORDERS = [1, 2, 3, 4, 6, 8, 11, 15, 20, 26, 34, 45, 60, 82, 115, 170, 257]


def db(x):
    return 10*np.log10(np.maximum(x, 1e-14))


def features(x):
    """1,536 entries, including spectrum, transients and modulation of the envelope."""
    frames = np.lib.stride_tricks.sliding_window_view(x, 1024)[::512]
    power = np.abs(rfft(frames * WIN)[:, 1:])**2 / 65536
    bands = db(power.reshape(len(power), 64, 8).mean(2))
    sorted_bands = np.sort(bands, axis=0)
    diff = np.diff(bands, axis=0)
    # Track periodic motion of the envelope in eight frequency regions.
    env = bands.reshape(len(power), 8, 8).mean(2)
    mod = np.abs(rfft(env-env.mean(0), n=512, axis=0))**2 / len(env)
    modulation = np.stack([db(mod[a:b].mean(0)) for a,b in zip(BORDERS, BORDERS[1:])])
    row = np.concatenate([db(power.mean(0)), db(power).mean(0), bands.mean(0),
                          bands.std(0), sorted_bands[int(.95*len(bands))], sorted_bands[-2],
                          np.sqrt((diff**2).mean(0)), np.sort(np.abs(diff), axis=0)[-3],
                          modulation.ravel()])
    if row.shape != (1536,) or not np.isfinite(row).all():
        raise ValueError('Invalid descriptor')
    # Fixed-point encoding for stable, compact feature interchange.
    return np.clip(np.rint(row*100), -32767, 32767).astype('<i2')


def read_pcm(data):
    with wave.open(io.BytesIO(data)) as w:
        spec = (w.getframerate(), w.getnchannels(), w.getsampwidth(), w.getcomptype())
        if spec != (16000, 1, 2, 'NONE') or w.getnframes() not in (160000, 176000):
            raise ValueError(f'Unexpected WAV: {w.getparams()}')
        samples = np.frombuffer(w.readframes(w.getnframes()), dtype='<i2')
        if samples.size != w.getnframes():
            raise ValueError('Truncated WAV')
    return samples.astype(np.float64)/32768


def prepare(archive, machine, dest):
    names, rows = [], []
    with zipfile.ZipFile(archive) as z:
        for path in sorted(z.namelist()):
            if '__MACOSX/' in path or not path.lower().endswith('.wav'):
                continue
            key = '/'.join(path.split('/')[-2:])
            if not re.fullmatch(r'(train/normal|test/(normal|anomaly))_id_\d+_\d+\.wav', key):
                raise ValueError(key)
            x = read_pcm(z.read(path))
            if len(x) != (176000 if machine == 'ToyCar' else 160000):
                raise ValueError('Unexpected recording duration')
            rows.append(features(x))
            names.append(key)
            if len(rows) % 1000 == 0:
                print(machine, len(rows), 'clips processed', flush=True)
    if len(set(names)) != len(names) or not names:
        raise ValueError('Missing or duplicate inputs')
    dest.mkdir(exist_ok=True, parents=True)
    np.savez_compressed(dest / f'{machine}.npz', names=np.array(names), x=np.stack(rows))
    train = sum(n.startswith('train/') for n in names)
    print(machine, train, 'training and calibration clips,', len(names)-train, 'test clips')


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('machine', choices=[*ARCHIVES, 'all'])
    ap.add_argument('--cache', type=Path, required=True)
    ap.add_argument('--output', type=Path, default=Path('features'))
    args = ap.parse_args()
    for kind in ARCHIVES if args.machine == 'all' else [args.machine]:
        prepare(download(kind, args.cache), kind, args.output)
