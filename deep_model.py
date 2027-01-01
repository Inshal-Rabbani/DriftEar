"""DriftEar's per-device denoising models. Only train/normal recordings enter fit_device."""
import json
from pathlib import Path
import struct

import numpy as np
from scipy.spatial.distance import cdist

ROOT = Path(__file__).resolve().parent
VIEWS = (slice(0, 512), slice(512, 896), slice(896, 1024))
LEVELS = (80, 90, 95, 99)
MODES = ('blend', 'neural', 'linear')
MAGIC = b'DEAR0001'


def descriptor(features):
    # Combine average power and the geometric mean spectrum. Retain all dynamics.
    f = np.asarray(features, dtype='float64')/100
    return np.concatenate([.65*f[:, :512]+.35*f[:, 512:1024], f[:, 1024:]], axis=1)


def standard(x, net):
    return (x-net['center'])/net['spread']


def forward(z, net):
    a = np.clip(z, -6, 6)
    for i in range(6):
        a = a@net[f'w{i}']+net[f'b{i}']
        if i != 5:
            a = np.maximum(0, a)
        if i == 2:
            latent = a
    return a, latent


def energy(residual):
    sq = residual**2
    # Isolated tones can otherwise disappear in a broadband average.
    k = int(np.ceil(sq.shape[1]*.02))
    peak = np.partition(sq, -k, axis=1)[:, -k:].mean(1)
    return np.log(1e-8 + .65*np.sqrt(sq.mean(1))+.35*np.sqrt(peak))


def evidence(z, net):
    rebuilt, latent = forward(z, net)
    components = [energy((z-rebuilt)[:, sl]) for sl in VIEWS]
    for i, sl in enumerate(VIEWS):
        x = z[:, sl]-net[f'mu{i}']
        u = net[f'axes{i}']
        components.append(energy(x-(x@u.T)@u))
    # Three nearest bottleneck vectors among the fit examples.
    embedding = (latent-net['lc'])/net['ls']
    d = cdist(embedding, net['bank'])
    components.append(np.log(1e-8 + np.partition(d, 2, axis=1)[:, :3].mean(1)))
    return np.column_stack(components)


def scores(x, net):
    raw = evidence(standard(x, net), net)
    r = (raw-net['median'])/net['scale']

    def pool(v):
        return .55*v.max(1) + .45*v.mean(1)

    ae = pool(r[:, :3])
    linear = pool(r[:, 3:6])
    neural = .85*ae + .15*r[:, 6]
    return np.column_stack([.65*neural+.35*linear, neural, linear])


def cutoff(values, level):
    # One-sided order statistic on an independent normal calibration split.
    index = min(len(values), int(np.ceil((len(values)+1)*level/100)))-1
    return np.sort(values, axis=0)[index]


def fit_device(x, seed):
    from sklearn.neural_network import MLPRegressor

    nfit, nscale = int(len(x)*.70), int(len(x)*.10)
    if min(nfit, nscale, len(x)-nfit-nscale) < 20:
        raise ValueError('Too few normal training recordings')
    train, scale, cal = np.split(x, [nfit, nfit+nscale])
    # Input samples are already in a seeded random order.
    rng = np.random.default_rng(seed)
    net = {}
    def save(key, array):
        net[key] = np.asarray(array, dtype='<f4').astype('float64')

    save('center', train.mean(0))
    save('spread', np.maximum(train.std(0), .12))
    z = standard(train, net)
    clean = np.clip(z, -5, 5).astype('float32')
    ae = MLPRegressor(hidden_layer_sizes=(96, 40, 16, 40, 96), activation='relu',
                      solver='adam', alpha=.01, batch_size=64, learning_rate_init=.0015,
                      random_state=seed, shuffle=True)
    for _ in range(65):
        noisy = clean+.12*rng.standard_normal(clean.shape, dtype='float32')
        noisy[rng.random(clean.shape, dtype='float32') < .15] = 0.
        ae.partial_fit(noisy, clean)
    for i, (w, b) in enumerate(zip(ae.coefs_, ae.intercepts_, strict=True)):
        save(f'w{i}', w)
        save(f'b{i}', b)
    _, latent = forward(z, net)
    save('lc', latent.mean(0))
    save('ls', np.maximum(latent.std(0), .1))
    save('bank', (latent-net['lc'])/net['ls'])
    for i, sl in enumerate(VIEWS):
        block = clean[:, sl].astype('float64')
        save(f'mu{i}', block.mean(0))
        block -= net[f'mu{i}']
        eig, basis = np.linalg.eigh(block.T@block/len(block))
        keep = np.arange(len(eig)-1, len(eig)-65, -1)
        # Regularized residuals reduce the influence of common variation.
        shrink = np.sqrt(np.maximum(0, 1-np.sqrt(.25/(np.maximum(eig[keep], 0)+.25))))
        save(f'axes{i}', basis[:, keep].T*shrink[:, None])
    normal = evidence(standard(scale, net), net)
    save('median', np.median(normal, axis=0))
    save('scale', np.maximum(.03, 1.4826*np.median(np.abs(normal-net['median']), axis=0)))
    calibration = scores(cal, net)
    save('thresholds', np.stack([cutoff(calibration, p) for p in LEVELS]))
    save('counts', [len(train), len(scale), len(cal)])
    if not all(np.isfinite(v).all() for v in net.values()):
        raise ValueError('Invalid model parameters')
    return net


def save_models(path, models):
    """Portable data-only container. UTF-8 JSON layout plus row-major float32 tensors."""
    layout, chunks, offset = {}, [], 0
    for mid, net in models.items():
        layout[mid] = {}
        for key, arr in net.items():
            a = np.asarray(arr, dtype='<f4')
            layout[mid][key] = [offset, list(a.shape)]
            chunks.append(a.tobytes())
            offset += a.size
    header = json.dumps(layout, separators=(',', ':')).encode()
    header += b' '*(-len(header) % 4)
    path.write_bytes(MAGIC+struct.pack('<I', len(header))+header+b''.join(chunks))


def load_models(path):
    buf = path.read_bytes()
    if buf[:8] != MAGIC:
        raise ValueError('Unknown model format')
    base = struct.unpack('<I', buf[8:12])[0]+12
    layout = json.loads(buf[12:base])
    return {mid: {name: np.frombuffer(buf, '<f4', count=int(np.prod(shape)),
                                      offset=base+4*start).reshape(shape).astype('float64')
                  for name, (start, shape) in entry.items()} for mid, entry in layout.items()}


if __name__ == '__main__':
    import argparse
    from deep_features import features, read_pcm
    from real_audio import ARCHIVES

    parser = argparse.ArgumentParser(description='Score a DCASE-format 16 kHz mono PCM16 WAV')
    parser.add_argument('machine', choices=ARCHIVES)
    parser.add_argument('device', help='Two-digit ID such as 00 or 01')
    parser.add_argument('wav', type=Path)
    parser.add_argument('--level', type=int, choices=LEVELS, default=90)
    args = parser.parse_args()
    model = load_models(ROOT/f'{args.machine}.dear')[args.device]
    wave = read_pcm(args.wav.read_bytes())
    if len(wave) != (176000 if args.machine=='ToyCar' else 160000):
        parser.error('Use 11 seconds for ToyCar and 10 seconds for other types.')
    s = scores(descriptor(features(wave)[None]), model)[0, 0]
    t = model['thresholds'][LEVELS.index(args.level), 0]
    print(f"Score {s:.5f}  Cutoff {t:.5f}  {'Flagged' if s > t else 'No alarm'}")
