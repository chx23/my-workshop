import type { RelicData, RelicKind, TreeNode } from '../../relics.ts';
import { codeFont, uiFont } from './Painting.tsx';

/** What each keepsake shows on its glass. Every number comes from the keepsake itself. */
type Draw<K extends RelicKind> = (c: CanvasRenderingContext2D, w: number, h: number, d: RelicData[K]) => void;

const INK = '#efe6d4';
const DIM = '#9aa3ad';
const GOLD = '#f5c451';
const BLUE = '#6bb7e0';
const FILL = '#1d2731';

function say(c: CanvasRenderingContext2D, text: string, x: number, y: number, font: string, color = INK, align: CanvasTextAlign = 'center') {
  c.font = font;
  c.fillStyle = color;
  c.textAlign = align;
  c.textBaseline = 'middle';
  c.fillText(text, x, y);
}
/** The largest size up to `px` at which the text fits. */
function fit(c: CanvasRenderingContext2D, text: string, x: number, y: number, max: number, px: number, color = INK, mono = false, align: CanvasTextAlign = 'center') {
  const face = mono ? codeFont : uiFont;
  c.font = face(px);
  const k = Math.min(1, max / c.measureText(text).width);
  say(c, text, x, y, face(Math.floor(px * k)), color, align);
}
function box(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, fill: string, r = 8) {
  c.fillStyle = fill;
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fill();
}
function line(c: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, color: string, width = 4) {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.beginPath();
  c.moveTo(x0, y0);
  c.lineTo(x1, y1);
  c.stroke();
}
const bin = (v: number, n: number) => (v & (2 ** n - 1)).toString(2).padStart(n, '0');
const signed = (v: number) => String(v).replace('-', '−');
/** At most `n` items, with a mark when some are left out. */
const some = <T,>(xs: readonly T[], n: number): [readonly T[], boolean] => [xs.slice(0, n), xs.length > n];

/** A tidy tree: leaves side by side, parents above the middle of their children. */
function tidy(count: number, kidsOf: (i: number) => readonly number[], root: number) {
  const at = new Map<number, readonly [number, number]>();
  let leaf = 0;
  let deep = 0;
  const walk = (i: number, d: number): number => {
    deep = Math.max(deep, d);
    const kids = d > 40 ? [] : kidsOf(i);
    const x = kids.length ? kids.map((k) => walk(k, d + 1)).reduce((a, b) => a + b, 0) / kids.length : leaf++;
    at.set(i, [x, d]);
    return x;
  };
  if (count) walk(root, 0);
  return { at, wide: Math.max(1, leaf - 1), deep: Math.max(1, deep) };
}
function flatten(t: TreeNode) {
  const ops: string[] = [];
  const kids: number[][] = [];
  const add = (n: TreeNode): number => {
    const i = ops.push(n.op) - 1;
    kids[i] = [];
    kids[i] = n.kids.map(add);
    return i;
  };
  add(t);
  return { ops, kids };
}
function drawTree(c: CanvasRenderingContext2D, w: number, h: number, count: number, kidsOf: (i: number) => readonly number[], name: ((i: number) => string) | null, hot: ReadonlySet<number>, top = 0.14) {
  const { at, wide, deep } = tidy(count, kidsOf, 0);
  const r = Math.max(name ? 24 : 7, Math.min(name ? 34 : 18, (w * 0.4) / (wide + 1)));
  const X = (i: number) => w * 0.09 + (at.get(i)![0] / wide) * w * 0.82 || w / 2;
  const Y = (i: number) => h * top + (at.get(i)![1] / deep) * h * (0.86 - top);
  for (const i of at.keys()) for (const k of kidsOf(i)) if (at.has(k)) line(c, X(i), Y(i), X(k), Y(k), hot.has(i) && hot.has(k) ? GOLD : '#4a5764', hot.has(i) && hot.has(k) ? 7 : 3);
  for (const i of at.keys()) {
    c.fillStyle = hot.has(i) ? GOLD : name ? '#2c4a5e' : '#7e8b98';
    c.beginPath();
    c.arc(X(i), Y(i), r, 0, 7);
    c.fill();
    if (name) fit(c, name(i), X(i), Y(i) + 1, r * 1.7, 38, hot.has(i) ? '#1b1204' : INK, true);
  }
}
function bars(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, values: readonly number[], color: string) {
  const top = Math.max(1, ...values.map(Math.abs));
  const gap = w / values.length;
  values.forEach((v, i) => box(c, x + i * gap + gap * 0.12, y + h - (Math.abs(v) / top) * h, gap * 0.76, Math.max(4, (Math.abs(v) / top) * h), color, 4));
}

export const ART: { readonly [K in Exclude<RelicKind, 'byte' | 'image' | 'drawing' | 'picture'>]: Draw<K> } = {
  gates(c, w, h, d) {
    const [list] = some(d.gates, 6);
    const cols = list.length > 4 ? 3 : 2;
    const rows = Math.ceil(list.length / cols);
    list.forEach((g, i) => {
      const x = (w * ((i % cols) + 0.5)) / cols;
      const y = (h * (Math.floor(i / cols) + 0.5)) / rows;
      box(c, x - w / cols / 2 + 12, y - h / rows / 2 + 12, w / cols - 24, h / rows - 24, FILL);
      fit(c, g.name, x, y - 22, w / cols - 50, 54, GOLD);
      say(c, `${g.nands} 个`, x, y + 38, uiFont(40, 500), DIM);
    });
  },
  adder(c, w, h, d) {
    const sign = d.subtract ? '−' : '+';
    const fits = (d.subtract ? d.a - d.b : d.a + d.b) === d.out;
    // four bits that wrapped round are not the answer to the sum in decimal, so the bits go first
    fit(c, fits ? `${d.a} ${sign} ${d.b} = ${d.out}` : bin(d.out, 4), w / 2, h * (fits ? 0.32 : 0.35), w * 0.86, 96, GOLD, !fits);
    fit(c, `${bin(d.a, 4)} ${sign} ${bin(d.b, 4)}${fits ? '' : ' ='}`, w / 2, h * (fits ? 0.62 : 0.13), w * 0.86, fits ? 54 : 46, INK, true);
    if (fits) fit(c, `= ${bin(d.out, 4)}`, w / 2, h * 0.82, w * 0.86, 54, INK, true);
    else {
      fit(c, `无符号数读 ${d.out}`, w / 2, h * 0.63, w * 0.86, 54);
      fit(c, `补码读 ${signed(d.out > 7 ? d.out - 16 : d.out)}`, w / 2, h * 0.82, w * 0.86, 54);
    }
  },
  memory(c, w, h, d) {
    d.cells.forEach((v, i) => {
      const y = h * (0.06 + i * 0.23);
      box(c, w * 0.2, y, w * 0.74, h * 0.19, FILL);
      say(c, String(i), w * 0.1, y + h * 0.1, codeFont(42), DIM);
      fit(c, `${bin(v, d.bits)}  ${v}`, w * 0.57, y + h * 0.1, w * 0.66, 48, i % 2 ? INK : GOLD, true);
    });
  },
  processor(c, w, h, d) {
    box(c, w * 0.06, h * 0.08, w * 0.88, h * 0.5, FILL, 14);
    for (let i = 0; i < 12; i += 1) for (const y of [h * 0.02, h * 0.58]) box(c, w * (0.1 + i * 0.069), y, 14, h * 0.06, '#b08d4a', 2);
    const [code, more] = some(d.program, 6);
    const hex = code.map((v, i) => (more && i === 5 ? '…' : v.toString(16).toUpperCase().padStart(4, '0')));
    const rows = hex.length > 3 ? [hex.slice(0, 3), hex.slice(3)] : [hex];
    rows.forEach((r, i) => fit(c, r.join(' '), w / 2, h * (rows.length > 1 ? 0.23 + i * 0.2 : 0.33), w * 0.78, 48, GOLD, true));
    fit(c, `跑出 ${d.outputs.slice(-6).map(signed).join('  ') || '无'}`, w / 2, h * 0.82, w * 0.88, 60);
  },
  machineCode(c, w, h, d) {
    const words: string[] = [];
    for (let i = 0; i < d.bytes.length; i += 2) words.push(d.bytes.slice(i, i + 2).map((b) => b.toString(16).toUpperCase().padStart(2, '0')).join(''));
    const [list, more] = some(words, 9);
    list.forEach((t, i) => say(c, i === 8 && more ? '…' : t, w * (0.2 + (i % 3) * 0.3), h * (0.16 + Math.floor(i / 3) * 0.2), codeFont(50), GOLD));
    const hex = (n: number) => n.toString(16).toUpperCase().padStart(2, '0');
    fit(c, `[${hex(d.cell)}] = ${hex(d.value)}`, w / 2, h * 0.84, w * 0.86, 62, INK, true);
  },
  arrayProgram(c, w, h, d) {
    const [v, more] = some(d.values, 8);
    const gap = (w * 0.9) / v.length;
    v.forEach((x, i) => {
      box(c, w * 0.05 + i * gap + 3, h * 0.1, gap - 6, h * 0.28, FILL);
      fit(c, i === 7 && more ? '…' : signed(x), w * 0.05 + (i + 0.5) * gap, h * 0.24, gap - 14, 56, GOLD);
    });
    // its first instruction, without the label in front of it
    fit(c, d.source.split('\n').map((l) => l.replace(/^\s*\w+:/, '').trim()).find(Boolean) ?? '', w / 2, h * 0.54, w * 0.92, 50, DIM, true);
    fit(c, `结果 ${signed(d.result)}`, w / 2, h * 0.8, w * 0.86, 72);
  },
  tower(c, w, h, d) {
    const n = Math.min(6, d.depth);
    for (let i = 0; i < n; i += 1) {
      const y = h * (0.94 - (i + 1) * (0.88 / n));
      box(c, w * 0.08, y + 3, w * 0.38, (h * 0.88) / n - 6, i === n - 1 ? GOLD : FILL);
    }
    say(c, `${d.depth} 层`, w * 0.72, h * 0.3, uiFont(66), INK);
    fit(c, `参数 ${signed(d.n)}`, w * 0.72, h * 0.54, w * 0.46, 46, DIM);
    fit(c, `带回 ${signed(d.result)}`, w * 0.72, h * 0.76, w * 0.46, 52, GOLD);
  },
  syntaxTree(c, w, h, d) {
    const { ops, kids } = flatten(d.tree);
    drawTree(c, w, h * 0.84, ops.length, (i) => kids[i], (i) => ops[i], new Set([0]));
    fit(c, d.expr, w / 2, h * 0.9, w * 0.9, 46, DIM, true);
  },
  sorter(c, w, h, d) {
    bars(c, w * 0.05, h * 0.06, w * 0.9, h * 0.32, d.before, '#5d6a77');
    line(c, w * 0.05, h * 0.46, w * 0.95, h * 0.46, '#33404c', 3);
    bars(c, w * 0.05, h * 0.52, w * 0.9, h * 0.32, d.after, GOLD);
    fit(c, `${d.after.length} 个数排好了`, w / 2, h * 0.93, w * 0.9, 40, DIM);
  },
  process(c, w, h, d) {
    fit(c, `${d.pid} 号  ${d.name}`, w / 2, h * 0.14, w * 0.9, 56, GOLD);
    const [list, more] = some(d.states, 8);
    const at = (i: number) => [w * (0.14 + (i % 4) * 0.24), h * (i < 4 ? 0.44 : 0.78)] as const;
    list.forEach((s, i) => {
      const [x, y] = at(i);
      box(c, x - w * 0.105, y - 36, w * 0.21, 72, i === list.length - 1 ? '#8a6a24' : FILL, 36);
      fit(c, i === 7 && more ? '…' : s, x, y, w * 0.18, 42);
    });
  },
  timetable(c, w, h, d) {
    const end = Math.max(...d.slots.map((s) => s.to));
    const names = [...new Set(d.slots.map((s) => s.task))].slice(0, 5);
    const row = (h * 0.72) / names.length;
    names.forEach((n, i) => fit(c, n, w * 0.09, h * 0.06 + (i + 0.5) * row, w * 0.15, 48, INK));
    for (const s of d.slots) {
      const i = names.indexOf(s.task);
      if (i >= 0) box(c, w * 0.18 + (s.from / end) * w * 0.78 + 2, h * 0.06 + i * row + 5, ((s.to - s.from) / end) * w * 0.78 - 4, row - 10, [GOLD, BLUE, '#d9774a', '#7cc68d', '#b89be0'][i], 5);
    }
    fit(c, d.policy, w / 2, h * 0.9, w * 0.9, 42, DIM);
  },
  mutex(c, w, h, d) {
    c.strokeStyle = GOLD;
    c.lineWidth = 20;
    c.beginPath();
    c.arc(w * 0.24, h * 0.36, w * 0.095, Math.PI, 0);
    c.stroke();
    box(c, w * 0.1, h * 0.36, w * 0.28, h * 0.34, GOLD, 12);
    box(c, w * 0.225, h * 0.46, w * 0.03, h * 0.14, '#1b1204', 6);
    const [list] = some(d.holders, 4);
    list.forEach((n, i) => fit(c, `${i + 1}  ${n}`, w * 0.48, h * (0.2 + i * 0.2), w * 0.46, 50, INK, false, 'left'));
  },
  counts(c, w, h, d) {
    const [list] = some(d.counts, 4);
    const top = Math.max(1, ...list.map((x) => x.compares));
    const row = (h * 0.8) / list.length;
    list.forEach((x, i) => {
      const y = h * 0.03 + i * row;
      say(c, x.name, w * 0.05, y + row * 0.28, uiFont(40, 500), DIM, 'left');
      say(c, String(x.compares), w * 0.95, y + row * 0.28, uiFont(44), GOLD, 'right');
      box(c, w * 0.05, y + row * 0.58, Math.max(10, (x.compares / top) * w * 0.9), row * 0.26, i % 2 ? GOLD : BLUE, 6);
    });
    say(c, `${d.n} 条记录`, w / 2, h * 0.92, uiFont(40, 500), DIM);
  },
  well(c, w, h, d) {
    const [list] = some([...d.items].reverse(), 5);
    line(c, w * 0.26, h * 0.06, w * 0.26, h * 0.94, '#5d6a77', 8);
    line(c, w * 0.74, h * 0.06, w * 0.74, h * 0.94, '#5d6a77', 8);
    line(c, w * 0.26, h * 0.94, w * 0.74, h * 0.94, '#5d6a77', 8);
    list.forEach((v, i) => {
      const y = h * 0.92 - (list.length - i) * h * 0.165;
      box(c, w * 0.29, y, w * 0.42, h * 0.15, i === 0 ? GOLD : FILL);
      fit(c, signed(v), w / 2, y + h * 0.078, w * 0.36, 50, i === 0 ? '#1b1204' : INK);
    });
  },
  arrayTree(c, w, h, d) {
    const live = (i: number) => i < d.slots.length && d.slots[i] !== null;
    drawTree(c, w, h * 0.78, d.slots.length, (i) => [2 * i + 1, 2 * i + 2].filter(live), (i) => String(d.slots[i]), new Set([0]));
    const n = Math.min(9, d.slots.length);
    const gap = (w * 0.92) / n;
    for (let i = 0; i < n; i += 1) {
      box(c, w * 0.04 + i * gap + 2, h * 0.81, gap - 4, h * 0.16, FILL, 4);
      if (live(i)) fit(c, String(d.slots[i]), w * 0.04 + (i + 0.5) * gap, h * 0.895, gap - 10, 40);
    }
  },
  buckets(c, w, h, d) {
    const [list] = some(d.buckets, 7);
    const row = (h * 0.96) / list.length;
    list.forEach((b, i) => {
      const y = h * 0.02 + i * row;
      say(c, String(i), w * 0.07, y + row / 2, codeFont(40), DIM);
      box(c, w * 0.14, y + 3, w * 0.82, row - 6, FILL, 5);
      b.slice(0, 5).forEach((k, j) => fit(c, String(k), w * (0.23 + j * 0.16), y + row / 2, w * 0.15, 42, GOLD, true));
    });
  },
  searchTree(c, w, h, d) {
    const n = Math.min(d.parents.length, 160);
    const kids: number[][] = Array.from({ length: n }, () => []);
    d.parents.slice(0, n).forEach((p, i) => p >= 0 && p < n && p !== i && kids[p].push(i));
    drawTree(c, w, h * 0.86, n, (i) => kids[i], null, new Set(d.path), 0.08);
    fit(c, `翻看 ${d.parents.length} 个，走 ${d.path.length - 1} 步`, w / 2, h * 0.92, w * 0.9, 42, DIM);
  },
  network(c, w, h, d) {
    const X = (l: number) => w * (0.12 + (0.76 * l) / (d.layers.length - 1));
    const Y = (l: number, i: number) => h * 0.42 + (i - (d.layers[l] - 1) / 2) * Math.min(h * 0.24, (h * 0.7) / d.layers[l]);
    let k = 0;
    const top = Math.max(...d.weights.map(Math.abs)) || 1;
    for (let l = 1; l < d.layers.length; l += 1)
      for (let j = 0; j < d.layers[l]; j += 1) {
        for (let i = 0; i < d.layers[l - 1]; i += 1) {
          const v = d.weights[k++] ?? 0;
          line(c, X(l - 1), Y(l - 1, i), X(l), Y(l, j), v > 0 ? GOLD : BLUE, 2 + (Math.abs(v) / top) * 9);
        }
        k += 1; // the bias has no line of its own
      }
    d.layers.forEach((n, l) => {
      for (let i = 0; i < n; i += 1) {
        c.fillStyle = INK;
        c.beginPath();
        c.arc(X(l), Y(l, i), Math.min(24, (h * 0.3) / n), 0, 7);
        c.fill();
      }
    });
    fit(c, d.right === d.total ? `${d.total} 题全对` : `${d.total} 题对了 ${d.right} 题`, w / 2, h * 0.9, w * 0.9, 48, DIM);
  },
  sentence(c, w, h, d) {
    const rows: { word: string; mine: boolean }[][] = [[]];
    c.font = uiFont(64);
    let x = 0;
    d.words.forEach((word, i) => {
      const step = c.measureText(word).width + 14;
      if (x + step > w * 0.9 && rows[rows.length - 1].length) {
        rows.push([]);
        x = 0;
      }
      rows[rows.length - 1].push({ word, mine: i < d.words.length - d.added });
      x += step;
    });
    const [list] = some(rows, 4);
    list.forEach((r, j) => {
      let at = w * 0.06;
      for (const { word, mine } of r) {
        say(c, word, at, h * (0.5 + (j - (list.length - 1) / 2) * 0.22), uiFont(64), mine ? INK : GOLD, 'left');
        at += c.measureText(word).width + 14;
      }
    });
  },
  tape(c, w, h, d) {
    const n = 7;
    const from = Math.max(0, Math.min(d.head - 3, d.cells.length - n));
    const gap = (w * 0.96) / n;
    for (let i = 0; i < n; i += 1) {
      const at = from + i;
      box(c, w * 0.02 + i * gap + 2, h * 0.36, gap - 4, h * 0.34, at === d.head ? GOLD : '#e2d8c0', 4);
      fit(c, (d.cells[at] ?? '').replace('_', ''), w * 0.02 + (i + 0.5) * gap, h * 0.535, gap - 12, 68, '#1b1204', true);
      if (at === d.head) {
        c.fillStyle = GOLD;
        c.beginPath();
        c.moveTo(w * 0.02 + (i + 0.2) * gap, h * 0.14);
        c.lineTo(w * 0.02 + (i + 0.8) * gap, h * 0.14);
        c.lineTo(w * 0.02 + (i + 0.5) * gap, h * 0.32);
        c.fill();
      }
    }
  },
  publicLock(c, w, h, d) {
    fit(c, `公钥 (${d.n}, ${d.e})`, w / 2, h * 0.22, w * 0.9, 58, INK);
    fit(c, `${d.message}`, w * 0.2, h * 0.6, w * 0.3, 92, INK);
    fit(c, `${d.locked}`, w * 0.8, h * 0.6, w * 0.32, 92, GOLD);
    line(c, w * 0.38, h * 0.6, w * 0.6, h * 0.6, GOLD, 8);
    c.fillStyle = GOLD;
    c.beginPath();
    c.moveTo(w * 0.6, h * 0.54);
    c.lineTo(w * 0.65, h * 0.6);
    c.lineTo(w * 0.6, h * 0.66);
    c.fill();
  },
};
