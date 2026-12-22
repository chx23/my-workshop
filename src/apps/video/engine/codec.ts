import { buildHuffman, frequencies, huffmanCodes, huffmanDecode, type HuffTree } from '../../../worlds/bits/engine/compression.ts';
import { H, PIXELS, W, type Picture } from './movie.ts';

/**
 * One picture packed and unpacked. Three ideas of the lecture in a row: keep only the difference
 * (relative encoding), write a run of zeros as its length (run-length), give common words short
 * codes (Huffman). A simplified model of MPEG: no search for motion, no frequency transform.
 */
export type Kind = 'I' | 'P' | 'B';
export const KINDS = ['I', 'P', 'B'] as const;

/** How far a pixel may be off, in grey levels. 0 keeps every pixel. */
export const SLACKS = [0, 1, 2, 4, 8, 16] as const;
export type Slack = (typeof SLACKS)[number];
/** Differences are rounded to steps of this size, so that nothing is off by more than the slack. */
export const stepOf = (slack: number) => 2 * slack + 1;

/** Side of the squares in which a B picture chooses where to copy from. */
export const TILE = 8;
export const TILES = (W / TILE) * (H / TILE);
export const tileOf = (p: number) => ((p / W / TILE) | 0) * (W / TILE) + (((p % W) / TILE) | 0);
/** What a square of a B picture is compared with: the middle of both, the one before, the one after. */
export type Source = 'm' | 'b' | 'a';
const SOURCES: readonly Source[] = ['m', 'b', 'a'];

/** What a picture without any reference is compared with. */
const GREY = 128;
export const blank = (): Picture => new Uint8Array(PIXELS).fill(GREY);

export interface Packed {
  readonly bytes: Uint8Array;
  /** The rounded differences that were written, one per pixel. */
  readonly levels: Int16Array;
  /** What the receiver will see. */
  readonly picture: Picture;
  readonly sources: string;
}

/* ---------------- bits ---------------- */

class Writer {
  private readonly parts: string[] = [];
  put(value: number, width: number) {
    if (width) this.parts.push(value.toString(2).padStart(width, '0'));
  }
  text(bits: string) {
    this.parts.push(bits);
  }
  bits = () => this.parts.join('');
  bytes(): Uint8Array {
    const all = this.bits(), out = new Uint8Array(Math.ceil(all.length / 8));
    for (let i = 0; i < out.length; i += 1) out[i] = parseInt(all.slice(i * 8, i * 8 + 8).padEnd(8, '0'), 2);
    return out;
  }
}
class Reader {
  private at = 0;
  private readonly bits: string;
  constructor(bytes: Uint8Array) {
    this.bits = Array.from(bytes, (b) => b.toString(2).padStart(8, '0')).join('');
  }
  slice(width: number): string {
    if (this.at + width > this.bits.length) throw new RangeError('数据不完整');
    return this.bits.slice(this.at, (this.at += width));
  }
  take = (width: number) => (width ? parseInt(this.slice(width), 2) : 0);
}

/* ---------------- Huffman, with the tree in front of the codes ---------------- */

function putTree(w: Writer, t: HuffTree) {
  if (t.kind === 'leaf') w.put(t.symbol.charCodeAt(0), 8);
  else {
    w.put(1, 1);
    putTree(w, t.left);
    putTree(w, t.right);
  }
}
/** A leaf is a letter, and letters start with a 0 bit; a fork is a single 1. */
function takeTree(r: Reader): HuffTree {
  if (r.take(1) === 0) return { kind: 'leaf', id: 0, symbol: String.fromCharCode(r.take(7)), weight: 1 };
  const left = takeTree(r);
  return { kind: 'node', id: 0, weight: 1, left, right: takeTree(r) };
}
function putText(w: Writer, text: string) {
  const tree = buildHuffman(frequencies(text)), codes = huffmanCodes(tree);
  const coded = Array.from(text, (ch) => codes[ch]).join('');
  putTree(w, tree);
  w.put(coded.length, 16);
  w.text(coded);
}
function takeText(r: Reader): string {
  const tree = takeTree(r);
  return huffmanDecode(r.slice(r.take(16)), tree);
}

/* ---------------- words: runs of zeros, and values ---------------- */

/*
 * a…m: a run of 2^k … 2^(k+1)−1 zeros. A…H: a value of 1…8 binary digits. z: only zeros from here
 * on. The exact length or value follows in plain bits, after all the words.
 */
const digits = (n: number) => 32 - Math.clz32(n);
const RUN = 97, VALUE = 65, REST = 'z';

function putLevels(w: Writer, levels: Int16Array) {
  const words: string[] = [], plain = new Writer();
  let zeros = 0;
  for (const v of levels) {
    if (v === 0) {
      zeros += 1;
      continue;
    }
    if (zeros) {
      const k = digits(zeros) - 1;
      words.push(String.fromCharCode(RUN + k));
      plain.put(zeros - (1 << k), k);
      zeros = 0;
    }
    const s = digits(Math.abs(v));
    words.push(String.fromCharCode(VALUE + s - 1));
    // a negative value is written as v + 2^s − 1, so its first bit is 0
    plain.put(v > 0 ? v : v + (1 << s) - 1, s);
  }
  if (zeros) words.push(REST);
  putText(w, words.join(''));
  w.text(plain.bits());
}
function takeLevels(r: Reader): Int16Array {
  const out = new Int16Array(PIXELS);
  let p = 0;
  for (const word of takeText(r)) {
    if (word === REST) break;
    const c = word.charCodeAt(0);
    if (c >= RUN) p += (1 << (c - RUN)) + r.take(c - RUN);
    else {
      const s = c - VALUE + 1, v = r.take(s);
      out[p] = v >> (s - 1) ? v : v - (1 << s) + 1;
      p += 1;
    }
  }
  return out;
}

/* ---------------- comparing ---------------- */

const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);
const rounded = (d: number, slack: number) => (d < 0 ? -1 : 1) * Math.floor((Math.abs(d) + slack) / stepOf(slack));
/** The pixel to the left; at the left edge the one above. */
const beside = (out: Picture, p: number) => (p % W ? out[p - 1] : p ? out[p - W] : GREY);
const guess = (source: Source, before: Picture, after: Picture, p: number) => (source === 'm' ? (before[p] + after[p] + 1) >> 1 : source === 'b' ? before[p] : after[p]);

/** Each square takes the source that leaves the least to write. */
function choose(picture: Picture, before: Picture, after: Picture, slack: number): string {
  const cost = SOURCES.map(() => new Float64Array(TILES));
  for (let p = 0; p < PIXELS; p += 1) {
    const t = tileOf(p);
    SOURCES.forEach((s, k) => {
      const level = rounded(picture[p] - guess(s, before, after, p), slack);
      if (level) cost[k][t] += 1.5 + digits(Math.abs(level));
    });
  }
  return Array.from({ length: TILES }, (_, t) => SOURCES[cost[1][t] <= cost[0][t] && cost[1][t] <= cost[2][t] ? 1 : cost[2][t] <= cost[0][t] ? 2 : 0]).join('');
}

/** `number` is the place of the picture in the film: pictures do not travel in the order they are shown. */
export function pack(kind: Kind, number: number, picture: Picture, before: Picture, after: Picture, slack: number): Packed {
  const levels = new Int16Array(PIXELS), out = new Uint8Array(PIXELS), step = stepOf(slack);
  const sources = kind === 'B' ? choose(picture, before, after, slack) : '';
  for (let p = 0; p < PIXELS; p += 1) {
    const from = kind === 'I' ? beside(out, p) : kind === 'P' ? before[p] : guess(sources[tileOf(p)] as Source, before, after, p);
    levels[p] = rounded(picture[p] - from, slack);
    // the sender goes on from what the receiver has, so that rounding never adds up
    out[p] = clamp(from + levels[p] * step);
  }
  const w = new Writer();
  w.put(number, 5);
  w.put(KINDS.indexOf(kind), 2);
  w.put(SLACKS.indexOf(slack as Slack), 3);
  if (sources) putText(w, sources);
  putLevels(w, levels);
  return { bytes: w.bytes(), levels, picture: out, sources };
}

export interface Head {
  readonly number: number;
  readonly kind: Kind;
  readonly slack: Slack;
}
export function headOf(bytes: Uint8Array): Head {
  return { number: bytes[0] >> 3, kind: KINDS[(bytes[0] >> 1) & 3], slack: SLACKS[((bytes[0] & 1) << 2) | (bytes[1] >> 6)] };
}
/** The receiver's half. It knows nothing but the bytes and the pictures it has unpacked before. */
export function unpack(bytes: Uint8Array, before: Picture, after: Picture): Picture {
  const { kind, slack } = headOf(bytes), step = stepOf(slack), out = new Uint8Array(PIXELS), r = new Reader(bytes);
  r.take(10);
  const sources = kind === 'B' ? takeText(r) : '', levels = takeLevels(r);
  for (let p = 0; p < PIXELS; p += 1) {
    const from = kind === 'I' ? beside(out, p) : kind === 'P' ? before[p] : guess(sources[tileOf(p)] as Source, before, after, p);
    out[p] = clamp(from + levels[p] * step);
  }
  return out;
}
