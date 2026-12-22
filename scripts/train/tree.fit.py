#!/usr/bin/env python3
"""Trains the value and the policy network of the four-in-a-row app (src/apps/tree).

    python3 -I scripts/train/tree.fit.py <folder with gen*.bin> <newest generation> [epochs]

Input: the records of tree.selfplay.ts. Both networks see the board from the side to move:
128 numbers for whose bead is in each cell, 456 for the beads on each line that only one side
holds. Two hidden layers, 32 and 16 wide for the value, 64 and 32 for the policy. The value network learns how the game ended, mixed with
what the search said; the policy network learns which rods the search liked. The eight ways to
turn and mirror the square board are used as extra data. Weights are rounded to int8 *before*
they are measured, so every number the page shows is one the browser reproduces.
Writes src/apps/tree/engine/nets.json and tests/fixtures/tree-nets.json. Four threads, CPU only.
"""
import base64, glob, hashlib, json, os, sys, time
import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F

SEED = 20261222
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, '..', '..'))
WIN = 10000
RECORD = np.dtype([('b', '<i4', 4), ('z', 'i1'), ('top', '<i2'), ('s', '<i2', 16)])
VALUE, POLICY = (32, 16, 1), (64, 32, 16)


def lines():
    """Same walk as board.ts, so that line number i means the same on both sides."""
    out = []
    ok = lambda v: 0 <= v < 4
    for level in range(4):
        for row in range(4):
            for col in range(4):
                for dl in (0, 1):
                    for dr in (-1, 0, 1):
                        for dc in (-1, 0, 1):
                            if dl == 0 and (dr < 0 or (dr == 0 and dc <= 0)):
                                continue
                            if ok(col + 3 * dc) and ok(row + 3 * dr) and ok(level + 3 * dl):
                                out.append([col + k * dc + 4 * (row + k * dr) + 16 * (level + k * dl) for k in range(4)])
    return np.array(out)


LINES = lines()
assert LINES.shape == (76, 4)
INPUTS = 128 + 6 * 76


def symmetries():
    """The eight turns and mirrors of the board, as permutations of rods, cells and inputs."""
    known = {tuple(sorted(l)): i for i, l in enumerate(LINES)}
    out = []
    for k in range(8):
        rods = np.zeros(16, int)
        for r in range(16):
            c, w = r % 4, r // 4
            if k & 1: c = 3 - c
            if k & 2: w = 3 - w
            if k & 4: c, w = w, c
            rods[r] = c + 4 * w
        cells = np.concatenate([rods + 16 * l for l in range(4)])
        ln = np.array([known[tuple(sorted(cells[l]))] for l in LINES])
        inputs = np.concatenate([cells, 64 + cells, (128 + 6 * ln[:, None] + np.arange(6)).ravel()])
        out.append((torch.tensor(np.argsort(rods)), torch.tensor(np.argsort(inputs))))
    return out


def inputs_of(b):
    """b: (n, 4) int32, low and high half of the side to move, then of the other."""
    bits = np.unpackbits(b.astype('<i4').view(np.uint8).reshape(len(b), 16), axis=1, bitorder='little').reshape(len(b), 2, 64)
    count = bits[:, :, LINES].sum(3)
    x = np.zeros((len(b), INPUTS), np.uint8)
    x[:, :128] = bits.reshape(len(b), 128)
    for who in (0, 1):
        for n in (1, 2, 3):
            x[:, 128 + who * 3 + n - 1::6] = (count[:, who] == n) & (count[:, 1 - who] == 0)
    return x


class Net(nn.Module):
    def __init__(self, wide, narrow, out):
        super().__init__()
        self.a, self.b, self.c = nn.Linear(INPUTS, wide), nn.Linear(wide, narrow), nn.Linear(narrow, out)
        nn.init.normal_(self.a.weight, 0, 0.05)

    def forward(self, x):
        return self.c(F.relu(self.b(F.relu(self.a(x)))))


NAMES = {'a.weight': 'a', 'a.bias': 'ab', 'b.weight': 'b', 'b.bias': 'bb', 'c.weight': 'c', 'c.bias': 'cb'}


def quantise(model):
    """int8 weights, one scale per tensor; the first index of a matrix is the input it belongs to."""
    out = {}
    with torch.no_grad():
        for name, p in model.named_parameters():
            s = float(np.float32(float(p.abs().max()) / 127))
            q = torch.round(p / s).clamp(-127, 127)
            p.copy_(q * s)
            q = q.T if q.dim() == 2 else q
            out[NAMES[name]] = {'scale': s, 'data': base64.b64encode(q.contiguous().to(torch.int8).numpy().tobytes()).decode()}
    return out


def main():
    folder, newest = sys.argv[1], int(sys.argv[2])
    epochs = int(sys.argv[3]) if len(sys.argv) > 3 else 10
    torch.set_num_threads(4)
    torch.manual_seed(SEED)
    rng = np.random.default_rng(SEED)
    t0 = time.time()
    # the generation before is kept: it shows the network positions good play avoids
    used = [g for g in (newest - 1, newest) if g >= 0]
    parts = [np.fromfile(os.path.join(folder, f'gen{g}.bin'), RECORD) for g in used]
    # whole games go to the test set, never single positions of a game that was trained on
    def split(d):
        beads = np.array([bin(int(v) & 0xffffffff).count('1') for v in d['b'].ravel()]).reshape(-1, 4).sum(1)
        fresh = np.concatenate([[True], (np.diff(beads) != 1) & (d['z'][1:] != 2)])
        return np.cumsum(fresh) % 20 == 0
    tests = [split(d) for d in parts]
    train = np.concatenate([d[~t] for d, t in zip(parts, tests)])
    test = parts[-1][tests[-1]]
    x, tx = torch.tensor(inputs_of(train['b'])), torch.tensor(inputs_of(test['b'])).float()

    def targets(d):
        z = d['z'].astype(np.float32)
        top = np.clip(d['top'].astype(np.float32) / 1000, -1, 1)
        s = d['s'].astype(np.float32)
        legal = d['s'] != -32768
        hot = np.where(legal, np.maximum(s, d['top'][:, None] - 2000.) - d['top'][:, None], -1e9) / 90
        p = np.exp(hot)
        # a move tried on the side has no result: only the search can say what it is worth
        side = d['z'] == 2
        v = np.where(side, top, z if newest == 0 else 0.5 * z + 0.5 * top)
        w = np.where(side & (newest == 0) & (np.abs(top) < 1), 0., 1.).astype(np.float32)
        return torch.tensor(v), torch.tensor(w), torch.tensor(p / p.sum(1, keepdims=True)), torch.tensor(legal)

    v, w, p, ok = targets(train)
    tz, tp, tok = torch.tensor(test['z'].astype(np.float32)), torch.tensor(test['s'].astype(np.int64)), torch.tensor(test['s'] != -32768)
    squash = lambda o: o / (1 + o.abs())
    turns = symmetries()
    value, policy = Net(*VALUE), Net(*POLICY)
    n, batch = len(train), 1024
    steps = epochs * (n // batch)
    opt = torch.optim.AdamW([*value.parameters(), *policy.parameters()], lr=3e-3, weight_decay=2e-3)
    plan = torch.optim.lr_scheduler.OneCycleLR(opt, max_lr=4e-3, total_steps=steps, pct_start=0.15)
    for epoch in range(epochs):
        order, sums = torch.tensor(rng.permutation(n)), [0., 0.]
        for k in range(n // batch):
            i = order[k * batch:(k + 1) * batch]
            rods, ins = turns[int(rng.integers(8))]
            xb = x[i][:, ins].float()
            lv = ((squash(value(xb)[:, 0]) - v[i]) ** 2 * w[i]).mean()
            logits = policy(xb).masked_fill(~ok[i][:, rods], -1e9)
            lp = -(p[i][:, rods] * F.log_softmax(logits, 1)).sum(1).mean()
            opt.zero_grad()
            (lv + 0.3 * lp).backward()
            opt.step()
            plan.step()
            sums[0] += lv.item(); sums[1] += lp.item()
        print(f'epoch {epoch} value {sums[0] / (n // batch):.4f} policy {sums[1] / (n // batch):.4f} {time.time() - t0:.0f}s', flush=True)

    packed = {'value': quantise(value), 'policy': quantise(policy)}
    with torch.no_grad():
        out = squash(value(tx)[:, 0])
        sides = tz.abs() == 1
        known = tz != 2
        logits = policy(tx).masked_fill(~tok, -1e9)
        place = logits.argsort(1, descending=True)
        best = tp.max(1, keepdim=True).values
        good = (tp == best).gather(1, place)
        kept = {str(k): round(float(good[:, :k].any(1).float().mean()), 4) for k in (1, 2, 3, 4, 6, 8)}
        report = {
            'seed': SEED, 'generation': newest, 'epochs': epochs, 'positions': int(n), 'test': int(len(test)),
            'value': {'error': round(float(F.mse_loss(out[known], tz[known])), 4), 'blind': round(float((tz[known] ** 2).mean()), 4), 'side': round(float(((out > 0) == (tz > 0))[sides].float().mean()), 4)},
            'policy': {'kept': kept},
        }
    blob = json.dumps(packed, separators=(',', ':'), sort_keys=True)
    report['sha256'] = hashlib.sha256(blob.encode()).hexdigest()
    report['bytes'] = sum(len(base64.b64decode(t['data'])) for m in packed.values() for t in m.values())
    print(json.dumps(report, indent=1), f'{time.time() - t0:.0f}s')
    engine = os.path.join(ROOT, 'src', 'apps', 'tree', 'engine')
    with open(os.path.join(engine, 'nets.json'), 'w') as fh:
        fh.write(json.dumps({'report': report, **packed}, separators=(',', ':'), sort_keys=True))
    # a few positions with every answer, for the parity test of the browser's own arithmetic
    probe = np.linspace(0, len(test) - 1, 24).astype(int)
    with torch.no_grad():
        first = F.relu(value.a(tx[probe]))
        parity = {'boards': test['b'][probe].tolist(), 'value': squash(value(tx[probe])[:, 0]).tolist(), 'policy': policy(tx[probe]).tolist(),
                  'hidden': [float(s) for s in first.sum(1)], 'inputs': tx[probe].sum(1).int().tolist()}
    os.makedirs(os.path.join(ROOT, 'tests', 'fixtures'), exist_ok=True)
    with open(os.path.join(ROOT, 'tests', 'fixtures', 'tree-nets.json'), 'w') as fh:
        fh.write(json.dumps(parity, separators=(',', ':')))


if __name__ == '__main__':
    main()
