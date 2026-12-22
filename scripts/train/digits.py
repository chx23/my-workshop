#!/usr/bin/env python3
"""Trains the handwriting readers used by the robot-arm app (src/apps/arm).

    python3 -I scripts/train/digits.py <folder with the four MNIST .gz files> [--quick]

Three readers are produced from the same data and measured on the same 10 000 test digits:

  template  the average picture of every digit, compared by normalised correlation
  small     784 -> 24 -> 10, one hidden layer
  conv      two small convolutions, then 10 outputs

Weights are rounded to int8 *before* they are measured, so every number the app shows is a
number the browser reproduces. Data: MNIST (Y. LeCun, C. Cortes, C. Burges), CC BY-SA 3.0,
https://ossci-datasets.s3.amazonaws.com/mnist/ . The images stay outside the repository;
only the weights and a few test digits are written to src/apps/arm/engine/.
"""
import base64, gzip, hashlib, json, math, os, sys, time
from concurrent.futures import ProcessPoolExecutor
import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F

SEED = 20261222
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.normpath(os.path.join(HERE, '..', '..', 'src', 'apps', 'arm', 'engine'))
MD5 = {
    'train-images-idx3-ubyte.gz': 'f68b3c2dcbeaaa9fbdd348bbdeb94873',
    'train-labels-idx1-ubyte.gz': 'd53e105ee54ea40749a09fcbcd1e9432',
    't10k-images-idx3-ubyte.gz': '9fb629c4189551a2d022fa330f9573f3',
    't10k-labels-idx1-ubyte.gz': 'ec29112dd5afa0611ce80d1b7f02629c',
}


def load(folder, name):
    path = os.path.join(folder, name)
    raw = open(path, 'rb').read()
    assert hashlib.md5(raw).hexdigest() == MD5[name], f'{name}: unexpected content'
    data = gzip.decompress(raw)
    if 'images' in name:
        return np.frombuffer(data, np.uint8, offset=16).reshape(-1, 28, 28)
    return np.frombuffer(data, np.uint8, offset=8)


class Small(nn.Module):
    def __init__(self):
        super().__init__()
        self.a = nn.Linear(784, 24)
        self.b = nn.Linear(24, 10)

    def forward(self, x):
        return self.b(F.relu(self.a(x.flatten(1))))


class Conv(nn.Module):
    def __init__(self):
        super().__init__()
        self.a = nn.Conv2d(1, 8, 5, stride=2, padding=2)
        self.b = nn.Conv2d(8, 16, 5, stride=2, padding=2)
        self.c = nn.Linear(784, 10)

    def forward(self, x):
        return self.c(F.relu(self.b(F.relu(self.a(x)))).flatten(1))


def warp(x, deg, dx, dy, scale):
    """Rotate / shift / scale a batch. All arguments are tensors of length len(x)."""
    t = deg * math.pi / 180
    c, s = torch.cos(t) / scale, torch.sin(t) / scale
    m = torch.stack([torch.stack([c, s, dx], 1), torch.stack([-s, c, dy], 1)], 1)
    grid = F.affine_grid(m, x.shape, align_corners=False)
    return F.grid_sample(x, grid, align_corners=False)


def train(model, x, y, epochs, spin):
    opt = torch.optim.AdamW(model.parameters(), lr=2e-3, weight_decay=1e-3)
    steps = epochs * (len(x) // 128)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, 6e-3, total_steps=steps)
    g = torch.Generator().manual_seed(SEED)
    for _ in range(epochs):
        order = torch.randperm(len(x), generator=g)
        for i in range(0, len(x) - 127, 128):
            b = order[i:i + 128]
            r = lambda k: torch.rand(len(b), generator=g) * 2 * k - k
            xb = warp(x[b], r(spin), r(0.14), r(0.14), 1 + r(0.16))
            loss = F.cross_entropy(model(xb), y[b], label_smoothing=0.03)
            opt.zero_grad(); loss.backward(); opt.step(); sched.step()
    return model.eval()


def fit(kind, folder, epochs):
    """One reader, trained in its own process. The result depends only on SEED."""
    torch.manual_seed(SEED); torch.set_num_threads(6)
    x = torch.tensor(load(folder, 'train-images-idx3-ubyte.gz') / 255., dtype=torch.float32)[:, None]
    y = torch.tensor(load(folder, 'train-labels-idx1-ubyte.gz').astype(np.int64))
    model = train({'small': Small, 'conv': Conv}[kind](), x, y, epochs, 14)
    return {k: v.numpy() for k, v in model.state_dict().items()}


def quantise(model):
    """int8 weights and biases, one scale per tensor, written back into the model."""
    out = {}
    with torch.no_grad():
        for name, p in model.named_parameters():
            s = float(p.abs().max()) / 127
            q = torch.round(p / s).clamp(-127, 127)
            s = float(np.float32(s))
            p.copy_(q * s)
            out[name] = {'scale': s, 'data': base64.b64encode(q.to(torch.int8).numpy().tobytes()).decode()}
    return out


def main():
    folder = sys.argv[1]
    quick = '--quick' in sys.argv
    torch.manual_seed(SEED); np.random.seed(SEED); torch.set_num_threads(8)
    xi, yi = load(folder, 'train-images-idx3-ubyte.gz'), load(folder, 'train-labels-idx1-ubyte.gz')
    ti, tl = load(folder, 't10k-images-idx3-ubyte.gz'), load(folder, 't10k-labels-idx1-ubyte.gz')
    x = torch.tensor(xi / 255., dtype=torch.float32)[:, None]
    y = torch.tensor(yi.astype(np.int64))
    t = torch.tensor(ti / 255., dtype=torch.float32)[:, None]
    l = torch.tensor(tl.astype(np.int64))

    # ---- template: the average picture of each digit, zero-mean and unit length
    mean = torch.stack([x[y == d].mean(0)[0] for d in range(10)]).flatten(1)
    mean = mean - mean.mean(1, keepdim=True)
    mean = mean / mean.norm(dim=1, keepdim=True)
    ts = float(mean.abs().max()) / 127
    ts = float(np.float32(ts))
    tq = torch.round(mean / ts).clamp(-127, 127)
    mean = tq * ts
    template = lambda b: (lambda v: (v / v.norm(dim=1, keepdim=True).clamp_min(1e-6)) @ mean.T)(b.flatten(1) - b.flatten(1).mean(1, keepdim=True))

    t0 = time.time()
    small, conv = Small().eval(), Conv().eval()
    with ProcessPoolExecutor(2) as pool:
        jobs = [pool.submit(fit, k, folder, 1 if quick else 12) for k in ('small', 'conv')]
        for model, job in zip((small, conv), jobs):
            model.load_state_dict({k: torch.tensor(v) for k, v in job.result().items()})
    weights = {'template': {'mean': {'scale': ts, 'data': base64.b64encode(tq.to(torch.int8).numpy().tobytes()).decode()}},
               'small': quantise(small), 'conv': quantise(conv)}
    readers = {'template': template, 'small': small, 'conv': conv}

    report = {'seed': SEED, 'test': len(t), 'accuracy': {}, 'digits1to8': {}, 'tilt': {'degrees': [0, 5, 10, 15, 20, 25, 30, 35, 40, 45]}}
    ones = (l >= 1) & (l <= 8)
    with torch.no_grad():
        for k, f in readers.items():
            p = f(t).argmax(1)
            report['accuracy'][k] = round(float((p == l).float().mean()), 4)
            report['digits1to8'][k] = round(float((p == l)[ones].float().mean()), 4)
            row = []
            for deg in report['tilt']['degrees']:
                ok = 0
                for sign in (-1, 1):
                    n = len(t)
                    w = warp(t, torch.full((n,), float(deg * sign)), torch.zeros(n), torch.zeros(n), torch.ones(n))
                    ok += float((f(w).argmax(1) == l).float().mean())
                row.append(round(ok / 2, 4))
            report['tilt'][k] = row
    print(json.dumps(report, indent=1), f'{time.time() - t0:.0f}s')
    if quick:
        return

    blob = json.dumps(weights, separators=(',', ':'), sort_keys=True)
    report['sha256'] = hashlib.sha256(blob.encode()).hexdigest()
    np.savez(os.path.join(folder, 'readers.npz'), **{f'{m}.{n}': np.frombuffer(base64.b64decode(v['data']), np.int8) for m, d in weights.items() for n, v in d.items()})

    # ---- a few digits with every intermediate number, for the parity test
    probe = [int(np.flatnonzero(tl == d)[3]) for d in range(1, 9)]
    with torch.no_grad():
        b = t[probe]
        a1 = F.relu(conv.a(b)); a2 = F.relu(conv.b(a1))
        parity = {'index': probe, 'label': [int(tl[i]) for i in probe],
                  'image': [base64.b64encode(ti[i].tobytes()).decode() for i in probe],
                  'template': template(b).tolist(), 'small': small(b).tolist(), 'conv': conv(b).tolist(),
                  'convA': [float(v) for v in a1.sum((1, 2, 3))], 'convB': [float(v) for v in a2.sum((1, 2, 3))]}

    os.makedirs(OUT, exist_ok=True)
    root = os.path.join(HERE, '..', '..')
    with open(os.path.join(OUT, 'readers.json'), 'w') as fh:
        fh.write(json.dumps({'report': report, 'weights': weights}, separators=(',', ':'), sort_keys=True))
    os.makedirs(os.path.join(root, 'tests', 'fixtures'), exist_ok=True)
    with open(os.path.join(root, 'tests', 'fixtures', 'arm-readers.json'), 'w') as fh:
        fh.write(json.dumps(parity, separators=(',', ':')))

    # ---- every reader's answer on the test digits 1..8, used to pick the exhibition boards
    with torch.no_grad():
        scores = {k: f(t).numpy() for k, f in readers.items()}
    np.savez(os.path.join(folder, 'scores.npz'), images=ti, labels=tl, **scores)
    print('sha256', report['sha256'])


if __name__ == '__main__':
    main()
