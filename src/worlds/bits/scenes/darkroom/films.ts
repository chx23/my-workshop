import { fixedCodeWidth, huffmanCodes, rleCells, rleEncode, runsOf, type HuffTree } from '../../engine/compression.ts';
import type { HuffPuzzle } from '../../levels/D05.runtime.ts';
import type { Film, FilmCell } from './FilmDesk.tsx';

/** What lies on the viewing desk. Every length and number here is counted, not written down. */

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

/** The message to lay out: the real one, or the shortest that has exactly the given shares. */
export function sampleText(p: HuffPuzzle): string {
  if (p.message) return p.message;
  const unit = p.weights.map((w) => w.weight).reduce(gcd);
  return p.weights.map((w) => w.symbol.repeat(w.weight / unit)).join('');
}

const letters = (text: string, code: (ch: string) => string): FilmCell[] =>
  [...text].flatMap((ch) => [...code(ch)].map((bit, i) => ({ text: bit, look: bit === '1' ? ('clear' as const) : ('dark' as const), cut: i === 0, over: i === 0 ? ch : undefined })));

export function forestFilms(p: HuffPuzzle, roots: readonly HuffTree[], best: number): Film[] {
  const text = sampleText(p);
  const width = fixedCodeWidth(p.weights.length);
  const index = new Map(p.weights.map((w, i) => [w.symbol, i.toString(2).padStart(width, '0')]));
  const fixed = letters(text, (ch) => index.get(ch)!);
  const what = p.message ? `${p.message} 这 ${[...text].length} 个字母` : `按比例取 ${[...text].length} 个符号`;
  const codes = roots.length === 1 ? huffmanCodes(roots[0]) : null;
  const packed = codes ? letters(text, (ch) => codes[ch]) : [];
  const share = p.weights.reduce((n, w) => n + w.weight, 0) / [...text].length;
  const optimal = codes !== null && packed.length * share <= best;
  return [
    { caption: `一样长：每个符号都用 ${width} 位。${what}`, cells: fixed, end: `${fixed.length} 位` },
    codes
      ? { caption: '照你的树来写：从顶上走到符号，左边记 0，右边记 1', cells: packed, end: optimal ? `${packed.length} 位，省了 ${fixed.length - packed.length} 位` : `${packed.length} 位，还能更短`, tone: optimal ? 'good' : 'bad' }
      : { caption: '照你的树来写', cells: [], end: '合成一棵树之后，这里才写得出来' },
  ];
}

export function rawFilm(bits: readonly (0 | 1)[], caption: string): Film {
  const cells: FilmCell[] = [];
  for (const run of runsOf(bits)) for (let i = 0; i < run.length; i += 1) cells.push({ text: String(run.value), look: run.value ? 'clear' : 'dark', over: i === 0 ? String(run.length) : undefined });
  return { caption, cells };
}

export function packedFilm(bits: readonly (0 | 1)[], k: number, caption: string): Film {
  const { groups, totalBits } = rleEncode(bits, k);
  const cells = rleCells(bits, k).map((c, i, all): FilmCell => {
    const head = i === 0 || all[i - 1].group !== c.group;
    return { text: String(c.bit), look: c.kind === 'repeat' ? 'extra' : c.kind === 'idle' ? 'waste' : c.bit ? 'clear' : 'dark', cut: head, over: head ? String(groups[c.group].length) : undefined };
  });
  const saved = bits.length - totalBits;
  return { caption, cells, end: saved > 0 ? `${totalBits} 位，省了 ${saved} 位` : saved === 0 ? `${totalBits} 位，没省下来` : `${totalBits} 位，反而多了 ${-saved} 位`, tone: saved > 0 ? 'good' : 'bad' };
}

/** Where the bits of a badly chosen field went. */
export function wasteOf(bits: readonly (0 | 1)[], k: number): { readonly repeat: number; readonly idle: number } {
  const cells = rleCells(bits, k);
  return { repeat: cells.filter((c) => c.kind === 'repeat').length, idle: cells.filter((c) => c.kind === 'idle').length };
}
