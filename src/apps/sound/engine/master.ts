import { addSamples, type MixMode } from './mix.ts';
import { bytesOf, codeOf, heightOf, snrDb } from './pcm.ts';
import { foldedHz, smooth, spectrum, strongestHz } from './tone.ts';

/**
 * The commission of the third act: two seconds of a voice and a high bell, to be delivered in a
 * small file. Both are plain functions of time, so they can be measured at any rate.
 */
export const SECONDS = 2;
export const BASE_RATE = 48_000;
export const BELL_HZ = 5200;
export const LIMIT_BYTES = 36_000;
export const WANT_DB = 40;
export const RATES = [6000, 8000, 12_000, 16_000, 24_000, 48_000] as const;
export const BITS = [4, 6, 8, 10, 12, 16] as const;

export interface Choice {
  readonly rate: number;
  readonly bits: number;
  /** 2: the voice on the left, the bell on the right, nothing is added. 1: both in one track. */
  readonly channels: 1 | 2;
  readonly mode: MixMode;
}

const near = (hz: number, peak: number, width: number) => 1 / (1 + ((hz - peak) / width) ** 2);
/** Two open vowels sung on a gliding pitch, nothing above 3400 Hz. */
function voice(): Float32Array {
  const n = BASE_RATE * SECONDS;
  const out = new Float32Array(n);
  const words = [[0.06, 0.92, 200, 740, 1180], [1.02, 1.94, 224, 480, 1900]] as const;
  for (const [from, to, base, f1, f2] of words) {
    for (let h = 1; h * base * 1.08 < 3400; h += 1) {
      const a = near(h * base, f1, 120) + 0.55 * near(h * base, f2, 160) + 0.2 * near(h * base, 2700, 260) + 0.12 / h;
      for (let i = Math.round(from * BASE_RATE); i < to * BASE_RATE; i += 1) {
        const t = i / BASE_RATE - from;
        const env = Math.min(1, t / 0.05) * Math.min(1, (to - from - t) / 0.12);
        // the pitch wavers a little; the phase is the integral of it
        out[i] += a * env * Math.sin(2 * Math.PI * h * (base * t - (base * 0.03 * (Math.cos(9 * t) - 1)) / 9));
      }
    }
  }
  return level(out, 0.82);
}
/** Three strokes on a small bell. */
function bell(): Float32Array {
  const out = new Float32Array(BASE_RATE * SECONDS);
  for (const from of [0.3, 0.72, 1.3]) {
    for (let i = Math.round(from * BASE_RATE); i < out.length; i += 1) {
      const t = i / BASE_RATE - from;
      out[i] += Math.min(1, t / 0.004) * Math.exp(-t * 3.4) * Math.min(1, (SECONDS - from - t) / 0.05) * Math.sin(2 * Math.PI * BELL_HZ * t);
    }
  }
  return level(out, 0.6);
}
function level(x: Float32Array, to: number): Float32Array {
  const top = x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  return x.map((v) => (v / top) * to);
}
let base: { readonly voice: Float32Array; readonly bell: Float32Array } | null = null;
export const material = () => (base ??= { voice: voice(), bell: bell() });

const every = (x: Float32Array, rate: number) => {
  const step = BASE_RATE / rate;
  return Float32Array.from({ length: Math.floor(x.length / step) }, (_, i) => x[i * step]);
};

export interface Master {
  readonly choice: Choice;
  readonly bytes: number;
  /** One or two tracks as numbers. */
  readonly tracks: readonly Int16Array[];
  readonly bellHz: number;
  readonly db: number;
  /** Sums that did not fit. Flipped over, or held at the edge, depending on the mode. */
  readonly over: number;
}
const same = (a: Choice, b: Choice) => a.rate === b.rate && a.bits === b.bits && a.channels === b.channels && (a.channels === 2 || a.mode === b.mode);
let last: Master | null = null;

/** Really measures, really adds, and then compares the result with what it should have been. */
export function record(choice: Choice): Master {
  if (last && same(last.choice, choice)) return last;
  const { rate, bits, channels, mode } = choice;
  const v = every(material().voice, rate), b = every(material().bell, rate);
  const cv = Int16Array.from(v, (x) => codeOf(x, bits)), cb = Int16Array.from(b, (x) => codeOf(x, bits));
  let over = 0;
  let tracks: readonly Int16Array[] = [cv, cb];
  let clean: Float32Array, got: Float32Array;
  if (channels === 2) {
    clean = new Float32Array(v.length * 2);
    clean.set(v);
    clean.set(b, v.length);
    got = Float32Array.from(clean, (_, i) => heightOf(i < v.length ? cv[i] : cb[i - v.length], bits));
  } else {
    const out = new Int16Array(v.length);
    const fmt = { encoding: 'twosComplement', bits } as const;
    for (let i = 0; i < out.length; i += 1) {
      const r = addSamples(cv[i], cb[i], mode, fmt);
      out[i] = r.value;
      if (r.over) over += 1;
    }
    tracks = [out];
    const part = mode === 'half' ? 0.5 : 1;
    clean = v.map((x, i) => (x + b[i]) * part);
    got = Float32Array.from(out, (c) => heightOf(c, bits));
  }
  last = { choice, tracks, over, bytes: bytesOf(rate, bits, channels, SECONDS), bellHz: strongestHz(cb.map(Number), rate) || foldedHz(BELL_HZ, rate), db: snrDb(clean, got) };
  return last;
}
export const masterSound = (m: Master): readonly Float32Array[] => m.tracks.map((t) => smooth(Float32Array.from(t, (c) => heightOf(c, m.choice.bits)), m.choice.rate, BASE_RATE));

export interface Check {
  readonly id: 'size' | 'bell' | 'noise' | 'over';
  readonly passed: boolean;
}
export function judge(m: Master): readonly Check[] {
  return [
    { id: 'size', passed: m.bytes <= LIMIT_BYTES },
    { id: 'bell', passed: Math.abs(m.bellHz - BELL_HZ) < 20 },
    { id: 'noise', passed: m.db >= WANT_DB },
    { id: 'over', passed: m.over === 0 },
  ];
}

export const BOARD_LOW = 100;
export const BOARD_HIGH = 24_000;
/** Place of a pitch on a logarithmic board, 0…1. */
export const boardAt = (hz: number) => Math.log(hz / BOARD_LOW) / Math.log(BOARD_HIGH / BOARD_LOW);
export const COLUMNS = 96;
let columns: { readonly voice: Float32Array; readonly bell: Float32Array } | null = null;
/** How strong each stretch of the board is, voice and bell apart, 0…1. */
export function board() {
  if (columns) return columns;
  const size = 16_384;
  const bars = (x: Float32Array) => {
    const out = new Float32Array(COLUMNS);
    for (const from of [6000, 30_000, 52_000, 68_000]) {
      const s = spectrum(x, size, from);
      for (let i = 1; i < s.length; i += 1) {
        const hz = (i * BASE_RATE) / size;
        const c = Math.floor(boardAt(hz) * COLUMNS);
        if (c >= 0 && c < COLUMNS) out[c] = Math.max(out[c], s[i]);
      }
    }
    // decibels down to −60
    return out.map((v) => Math.max(0, 1 + Math.log10(v + 1e-9) / 3));
  };
  columns = { voice: bars(material().voice), bell: bars(material().bell) };
  return columns;
}
