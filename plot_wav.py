"""Inspect a 5–90 s WAV locally with SciPy and the same default DriftEar engine."""
import argparse
from pathlib import Path
from math import gcd
import json
import subprocess
import numpy as np
from scipy.io import wavfile
from scipy.signal import resample_poly, stft
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt

ROOT = Path(__file__).resolve().parent
RATE = 16000


def load(path):
    sr, x = wavfile.read(path)
    if not 5 <= len(x)/sr <= 90:
        raise ValueError('Choose a 5–90 second WAV.')
    if x.dtype.kind == 'u':
        x = (x.astype(float)-128)/128
    elif x.dtype.kind == 'i':
        x = x.astype(float)/float(-int(np.iinfo(x.dtype).min))
    elif x.dtype.kind != 'f':
        raise ValueError('Use integer PCM or floating-point WAV audio.')
    if x.ndim == 2:
        x = x.mean(axis=1)
    if not np.isfinite(x).all():
        raise ValueError('Invalid audio samples.')
    if sr != RATE:
        d = gcd(sr, RATE)
        x = resample_poly(x, RATE//d, sr//d)
    return np.asarray(x, dtype='<f4')


def trace(x):
    p = subprocess.run(['node', str(ROOT/'trace.mjs')], input=x.tobytes(),
                       stdout=subprocess.PIPE, check=True)
    return json.loads(p.stdout)


def plot(audio, dest):
    x = load(audio)
    result = trace(x)
    bg, ink, mint, amber = '#0b1623', '#ebf3fc', '#72f0ce', '#ffaf7c'
    fig, axes = plt.subplots(3, 1, sharex=True, figsize=(12, 7), facecolor=bg,
                             gridspec_kw={'height_ratios': [1, 1.65, 1]})
    fig.subplots_adjust(left=.095, right=.955, top=.834, bottom=.108, hspace=.185)
    fig.text(.06,.92,'DriftEar   /   Acoustic trace',color=ink,weight='bold',size=19)
    fig.text(.06,.866,'PCA + 3-NN    ·    0–4 s reference    ·    Shaded orange intervals mark detected events',
             color='#a8b9c9', size=11)
    count = len(result['events'])
    fig.text(.95,.92,f"{count} event" + ("" if count == 1 else "s"),color=amber,weight='bold',ha='right',size=14)
    for ax in axes:
        ax.set_facecolor('#111f2e')
        ax.tick_params(colors='#afc2d4', length=0, pad=7, labelsize=9)
        ax.spines[:].set_visible(False)
        ax.set_xlim(0, len(x)/RATE)
        ax.axvline(4, color=mint, lw=1.2, ls='--', zorder=4)
        for a,b in result['events']:
            ax.axvspan(a, b, color=amber, alpha=.15, zorder=2)
    # Min/max envelope preserves transients on a long waveform.
    n = max(1, len(x)//3200)
    idx = np.arange(0,len(x),n)
    axes[0].fill_between(idx/RATE, np.minimum.reduceat(x,idx), np.maximum.reduceat(x,idx),
                         color=mint, lw=.4)
    axes[0].set_ylabel('Amplitude',color=ink)
    f,t,s = stft(x, fs=RATE, nperseg=1024, noverlap=768, boundary=None, padded=False)
    db = 20*np.log10(np.maximum(1e-7, np.abs(s)))
    axes[1].imshow(db-db.max(), extent=[t[0],t[-1],f[0],f[-1]], origin='lower',
                   aspect='auto', vmin=-75, vmax=0, cmap='magma', interpolation='nearest')
    axes[1].set_ylabel('Frequency (Hz)',color=ink)
    axes[1].text(.987,.87,'−75 to 0 dB relative to peak',transform=axes[1].transAxes,
                 color=ink,ha='right',size=9,bbox=dict(fc=bg,ec='none',alpha=.85))
    axes[2].plot(result['times'], result['ratios'], color=amber, lw=1.2)
    axes[2].axhline(1, color=ink, lw=.9, ls='--')
    axes[2].set_ylim(bottom=0)
    axes[2].set_xlabel('Time (s)', color=ink, labelpad=9)
    axes[2].set_ylabel('Score / cutoff', color=ink)
    fig.savefig(dest, dpi=155)
    plt.close(fig)
    return result['events']


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('wav', type=Path)
    parser.add_argument('--output', type=Path, default=Path('trace.png'))
    args = parser.parse_args()
    if args.output.suffix.lower() not in {'.png', '.pdf', '.svg'}:
        parser.error('Use a PNG, PDF or SVG output file.')
    print('Detected intervals (seconds):', plot(args.wav, args.output))
