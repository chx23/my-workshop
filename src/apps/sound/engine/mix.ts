import { addInts, encodeInt, type IntFormat } from '../../../worlds/bits/engine/integers.ts';

/** Two tracks added sample by sample in eight-bit two's complement, as a small mixer does it. */
export const BYTE: IntFormat = { encoding: 'twosComplement', bits: 8 };
export const MIX_RATE = 8000;
export const MIX_SECONDS = 2;
export const MODES = ['wrap', 'clip', 'half'] as const;
export type MixMode = (typeof MODES)[number];
export const MODE_NAME: Readonly<Record<MixMode, string>> = { wrap: '直接加', clip: '限幅', half: '先减半再加' };
export const LEVELS = [0, 1, 2, 3] as const;
/** Loudest sample of a track before its fader. Three times this still fits a byte. */
export const PEAK = 42;

const patterns = new Map<number, Map<number, number>>();
/** Bits of a value, as the workshop's own encoder writes them; each value is encoded once. */
function patternOf(fmt: IntFormat, v: number): number {
  let known = patterns.get(fmt.bits);
  if (!known) patterns.set(fmt.bits, (known = new Map()));
  let p = known.get(v);
  if (p === undefined) {
    const e = encodeInt(fmt, v);
    if (!e.ok) throw new RangeError(`${v} 放不进 ${fmt.bits} 位`);
    known.set(v, (p = e.pattern));
  }
  return p;
}

/** Adds two samples that fit the format. `true` where the correct sum does not. */
export function addSamples(a: number, b: number, mode: MixMode, fmt: IntFormat = BYTE): { readonly value: number; readonly over: boolean } {
  if (mode === 'half') {
    const r = addInts(fmt, patternOf(fmt, a >> 1), patternOf(fmt, b >> 1));
    return { value: r.value, over: r.overflow };
  }
  const r = addInts(fmt, patternOf(fmt, a), patternOf(fmt, b));
  const half = 2 ** (fmt.bits - 1);
  return { value: mode === 'clip' ? Math.max(-half, Math.min(half - 1, r.trueSum)) : r.value, over: r.overflow };
}

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
type Note = readonly [midi: number, from: number, length: number];
/** A slow low line and a quick high one, in the key of the workshop's own tune. */
const LOW: readonly Note[] = [[50, 0, 1], [46, 1, 1]];
const HIGH: readonly Note[] = [[62, 0, 0.5], [69, 0.25, 0.75], [74, 0.75, 0.5], [70, 1.0, 0.5], [65, 1.25, 0.5], [62, 1.5, 0.5]];

function play(notes: readonly Note[], partials: readonly number[], fade: number): Int8Array {
  const raw = new Float64Array(MIX_RATE * MIX_SECONDS);
  for (const [midi, from, length] of notes) {
    const start = Math.round(from * MIX_RATE), count = Math.round(length * MIX_RATE);
    for (let i = 0; i < count && start + i < raw.length; i += 1) {
      const t = i / MIX_RATE;
      const env = Math.min(1, t / 0.012) * Math.exp(-t * fade) * Math.min(1, (count - i) / (MIX_RATE * 0.03));
      partials.forEach((p, k) => (raw[start + i] += p * env * Math.sin(2 * Math.PI * hz(midi) * (k + 1) * t)));
    }
  }
  const top = raw.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  return Int8Array.from(raw, (v) => Math.round((v / top) * PEAK));
}
let tracks: { readonly a: Int8Array; readonly b: Int8Array } | null = null;
export const tracksOf = () => (tracks ??= { a: play(LOW, [1, 0.5, 0.33, 0.2, 0.1], 0.5), b: play(HIGH, [1, 0.32, 0.16], 1.3) });

export interface Mix {
  /** The tracks behind their faders. */
  readonly a: Int8Array;
  readonly b: Int8Array;
  readonly out: Int8Array;
  /** Samples whose correct sum lies outside −128…127. */
  readonly over: number;
  /** A sample where it happens first; −1 when it never does. */
  readonly at: number;
}
const mixes = new Map<string, Mix>();
export function mix(levelA: number, levelB: number, mode: MixMode): Mix {
  const key = `${levelA}/${levelB}/${mode}`;
  let m = mixes.get(key);
  if (m) return m;
  const { a: rawA, b: rawB } = tracksOf();
  const a = rawA.map((v) => v * levelA), b = rawB.map((v) => v * levelB);
  const out = new Int8Array(a.length);
  let over = 0, at = -1;
  for (let i = 0; i < a.length; i += 1) {
    const r = addSamples(a[i], b[i], mode);
    out[i] = r.value;
    if (a[i] + b[i] > 127 || a[i] + b[i] < -128) {
      over += 1;
      if (at < 0) at = i;
    }
  }
  m = { a, b, out, over, at };
  mixes.set(key, m);
  return m;
}

/** Thirty-two samples to look at: the stretch where the two tracks together are loudest. */
export const LOOK = 32;
let look = -1;
export function lookAt(): number {
  if (look >= 0) return look;
  const { a, b } = tracksOf();
  let best = -1;
  for (let from = 0; from + LOOK < a.length; from += 4) {
    let up = -999, down = 999;
    for (let i = from; i < from + LOOK; i += 1) {
      up = Math.max(up, a[i] + b[i]);
      down = Math.min(down, a[i] + b[i]);
    }
    const score = Math.min(up, -down) * 2 + up;
    if (score > best) (best = score), (look = from);
  }
  return look;
}
