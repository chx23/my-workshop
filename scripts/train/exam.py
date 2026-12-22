"""Picks the 12 test boards of the arm's last act: python3 scripts/train/exam.py <MNIST folder>.

Every digit comes from the MNIST test set, which no reader has ever trained on. The mix is chosen on
purpose (and the page says so): most boards are plain, a few hold a digit that is hard to read.
Pictures are stored with 4 bits per pixel, and all scores here are computed from those 4 bits.
"""
import base64, json, pathlib, sys
from itertools import permutations
import numpy as np

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from digits import SEED, load  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parents[2]
W = json.loads((ROOT / 'src/apps/arm/engine/readers.json').read_text())['weights']
arr = lambda t, *shape: (np.frombuffer(base64.b64decode(t['data']), np.int8).astype(np.float32) * t['scale']).reshape(shape)


def softmax(z):
    e = np.exp(z - z.max(1, keepdims=True))
    return e / e.sum(1, keepdims=True)


def small(x):
    h = np.maximum(0, x @ arr(W['small']['a.weight'], 24, 784).T + arr(W['small']['a.bias'], 24))
    return h @ arr(W['small']['b.weight'], 10, 24).T + arr(W['small']['b.bias'], 10)


def conv(x):
    def layer(x, w, b):
        x = np.pad(x, ((0, 0), (0, 0), (2, 2), (2, 2)))
        v = np.lib.stride_tricks.sliding_window_view(x, (5, 5), axis=(2, 3))[:, :, ::2, ::2]
        return np.maximum(0, np.einsum('nchwij,kcij->nkhw', v, w, optimize=True) + b[None, :, None, None])
    c = W['conv']
    h = layer(x.reshape(-1, 1, 28, 28), arr(c['a.weight'], 8, 1, 5, 5), arr(c['a.bias'], 8))
    h = layer(h, arr(c['b.weight'], 16, 8, 5, 5), arr(c['b.bias'], 16))
    return h.reshape(len(x), -1) @ arr(c['c.weight'], 10, 784).T + arr(c['c.bias'], 10)


def template(x):
    v = x - x.mean(1, keepdims=True)
    v = v / np.maximum(1e-6, np.linalg.norm(v, axis=1, keepdims=True))
    return v @ arr(W['template']['mean'], 10, 784).T * 24


PERMS = np.array(list(permutations(range(8))))


def read(p):
    """p: 8 cells × 8 digits. Returns (plain reading, joint reading, how sure the joint one is)."""
    lp = np.log(np.maximum(p, 1e-9))
    s = lp[np.arange(8), PERMS].sum(1)
    o = np.argsort(-s)[:2]
    q = np.sort(p, 1)[:, ::-1]
    return p.argmax(1), PERMS[o[0]], 1 / (1 + np.exp(s[o[1]] - s[o[0]])), float((q[:, 0] / (q[:, 0] + q[:, 1])).min())


def main():
    folder = sys.argv[1]
    xi, yi = load(folder, 't10k-images-idx3-ubyte.gz'), load(folder, 't10k-labels-idx1-ubyte.gz')
    q = np.round(xi / 17).astype(np.uint8)
    x = (q * 17 / 255).astype(np.float32).reshape(len(q), -1)
    P = {k: softmax(f(x)[:, 1:9]) for k, f in (('template', template), ('small', small), ('conv', conv))}
    rng = np.random.default_rng(SEED)
    by = [np.flatnonzero(yi == d) for d in range(1, 9)]
    kinds = {'plain': [], 'saved': [], 'unsure': []}
    want = {'plain': 7, 'saved': 4, 'unsure': 1}
    truth = np.arange(8)
    for _ in range(60000):
        ids = np.array([rng.choice(b) for b in by])
        s, sj, sc, sm = read(P['small'][ids])
        c = P['conv'][ids].argmax(1)
        if (c != truth).any() or read(P['conv'][ids])[2] < .999:
            continue
        joint = (sj == truth).all()
        if (s == truth).all() and joint and sc > .995 and sm > .97:
            kind = 'plain'
        elif not (s == truth).all() and joint and .985 < sc:
            kind = 'saved'
        elif not joint and .52 < sc < .8:
            kind = 'unsure'
        else:
            continue
        if len(kinds[kind]) < want[kind]:
            kinds[kind].append((ids, float(sc)))
        if all(len(kinds[k]) == want[k] for k in want):
            break
    picked = [(k, *b) for k in kinds for b in kinds[k]]
    order = rng.permutation(len(picked))
    boards = []
    for i in order:
        kind, ids, sure = picked[i]
        pix = q[ids].reshape(-1)
        boards.append({'kind': kind, 'source': [int(n) for n in ids], 'pixels': base64.b64encode((pix[::2] << 4 | pix[1::2]).tobytes()).decode()})
        print(kind, 'sure %.3f' % sure, 'template', read(P['template'][ids])[1] + 1, 'small', P['small'][ids].argmax(1) + 1)
    (ROOT / 'src/apps/arm/engine/exam.json').write_text(json.dumps({'seed': SEED, 'boards': boards}, separators=(',', ':')) + '\n')
    fixture = {'template': [], 'small': [], 'conv': []}
    for i in order[:2]:
        for k in fixture:
            fixture[k].append(np.round(P[k][picked[i][1]], 5).tolist())
    (ROOT / 'tests/fixtures/arm-exam.json').write_text(json.dumps(fixture, separators=(',', ':')) + '\n')


if __name__ == '__main__':
    main()
