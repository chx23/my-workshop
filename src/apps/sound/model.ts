import type { GradeResult } from '../../platform/contracts.ts';
import { BELL_HZ, BITS, judge, LIMIT_BYTES, RATES, record, WANT_DB, type Choice, type Master } from './engine/master.ts';
import { LEVELS, LOOK, lookAt, mix, MODES, type MixMode } from './engine/mix.ts';
import { bytesOf, comb, heightOf, noiseAt, snrDb } from './engine/pcm.ts';
import { digitalClip, digitalRecordingClip, masterClip, measuredToneClip, mixClip, noiseClip, originalClip, recordingClip, sourceClip, toneClip, type Clip } from './engine/render.ts';
import { ALIAS_RATES, ASKED_RATE, BAR_HZ, foldedHz, FORK_HZ } from './engine/tone.ts';
import { curveOf, CYCLE_HZ, excerpt, isShape, pull, SLIDE_FULL, SLIDE_HEIGHTS, tone, TONE_IDS, type Shape, type ToneId } from './engine/wave.ts';

export const PROBES = ['alias', 'noise', 'mix'] as const;
export type Probe = (typeof PROBES)[number];
export const PROBE_NAME: Readonly<Record<Probe, string>> = { alias: '量得太稀', noise: '台阶太粗', mix: '加过了头' };
export type Source = ToneId | 'own' | 'mic';
export type Sound = 'original' | 'digital' | 'fork' | 'fold' | 'bar' | 'noise' | 'mix' | 'source' | 'master';

/** Looks per second in the first act: all of them put a whole number of teeth on one cycle. */
export const PLAY_RATES = [2000, 3000, 4000, 6000, 8000, 12_000, 16_000, 24_000, 48_000] as const;
export const PLAY_BITS = [2, 3, 4, 5, 6, 7, 8] as const;
/** The slide looks eight times a cycle, and its heights come in halves. */
export const SLIDE_SETTING = { rate: SLIDE_HEIGHTS.length * CYCLE_HZ, bits: 5 } as const;
export const NOISE_BITS = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;
export const ASKED_BITS = 4;
/** Share of the noise that one more bit leaves, in percent. */
export const LEFT_CHOICES = [90, 75, 50, 25, 10] as const;

export interface SoundState {
  readonly source: Source;
  readonly shape: Shape;
  /** The curve was cut out of the player's recording, however it was bent since: it is never saved. */
  readonly voiced: boolean;
  /** The curve as this string was put on: a drag that began on another string has nothing to bend any more. */
  readonly root: Shape;
  /** Two seconds from the microphone, 48 000 numbers each. Lives here and nowhere else. */
  readonly spoken: Float32Array | null;
  /** `ask`: the player is told what will happen; `on`: the browser asks and listens; else what went wrong. */
  readonly mic: 'off' | 'ask' | 'on' | { readonly failed: string };
  readonly rate: number;
  readonly bits: number;
  readonly taped: boolean;
  /** The comb is on its way across the string, or across the tone of the fork. */
  readonly sweeping: 'string' | 'fork' | null;
  readonly heard: { readonly original: boolean; readonly digital: readonly string[] };
  /** What the loudspeaker plays; `n` grows with every start. */
  readonly listen: { readonly what: Sound; readonly hz: number; readonly n: number } | null;
  readonly plays: number;

  readonly probe: Probe;
  /** `hz` is 0 until a bar was struck. */
  readonly guess: { readonly hz: number; readonly left: number };
  readonly shown: { readonly alias: boolean; readonly noise: boolean; readonly mix: boolean };
  readonly aliasRate: number;
  readonly noiseBits: number;
  readonly levels: { readonly a: number; readonly b: number };
  readonly mode: MixMode;
  /** The player has heard the byte flip over. */
  readonly broke: boolean;

  readonly choice: Choice;
  readonly trial: Master | null;
}

export type SoundAction =
  | { type: 'tone'; id: ToneId }
  | { type: 'bend'; shape: Shape; root: Shape }
  | { type: 'pinch' }
  | { type: 'mic'; to: SoundState['mic'] }
  | { type: 'spoken'; samples: Float32Array }
  | { type: 'rate'; value: number }
  | { type: 'bits'; value: number }
  | { type: 'record' }
  | { type: 'tick' }
  | { type: 'listen'; what: Sound }
  | { type: 'heard' }
  | { type: 'hush' }
  | { type: 'probe'; probe: Probe }
  | { type: 'bar'; hz: number }
  | { type: 'guessLeft'; value: number }
  | { type: 'reveal' }
  | { type: 'aliasRate'; value: number }
  | { type: 'noiseBits'; value: number }
  | { type: 'level'; track: 'a' | 'b'; value: number }
  | { type: 'mode'; mode: MixMode }
  | { type: 'choose'; patch: Partial<Choice> }
  | { type: 'trial' };

const fresh: SoundState = {
  source: 'voice',
  shape: tone('voice'),
  voiced: false,
  root: tone('voice'),
  spoken: null,
  mic: 'off',
  rate: 4000,
  bits: 3,
  taped: false,
  sweeping: null,
  heard: { original: false, digital: [] },
  listen: null,
  plays: 0,
  probe: 'alias',
  guess: { hz: 0, left: 90 },
  shown: { alias: false, noise: false, mix: false },
  aliasRate: ASKED_RATE,
  noiseBits: ASKED_BITS,
  levels: { a: 1, b: 1 },
  mode: 'wrap',
  broke: false,
  // the untouched original: everything at its most expensive
  choice: { rate: 48_000, bits: 16, channels: 2, mode: 'wrap' },
  trial: null,
};

/* ---------------- what is on the tape ---------------- */

export const teethOf = (s: SoundState) => s.rate / CYCLE_HZ;
let taken: { shape: Shape; rate: number; bits: number; codes: Int16Array; db: number } | null = null;
/** The numbers under the comb for one cycle, and how far they are from the string. */
export function take(s: SoundState) {
  if (taken && taken.shape === s.shape && taken.rate === s.rate && taken.bits === s.bits) return taken;
  const curve = curveOf(s.shape), n = teethOf(s), codes = comb(curve, n, s.bits);
  const clean = Float32Array.from(codes, (_, i) => curve[(i * curve.length) / n]);
  return (taken = { shape: s.shape, rate: s.rate, bits: s.bits, codes, db: snrDb(clean, Float32Array.from(codes, (c) => heightOf(c, s.bits))) });
}
/** How the numbers on the tape relate to the ones printed on the slide. */
export function slideNote(s: SoundState): readonly [string, string] | null {
  if (s.source !== 'slide') return null;
  if (!s.taped) return ['课件第 38 页的声波', '一个来回量 8 次，请按录音'];
  if (teethOf(s) !== SLIDE_HEIGHTS.length) return [`一个来回量了 ${teethOf(s)} 次`, '课件是 8 次'];
  const step = SLIDE_FULL / 2 ** (s.bits - 1);
  return step < 1
    ? [`都是课件的 ${1 / step} 倍，一级算 ${step}`, `课件是 ${SLIDE_HEIGHTS.join('、')}`]
    : [`1.5 记成了 ${Math.round(1.5 / step) * step}，这叫量化`, `一级算 ${step}，没有 1.5 这一级`];
}
export const perSecond = (s: SoundState) => bytesOf(s.rate, s.bits, 1, 1);

/**
 * The sample everyone talks about: the display, the mark on the screen and the program of the last
 * step. The first sum in view that does not fit a byte, else the largest one in view.
 */
export function sampleOf({ levels }: SoundState): number {
  const { a, b } = mix(levels.a, levels.b, 'wrap');
  let best = lookAt();
  for (let i = lookAt(); i < lookAt() + LOOK; i += 1) {
    const sum = a[i] + b[i];
    if (sum > 127 || sum < -128) return i;
    if (Math.abs(sum) > Math.abs(a[best] + b[best])) best = i;
  }
  return best;
}

let clipKey: readonly unknown[] = [];
let clipNow: Clip | null = null;
/** The samples behind `listen`. The loudspeaker plays exactly these and the screen draws exactly these. */
export function clipOf(s: SoundState): Clip | null {
  if (!s.listen) return null;
  const { what, hz } = s.listen;
  const mic = s.source === 'mic' ? s.spoken : null;
  const key: readonly unknown[] = { original: [s.shape, mic], digital: [s.shape, mic, s.rate, s.bits], fork: [], bar: [hz], fold: [s.aliasRate], noise: [s.noiseBits], mix: [s.levels.a, s.levels.b, s.mode], source: [], master: [s.trial] }[what];
  if (clipNow && clipKey[0] === what && clipKey.length === key.length + 1 && key.every((k, i) => k === clipKey[i + 1])) return clipNow;
  clipKey = [what, ...key];
  const make = (): Clip | null => {
    switch (what) {
      case 'original': return mic ? recordingClip(mic) : originalClip(s.shape);
      case 'digital': return mic ? digitalRecordingClip(mic, s.rate, s.bits) : digitalClip(s.shape, s.rate, s.bits);
      case 'fork': return toneClip(FORK_HZ);
      case 'bar': return toneClip(hz);
      case 'fold': return measuredToneClip(FORK_HZ, s.aliasRate);
      case 'noise': return noiseClip(s.noiseBits);
      case 'mix': return mixClip(s.levels.a, s.levels.b, s.mode);
      case 'source': return sourceClip();
      case 'master': return s.trial && masterClip(s.trial);
    }
  };
  return (clipNow = make());
}

/** Lets go of the last samples: a recording does not outlive the visit. */
export function forgetClip(): void {
  clipKey = [];
  clipNow = null;
  taken = null;
}

/* ---------------- reducer ---------------- */

const play = (s: SoundState, what: Sound, hz = 0): SoundState => ({ ...s, plays: s.plays + 1, listen: { what, hz, n: s.plays + 1 } });
const restring = (s: SoundState, source: Source, shape: Shape): SoundState => (s.sweeping || s.mic === 'on' ? s : { ...s, source, shape, taped: false, listen: null, mic: 'off', voiced: source === 'mic' || (source === 'own' && s.voiced), root: source === 'own' ? s.root : shape, spoken: null });
/** A string that is pinched at the push of a button, for players without a pointer. */
const PINCHES = [[0.22, 0.86], [0.55, -0.8], [0.78, 0.6], [0.38, -0.5], [0.66, 0.9]] as const;
const settingOf = (s: SoundState) => `${s.rate}/${s.bits}`;

function heard(s: SoundState): SoundState {
  const next = { ...s, listen: null };
  switch (s.listen?.what) {
    case 'original':
      return { ...next, heard: { ...s.heard, original: true } };
    case 'digital':
      return s.heard.digital.includes(settingOf(s)) ? next : { ...next, heard: { ...s.heard, digital: [...s.heard.digital, settingOf(s)].slice(-8) } };
    case 'mix': {
      if (!mix(s.levels.a, s.levels.b, s.mode).over) return next;
      return s.mode === 'wrap' ? { ...next, broke: true } : { ...next, shown: { ...s.shown, mix: s.shown.mix || s.broke } };
    }
    default:
      return next;
  }
}

export function reduce(s: SoundState, a: SoundAction): SoundState {
  switch (a.type) {
    case 'tone': {
      const next = restring(s, a.id, tone(a.id));
      return a.id === 'slide' && next !== s ? { ...next, ...SLIDE_SETTING } : next;
    }
    case 'bend':
      return a.root === s.root ? restring(s, 'own', a.shape) : s;
    case 'pinch': {
      const [at, height] = PINCHES[Math.round(Math.abs(s.shape[20]) * 997) % PINCHES.length];
      return restring(s, 'own', pull(s.shape, at, height));
    }
    case 'mic':
      return s.sweeping ? s : { ...s, mic: a.to, listen: null };
    case 'spoken':
      return s.mic === 'on' ? { ...restring({ ...s, mic: 'off' }, 'mic', excerpt(a.samples, 48_000)), spoken: a.samples } : s;
    case 'rate':
    case 'bits': {
      if (s.sweeping || s[a.type] === a.value) return s;
      const next = { ...s, [a.type]: a.value };
      // what is on the tape is measured again at once, and played again
      return s.taped ? play(next, 'digital') : next;
    }
    case 'record':
      return s.sweeping || s.mic === 'on' ? s : { ...s, taped: false, sweeping: 'string', listen: null, mic: 'off' };
    case 'tick':
      if (s.sweeping === 'string') return { ...s, sweeping: null, taped: true };
      return s.sweeping === 'fork' ? play({ ...s, sweeping: null, shown: { ...s.shown, alias: true } }, 'fold') : s;
    case 'listen':
      return s.sweeping || s.mic === 'on' || (a.what === 'digital' && !s.taped) || (a.what === 'master' && !s.trial) ? s : play(s, a.what);
    case 'heard':
      return heard(s);
    case 'hush':
      return s.listen || s.mic === 'on' ? { ...s, listen: null, mic: s.mic === 'on' ? 'off' : s.mic } : s;

    case 'probe':
      return s.probe === a.probe ? s : { ...s, probe: a.probe, sweeping: null, listen: null };
    case 'bar':
      return s.sweeping ? s : play(s.shown.alias ? s : { ...s, guess: { ...s.guess, hz: a.hz } }, 'bar', a.hz);
    case 'guessLeft':
      return s.shown.noise ? s : { ...s, guess: { ...s.guess, left: a.value } };
    case 'reveal':
      if (s.sweeping) return s;
      if (s.probe === 'alias') return !s.guess.hz ? s : { ...s, aliasRate: ASKED_RATE, sweeping: 'fork', listen: null };
      return s.probe === 'noise' ? play({ ...s, noiseBits: ASKED_BITS + 1, shown: { ...s.shown, noise: true } }, 'noise') : s;
    case 'aliasRate':
      return s.shown.alias && !s.sweeping && a.value !== s.aliasRate ? play({ ...s, aliasRate: a.value }, 'fold') : s;
    case 'noiseBits':
      return s.shown.noise && a.value !== s.noiseBits ? play({ ...s, noiseBits: a.value }, 'noise') : s;
    case 'level':
      return s.levels[a.track] === a.value ? s : play({ ...s, levels: { ...s.levels, [a.track]: a.value } }, 'mix');
    case 'mode':
      return s.mode === a.mode ? s : play({ ...s, mode: a.mode }, 'mix');

    case 'choose':
      return { ...s, choice: { ...s.choice, ...a.patch }, trial: null, listen: null };
    case 'trial':
      return play({ ...s, trial: record(s.choice) }, 'master');
  }
}

/* ---------------- verdicts ---------------- */

export const thousands = (n: number) => Math.round(n).toLocaleString('en-US');

/** Nothing is settled while the loudspeaker is still speaking. */
const busy = (s: SoundState) => s.listen !== null || s.sweeping !== null;

function playVerdict(s: SoundState): GradeResult | null {
  if (busy(s) || !s.taped || !s.heard.original || s.heard.digital.length < 2) return null;
  return {
    passed: true,
    summary: '一段声音变成了一串数，又变回了声音',
    checks: [],
    metrics: [
      { label: '每秒', value: `${thousands(s.rate)} 个数` },
      { label: '每个数', value: `${s.bits} 位` },
      { label: '一秒存', value: `${thousands(perSecond(s))} 字节` },
    ],
  };
}

/** How much of the error one more bit leaves, measured on the test tone. */
export const leftAfter = (bits: number) => noiseAt(bits + 1).noise / noiseAt(bits).noise;

function inspectVerdict(s: SoundState): GradeResult | null {
  if (busy(s) || !s.shown.alias || !s.shown.noise || !s.shown.mix) return null;
  return {
    passed: true,
    summary: '三处都拆开听过了',
    checks: [],
    metrics: [
      { label: `每秒 ${thousands(ASKED_RATE)} 次听 ${thousands(FORK_HZ)} 赫兹`, value: `${thousands(foldedHz(FORK_HZ, ASKED_RATE))} 赫兹` },
      { label: `${ASKED_BITS} 位到 ${ASKED_BITS + 1} 位，噪声剩`, value: `${Math.round(leftAfter(ASKED_BITS) * 100)}%` },
    ],
  };
}

/** What each of the four checks says about a recording. */
export function findings(m: Master) {
  const { choice } = m;
  const checks = judge(m);
  const text = {
    size: { label: `不超过 ${thousands(LIMIT_BYTES)} 字节`, detail: `实际 ${thousands(m.bytes)} 字节` },
    bell: { label: '铃声没有变调', detail: Math.abs(m.bellHz - BELL_HZ) < 20 ? `还是 ${thousands(BELL_HZ)} 赫兹` : `${thousands(BELL_HZ)} 赫兹变成了 ${thousands(m.bellHz)} 赫兹` },
    noise: { label: `信噪比至少 ${WANT_DB} 分贝`, detail: `实测 ${m.db.toFixed(1)} 分贝` },
    over: {
      label: '混音没有溢出',
      detail: choice.channels === 2 ? '两轨分开存，没有相加' : m.over ? `${thousands(m.over)} 个和放不下，${choice.mode === 'wrap' ? '全翻到了另一头' : '被削平了'}` : '每个和都放得下',
    },
  } as const;
  return checks.map((c) => ({ ...c, ...text[c.id] }));
}
function why(m: Master): string {
  const failed = judge(m).find((c) => !c.passed)?.id;
  const { rate, bits, channels, mode } = m.choice;
  if (failed === 'size') return `太大了：要 ${thousands(m.bytes)} 字节，只有 ${thousands(LIMIT_BYTES)}。算一算哪一项最费地方`;
  if (failed === 'bell') return `每秒只量 ${thousands(rate)} 次，最高只能记住 ${thousands(rate / 2)} 赫兹，铃声折回来变成了别的音`;
  if (failed === 'noise') {
    if (m.over && mode === 'wrap') return `有 ${thousands(m.over)} 个和翻到了另一头，爆音把声音盖住了`;
    if (m.over) return '超出的部分被削平，声音走了样，再多几位也补不回来';
    return `${bits} 位的台阶太粗${channels === 1 && mode === 'half' ? '，相加前减半又少了一位' : ''}，噪声盖过了细节`;
  }
  return '两轨相加超出了范围';
}

export async function gradeBuild(s: SoundState): Promise<GradeResult> {
  const m = record(s.choice);
  const checks = findings(m);
  const passed = checks.every((c) => c.passed);
  return {
    passed,
    summary: passed ? '装得下，听得清，也没有爆音' : why(m),
    checks: checks.map(({ label, passed: ok, detail }) => ({ label, passed: ok, detail })),
    metrics: [
      { label: '大小', value: `${thousands(m.bytes)} 字节` },
      { label: '信噪比', value: `${m.db.toFixed(1)} 分贝` },
    ],
  };
}
export const verdict = (s: SoundState, act: string) => (act === 'play' ? playVerdict(s) : act === 'inspect' ? inspectVerdict(s) : gradeBuild(s));

/* ---------------- drafts ---------------- */

/** The player's voice is left out on purpose, and so is every curve made from it: it never reaches the disk. */
export const serialize = (s: SoundState) => ({
  v: 1,
  source: s.voiced ? 'own' : s.source,
  shape: s.voiced ? tone('voice') : s.shape,
  rate: s.rate,
  bits: s.bits,
  heard: s.heard,
  guess: s.guess,
  shown: s.shown,
  levels: s.levels,
  mode: s.mode,
  broke: s.broke,
  choice: s.choice,
});

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const oneOf = <T,>(list: readonly T[], x: unknown, otherwise: T): T => list.find((v) => v === x) ?? otherwise;

/** Reads what it can and starts afresh with the rest. */
export function restore(draft?: unknown): SoundState {
  if (!isObject(draft) || draft.v !== 1) return fresh;
  const part = (k: string) => (isObject(draft[k]) ? (draft[k] as Record<string, unknown>) : {});
  const source = oneOf<Source>([...TONE_IDS, 'own'], draft.source, fresh.source);
  const h = part('heard'), g = part('guess'), k = part('shown'), l = part('levels'), c = part('choice');
  return {
    ...fresh,
    source: source === 'own' && !isShape(draft.shape) ? fresh.source : source,
    shape: source === 'own' ? (isShape(draft.shape) ? draft.shape : fresh.shape) : tone(source as ToneId),
    rate: oneOf(PLAY_RATES, draft.rate, 4000),
    bits: oneOf(PLAY_BITS, draft.bits, 3),
    heard: { original: h.original === true, digital: Array.isArray(h.digital) ? h.digital.filter((x): x is string => typeof x === 'string').slice(-8) : [] },
    guess: { hz: oneOf<number>(BAR_HZ, g.hz, 0), left: oneOf(LEFT_CHOICES, g.left, 90) },
    shown: { alias: k.alias === true, noise: k.noise === true, mix: k.mix === true },
    levels: { a: oneOf(LEVELS, l.a, 1), b: oneOf(LEVELS, l.b, 1) },
    mode: oneOf(MODES, draft.mode, 'wrap'),
    broke: draft.broke === true,
    choice: { rate: oneOf(RATES, c.rate, 48_000), bits: oneOf(BITS, c.bits, 16), channels: c.channels === 1 ? 1 : 2, mode: oneOf(MODES, c.mode, 'wrap') },
  };
}
export { ALIAS_RATES };

/** Walking to another place stops the machines, not the work. */
export const enter = (s: SoundState, _act: string): SoundState => ({ ...s, listen: null, sweeping: null, mic: 'off' });
