import type { GradeResult } from '../../platform/contracts.ts';
import { useJourney } from '../../platform/journey.ts';
import { carriedAs, carriedInto } from '../../platform/relics.ts';
import { faultOf, gcd, heaviestFirst, inverseOf, LECTURE_BAG, LECTURE_KEY, publicOf, sum, takeOff, turnBack, weigh, type LockKey } from './engine/knapsack.ts';
import { bitsOfByte, GROUP, groupsOf, readMessage, textOfBits } from './engine/message.ts';
import { MARKS, perSecond, rulerAt, sayTime, secondsFor, type Pace } from './engine/search.ts';
import { HEAVIEST, judge, WHEEL, type Check } from './engine/shop.ts';

export const PROBES = ['guess', 'rule', 'factor'] as const;
export type Probe = (typeof PROBES)[number];
export const PROBE_NAME: Readonly<Record<Probe, string>> = { guess: '在门外偷听', rule: '门里为什么不用猜', factor: '亲手弄坏一把锁' };

/** Weights outside and behind the door, and what the dial does between them. */
export const OUTSIDE = publicOf(LECTURE_KEY);
export const INSIDE = LECTURE_KEY.weights;
export const BACK = inverseOf(LECTURE_KEY)!;
export const ROUND = LECTURE_KEY.modulus;

/** What the listener overheard: one number for the four weights of the lecture, one for its ten. */
export const OVERHEARD = { 4: { weights: OUTSIDE, goal: 46 }, 10: { weights: LECTURE_BAG.weights, goal: weigh(LECTURE_BAG.weights, LECTURE_BAG.bits) } } as const;
export type Small = keyof typeof OVERHEARD;
export const ASKED = [20, 40, 100] as const;
export type Asked = (typeof ASKED)[number];

/** The two loads of the second probe: one the rule can read, and one it cannot once the weights are the public ones. */
export const RULE_LOAD = { private: 24, public: 27 } as const;
export type Rack = keyof typeof RULE_LOAD;
/** While a lock is being broken the weights stay those of the lecture, so the modulus must stay above their sum. */
export const FACTOR_MODULUS = { min: sum(INSIDE) + 1, max: 49 } as const;

/** 1: it stayed. 0: too heavy. null: not tried yet. */
export type Tried = readonly (0 | 1 | null)[];
const NONE: Tried = INSIDE.map(() => null);
const OFF = OUTSIDE.map(() => false);

export interface LockState {
  /** The act the player is in; the last look at one addition takes its numbers from there. */
  readonly act: string;
  /** The byte from the first lesson, or the marked sample. */
  readonly byte: { readonly pattern: number; readonly own: boolean };
  readonly text: string | null;
  readonly bits: readonly number[];
  readonly side: 'out' | 'in';
  /** Public weights on the pan. */
  readonly pan: readonly boolean[];
  /** Place of the first weight that does not match its bit, once the slot refused. */
  readonly refused: number | null;
  /** Totals that went through the slot. */
  readonly sent: readonly number[];
  /** How far the private dial was turned for the number at hand. */
  readonly turned: number;
  readonly tried: Tried;
  readonly opened: readonly (readonly number[])[];

  readonly probe: Probe;
  readonly spinning: Small | null;
  readonly ran: { readonly 4: boolean; readonly 10: boolean };
  readonly bag: Small;
  /** A mark on the ruler for each span, null until the player has set it. */
  readonly guess: Readonly<Record<Asked, number | null>>;
  readonly timing: boolean;
  readonly pace: Pace | null;
  readonly rack: Rack;
  readonly ruleTried: Tried;
  readonly bet: 'yes' | 'no' | null;
  readonly bench: { readonly multiplier: number; readonly modulus: number };
  readonly broke: boolean;
  readonly shown: Readonly<Record<Probe, boolean>>;

  readonly choice: LockKey;
  readonly trial: readonly Check[] | null;
  /** Counts the showings of the closing scene; 0: not yet. */
  readonly closing: number;
}

export type LockAction =
  | { type: 'write'; text: string }
  | { type: 'keepsake' }
  | { type: 'flip'; index: number }
  | { type: 'load'; index: number }
  | { type: 'post' }
  | { type: 'rest' }
  | { type: 'go'; side: 'out' | 'in' }
  | { type: 'turn'; by: number }
  | { type: 'try'; index: number }
  | { type: 'tick' }
  | { type: 'probe'; probe: Probe }
  | { type: 'spin'; bag: Small }
  | { type: 'guess'; n: Asked; mark: number }
  | { type: 'reveal' }
  | { type: 'timed'; pace: Pace }
  | { type: 'rule'; index: number }
  | { type: 'bet'; answer: 'yes' | 'no' }
  | { type: 'rack'; rack: Rack }
  | { type: 'bench'; which: 'multiplier' | 'modulus'; value: number }
  | { type: 'weight'; index: number; value: number }
  | { type: 'wheel'; which: 'multiplier' | 'modulus'; value: number }
  | { type: 'trial' }
  | { type: 'close' };

/** The byte is read through the platform's own check; a damaged one is replaced by the marked sample. */
export function firstByte(): LockState['byte'] {
  const carried = carriedInto('D04', useJourney.getState().journey);
  return { pattern: carriedAs(carried, 'byte')?.pattern ?? 0b10111100, own: carried?.own ?? false };
}

const fresh = (byte: LockState['byte']): LockState => ({
  act: 'play',
  byte,
  text: null,
  bits: bitsOfByte(byte.pattern),
  side: 'out',
  pan: OFF,
  refused: null,
  sent: [],
  turned: 0,
  tried: NONE,
  opened: [],
  probe: 'guess',
  spinning: null,
  ran: { 4: false, 10: false },
  bag: 4,
  guess: { 20: null, 40: null, 100: null },
  timing: false,
  pace: null,
  rack: 'private',
  ruleTried: NONE,
  bet: null,
  bench: { multiplier: LECTURE_KEY.multiplier, modulus: LECTURE_KEY.modulus },
  broke: false,
  shown: { guess: false, rule: false, factor: false },
  // wrong in every way a key can be wrong, except that one weight at a time already grows
  choice: { weights: [3, 5, 8, 12], modulus: 24, multiplier: 6 },
  trial: null,
  closing: 0,
});

/* ---------------- what the scene and the strip both read ---------------- */

export const queue = (s: LockState) => groupsOf(s.bits);
/** The four bits at the scales, or null once everything went through the slot. */
export const atScales = (s: LockState): readonly number[] | null => queue(s)[s.sent.length] ?? null;
export const panLoad = (s: LockState) => weigh(OUTSIDE, s.pan.map(Number));
/** What is on the table behind the door. */
export function atDial(s: LockState) {
  const total = s.sent[s.opened.length];
  if (total === undefined) return null;
  const landed = s.turned >= total;
  const load = turnBack(LECTURE_KEY, total)!;
  return { total, landed, load, ...reading(INSIDE, landed ? load : 0, s.tried), done: landed && s.tried.every((t) => t !== null) };
}
/** Where the rule stands: what is left to fill and which weight comes next. */
export function reading(weights: readonly number[], load: number, tried: Tried) {
  const left = load - weights.reduce((t, w, i) => t + (tried[i] ? w : 0), 0);
  const next = heaviestFirst(weights).find((i) => tried[i] === null) ?? null;
  return { left, next };
}
export const rackWeights = (rack: Rack) => (rack === 'private' ? INSIDE : OUTSIDE);
export const atRule = (s: LockState) => ({ load: RULE_LOAD[s.rack], ...reading(rackWeights(s.rack), RULE_LOAD[s.rack], s.ruleTried), done: s.ruleTried.every((t) => t !== null) });
export const benchKey = (s: LockState): LockKey => ({ weights: INSIDE, ...s.bench });
export const sound = (key: LockKey) => gcd(key.multiplier, key.modulus) === 1;

/** The spans the player has not guessed yet. */
export const unguessed = (s: LockState) => ASKED.filter((n) => s.guess[n] === null);
/** Four weights first: a guess about a hundred needs something to grow from. And no answer before the guess. */
export const canReveal = (s: LockState) => !s.pace && !s.timing && !s.spinning && (s.ran[4] || s.ran[10]) && !unguessed(s).length;

/** One weight tried by the rule. An empty rest needs no more tries: everything lighter stays off. */
function tryOne(weights: readonly number[], load: number, tried: Tried, index: number): Tried {
  const { left, next } = reading(weights, load, tried);
  if (index !== next) return tried;
  const fits = weights[index] <= left;
  const after = tried.map((t, i) => (i === index ? (fits ? 1 : 0) : t)) as Tried;
  return left - (fits ? weights[index] : 0) === 0 ? (after.map((t) => t ?? 0) as Tried) : after;
}

/* ---------------- reducer ---------------- */

const restart = (s: LockState, text: string | null, bits: readonly number[]): LockState => ({ ...s, text, bits, side: 'out', pan: OFF, refused: null, sent: [], turned: 0, tried: NONE, opened: [] });
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(v)));

export function reduce(s: LockState, a: LockAction): LockState {
  switch (a.type) {
    case 'write': {
      const m = readMessage(a.text);
      return m ? restart(s, m.text, m.bits) : s;
    }
    case 'keepsake':
      return restart(s, null, bitsOfByte(s.byte.pattern));
    case 'flip': {
      // only what still lies on the table can be rewritten
      const at = s.sent.length * GROUP + a.index;
      return s.side === 'out' && at < s.bits.length ? { ...s, text: null, bits: s.bits.map((b, i) => (i === at ? 1 - b : b)), refused: null } : s;
    }
    case 'load':
      return s.side === 'out' && atScales(s) ? { ...s, pan: s.pan.map((on, i) => (i === a.index ? !on : on)), refused: null } : s;
    case 'post': {
      const group = atScales(s);
      if (s.side !== 'out' || !group) return s;
      const wrong = group.findIndex((b, i) => Boolean(b) !== s.pan[i]);
      return wrong < 0 ? { ...s, sent: [...s.sent, panLoad(s)], pan: OFF, refused: null } : { ...s, refused: wrong };
    }
    case 'rest': {
      if (s.side === 'out') return s.sent.length ? { ...s, sent: queue(s).map((g) => weigh(OUTSIDE, g)), pan: OFF, refused: null } : s;
      return s.opened.length ? { ...s, opened: s.sent.map((t) => takeOff(INSIDE, turnBack(LECTURE_KEY, t)!).bits), turned: 0, tried: NONE } : s;
    }
    case 'go':
      return a.side === 'in' && atScales(s) ? s : { ...s, side: a.side };
    case 'turn': {
      const at = atDial(s);
      if (!at || at.landed) return s;
      const turned = clamp(s.turned + a.by, 0, at.total);
      // an empty load has nothing to try
      return { ...s, turned, tried: turned === at.total && at.load === 0 ? NONE.map(() => 0 as const) : NONE };
    }
    case 'try': {
      const at = atDial(s);
      return at?.landed ? { ...s, tried: tryOne(INSIDE, at.load, s.tried, a.index) } : s;
    }
    case 'tick': {
      if (s.spinning) return { ...s, spinning: null, ran: { ...s.ran, [s.spinning]: true } };
      const at = atDial(s);
      return at?.done ? { ...s, opened: [...s.opened, s.tried as readonly number[]], turned: 0, tried: NONE } : s;
    }

    case 'probe':
      return s.probe === a.probe ? s : { ...s, probe: a.probe, spinning: null };
    case 'spin':
      return s.spinning ? s : { ...s, bag: a.bag, spinning: a.bag };
    case 'guess':
      return s.pace || s.timing ? s : { ...s, guess: { ...s.guess, [a.n]: clamp(a.mark, 0, MARKS.length - 1) } };
    case 'reveal':
      return canReveal(s) ? { ...s, timing: true } : s;
    case 'timed':
      return { ...s, timing: false, pace: a.pace, shown: { ...s.shown, guess: true } };
    case 'rule': {
      const ruleTried = tryOne(rackWeights(s.rack), RULE_LOAD[s.rack], s.ruleTried, a.index);
      const next = { ...s, ruleTried };
      return s.rack === 'public' && s.bet && atRule(next).done ? { ...next, shown: { ...s.shown, rule: true } } : next;
    }
    case 'bet':
      // the question comes after the rule has worked once; the answer hangs the public weights on the rack
      return s.rack === 'private' && atRule(s).done && !s.shown.rule ? { ...s, bet: a.answer, rack: 'public', ruleTried: NONE } : s;
    case 'rack':
      return a.rack === 'public' && !s.bet ? s : { ...s, rack: a.rack, ruleTried: NONE };
    case 'bench':
    case 'wheel':
    case 'weight':
    case 'trial':
    case 'close':
      return cutting(s, a);
  }
}

function cutting(s: LockState, a: LockAction): LockState {
  switch (a.type) {
    case 'bench': {
      const value = a.which === 'modulus' ? clamp(a.value, FACTOR_MODULUS.min, FACTOR_MODULUS.max) : clamp(a.value, WHEEL.min, FACTOR_MODULUS.min - 1);
      const next = { ...s, bench: { ...s.bench, [a.which]: value } };
      const broken = faultOf(benchKey(next)) !== null;
      return { ...next, broke: s.broke || broken, shown: { ...s.shown, factor: s.shown.factor || (s.broke && !broken) } };
    }
    case 'weight':
      return { ...s, choice: { ...s.choice, weights: s.choice.weights.map((w, i) => (i === a.index ? clamp(a.value, 1, HEAVIEST) : w)) }, trial: null, closing: 0 };
    case 'wheel':
      return { ...s, choice: { ...s.choice, [a.which]: clamp(a.value, WHEEL.min, WHEEL.max) }, trial: null, closing: 0 };
    case 'trial':
      return { ...s, trial: judge(s.choice) };
    case 'close':
      return judge(s.choice).every((c) => c.passed) ? { ...s, closing: s.closing + 1 } : s;
    default:
      return s;
  }
}

/* ---------------- verdicts ---------------- */

function playVerdict(s: LockState): GradeResult | null {
  if (s.opened.length < queue(s).length) return null;
  const back = s.opened.flat();
  return {
    passed: back.every((b, i) => b === s.bits[i]),
    summary: '锁上的数，在门里又变回了原来的消息',
    checks: [],
    metrics: [
      { label: '锁成', value: s.sent.join('、') },
      { label: '打开', value: s.text ? textOfBits(back) : s.opened.map((g) => g.join('')).join(' ') },
    ],
  };
}

/** The three spans of time of the first probe: one measured, two worked out from its speed. */
export const spans = (pace: Pace) =>
  ASKED.map((n) => {
    const seconds = n === pace.n ? pace.ms / 1000 : secondsFor(n, perSecond(pace));
    return { n, seconds, measured: n === pace.n, at: rulerAt(seconds), text: sayTime(seconds) };
  });

function inspectVerdict(s: LockState): GradeResult | null {
  if (!PROBES.every((p) => s.shown[p]) || !s.pace) return null;
  const all = spans(s.pace);
  return {
    passed: true,
    summary: '三处都拆开看过了',
    checks: [],
    metrics: [
      { label: `猜 ${all[0].n} 个，实测`, value: all[0].text },
      { label: `猜 ${all[2].n} 个，外推`, value: all[2].text },
    ],
  };
}

export function gradeBuild(s: LockState): GradeResult {
  const checks = judge(s.choice), bad = checks.find((c) => !c.passed);
  return {
    passed: !bad,
    summary: bad ? `${bad.label}：没做到` : '人人能锁，只有店主能打开',
    checks: checks.map(({ label, passed, detail }) => ({ label, passed, detail })),
    metrics: [
      { label: '挂出去', value: publicOf(s.choice).join('、') },
      { label: '乘回去', value: inverseOf(s.choice) === null ? '没有' : `×${inverseOf(s.choice)} 模 ${s.choice.modulus}` },
    ],
  };
}
export const verdict = (s: LockState, act: string) => (act === 'play' ? playVerdict(s) : act === 'inspect' ? inspectVerdict(s) : gradeBuild(s));

/* ---------------- drafts ---------------- */

export const serialize = (s: LockState) => ({
  v: 1,
  // the byte itself stays with the journey: a new one replaces it here as well
  message: s.text ?? s.bits.join(''),
  kept: s.text === null && s.bits.join('') === bitsOfByte(s.byte.pattern).join(''),
  sent: s.sent,
  opened: s.opened.length,
  guess: s.guess,
  // tells a guess of the first mark from a mark nobody has touched
  asked: true,
  pace: s.pace,
  bet: s.bet,
  bench: s.bench,
  broke: s.broke,
  shown: s.shown,
  choice: s.choice,
});

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const int = (x: unknown, lo: number, hi: number, otherwise: number) => (typeof x === 'number' && Number.isInteger(x) && x >= lo && x <= hi ? x : otherwise);

/** Reads what it can and starts afresh with the rest. */
export function restore(draft?: unknown): LockState {
  let s = fresh(firstByte());
  if (!isObject(draft) || draft.v !== 1) return s;
  const part = (k: string) => (isObject(draft[k]) ? (draft[k] as Record<string, unknown>) : {});
  if (draft.kept !== true && typeof draft.message === 'string') s = reduce(s, { type: 'write', text: draft.message });
  // the numbers are worked out again: a draft only says how far the player got
  const count = Array.isArray(draft.sent) ? Math.min(draft.sent.length, queue(s).length) : 0;
  s = { ...s, sent: queue(s).slice(0, count).map((g) => weigh(OUTSIDE, g)) };
  const opened = count === queue(s).length ? int(draft.opened, 0, count, 0) : 0;
  s = { ...s, opened: s.sent.slice(0, opened).map((t) => takeOff(INSIDE, turnBack(LECTURE_KEY, t)!).bits), side: opened ? 'in' : 'out' };
  const g = part('guess'), k = part('shown'), b = part('bench'), c = part('choice'), p = part('pace');
  const real = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && x > 0;
  const pace = p.n === ASKED[0] && p.tries === 2 ** ASKED[0] && real(p.ms) ? { n: ASKED[0], tries: p.tries, ms: p.ms, found: int(p.found, 0, p.tries, 1) } : null;
  const weights = Array.isArray(c.weights) && c.weights.length === INSIDE.length ? c.weights.map((w, i) => int(w, 1, HEAVIEST, s.choice.weights[i])) : s.choice.weights;
  const bet = draft.bet === 'yes' || draft.bet === 'no' ? draft.bet : null;
  // before `asked` every guess began at the first mark, so there it says nothing
  const mark = (n: Asked) => {
    const m = int(g[n], 0, MARKS.length - 1, -1);
    return m < 0 || (m === 0 && draft.asked !== true) ? null : m;
  };
  return {
    ...s,
    guess: { 20: mark(20), 40: mark(40), 100: mark(100) },
    pace,
    bet,
    bench: { multiplier: int(b.multiplier, WHEEL.min, FACTOR_MODULUS.min - 1, s.bench.multiplier), modulus: int(b.modulus, FACTOR_MODULUS.min, FACTOR_MODULUS.max, s.bench.modulus) },
    broke: draft.broke === true,
    shown: { guess: k.guess === true && pace !== null, rule: k.rule === true && bet !== null, factor: k.factor === true },
    choice: { weights, modulus: int(c.modulus, WHEEL.min, WHEEL.max, s.choice.modulus), multiplier: int(c.multiplier, WHEEL.min, WHEEL.max, s.choice.multiplier) },
  };
}

/** Walking to another place puts down what was in the hand. What was finished stays. */
export const enter = (s: LockState, act: string): LockState => ({ ...s, act, pan: OFF, refused: null, turned: 0, tried: NONE, spinning: null, timing: false, rack: 'private', ruleTried: NONE, closing: 0 });
