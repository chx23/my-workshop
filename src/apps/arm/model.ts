import type { GradeResult } from '../../platform/contracts.ts';
import { isFinished, push, runRound, sharesOf, totalOps, type Controller, type Round } from './engine/controller.ts';
import { BUDGET, EXAM, examRound, MAY_ASK, report } from './engine/exam.ts';
import { isStrokes, MAX_STROKES, photograph, sample, thin, turn, type Stroke } from './engine/ink.ts';
import { judgeEach, judgeTogether } from './engine/judge.ts';
import { READER_IDS, REPORT, type ReaderId } from './engine/readers.ts';
import { BRAIN_IDS, search, shuffle, type Brain } from './engine/solver.ts';

export type Act = 'play' | 'inspect' | 'build';
export type Probe = 'tilt' | 'search' | 'smudge';
export type Stage = 'scan' | 'read' | 'think' | 'move' | 'end';

export interface Run {
  readonly round: Round;
  readonly stage: Stage;
  /** Pushes already made. */
  readonly moved: number;
}

export interface ArmState {
  /** Handwriting on tile d at index d − 1. Empty: a blank tile. */
  readonly ink: readonly (readonly Stroke[])[];
  /** Written by the player, not by the sample hand. */
  readonly mine: readonly boolean[];
  /** The tile standing on each cell, 0 for the hole. */
  readonly board: readonly number[];
  readonly shuffles: number;
  /** The tile on the writing stand. */
  readonly writing: number | null;
  readonly run: Run | null;

  readonly probe: Probe;
  readonly guess: { readonly tilt: number; readonly blind: number; readonly guided: number };
  readonly shown: { readonly tilt: boolean; readonly search: boolean; readonly smudge: boolean };
  /** Tile under the lens, how far it is turned, and what was scribbled over it. */
  readonly look: number;
  readonly angle: number;
  readonly smudge: readonly Stroke[];
  readonly rule: boolean;

  readonly parts: { readonly eye: ReaderId | null; readonly rule: boolean; readonly brain: Brain | null; readonly stop: number };
  readonly exam: { readonly rounds: readonly Round[]; readonly running: boolean } | null;
  /** What the player expects to happen next. Only for the fun of it: not graded, not saved. */
  readonly bet: Bet;
}
export interface Bet {
  /** Pushes until the board is finished. */
  readonly steps: number | null;
  /** The rule will put the misread tile right. */
  readonly saved: boolean | null;
  /** Boards finished out of twelve. */
  readonly done: number | null;
}

export type ArmAction =
  | { type: 'write'; digit: number | null }
  | { type: 'stroke'; digit: number; points: Stroke }
  | { type: 'wipe'; digit: number }
  | { type: 'sample'; digit: number }
  | { type: 'sampleAll' }
  | { type: 'nextBlank' }
  | { type: 'slide'; cell: number }
  | { type: 'shuffle' }
  | { type: 'start' }
  | { type: 'halt' }
  | { type: 'tick' }
  | { type: 'probe'; probe: Probe }
  | { type: 'guess'; what: 'tilt' | 'blind' | 'guided'; value: number }
  | { type: 'reveal' }
  | { type: 'angle'; value: number }
  | { type: 'look'; digit: number }
  | { type: 'scribble'; points: Stroke }
  | { type: 'clean' }
  | { type: 'rule'; on: boolean }
  | { type: 'eye'; eye: ReaderId | null }
  | { type: 'partRule'; on: boolean }
  | { type: 'brain'; brain: Brain | null }
  | { type: 'stop'; value: number }
  | { type: 'exam' }
  | { type: 'bet'; on: Partial<Bet> };

export const SOLVED = [1, 2, 3, 4, 5, 6, 7, 8, 0] as const;
export const ANGLES = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45] as const;
export const STOPS = [0, 0.5, 0.6, 0.7, 0.8, 0.9, 0.95, 0.99] as const;
/** The machine of the first act: the best eye there is, and nothing to catch its mistakes. */
export const FIRST: Controller = { eye: 'conv', rule: false, brain: 'distance', stop: 0 };
export const TILT_AT = 30;
/** The board both searches are timed on in the second act: 20 pushes from finished. */
export const RACE: readonly number[] = EXAM[0].board;

const fresh: ArmState = {
  ink: Array.from({ length: 8 }, () => []),
  mine: Array.from({ length: 8 }, () => false),
  board: SOLVED,
  shuffles: 0,
  writing: 1,
  run: null,
  probe: 'tilt',
  guess: { tilt: 60, blind: 1000, guided: 1000 },
  shown: { tilt: false, search: false, smudge: false },
  look: 4,
  angle: 0,
  smudge: [],
  rule: false,
  parts: { eye: null, rule: false, brain: null, stop: 0 },
  exam: null,
  bet: { steps: null, saved: null, done: null },
};

/* ---------------- pictures ---------------- */

const photos = new WeakMap<readonly Stroke[], Float32Array>();
/** The camera's picture of a tile; the same handwriting is photographed only once. */
export function photo(strokes: readonly Stroke[]): Float32Array {
  let p = photos.get(strokes);
  if (!p) photos.set(strokes, (p = photograph(strokes)));
  return p;
}
export const isWritten = (s: ArmState) => s.ink.every((k) => k.length > 0);
const plain = Array.from({ length: 8 }, (_, i) => sample(i + 1));
/** Tiles used in the second act: the player's own where there is one. */
export const inkFor = (s: ArmState, digit: number): readonly Stroke[] => (s.ink[digit - 1].length ? s.ink[digit - 1] : plain[digit - 1]);

let lensKey: readonly unknown[] = [];
let lensInk: readonly Stroke[] = [];
/** What lies under the lens: the tile, turned, with everything scribbled on it. */
export function lens(s: ArmState): readonly Stroke[] {
  const key = [inkFor(s, s.look), s.angle, s.smudge];
  if (key.some((k, i) => k !== lensKey[i])) {
    lensKey = key;
    lensInk = [...(s.probe === 'smudge' ? inkFor(s, s.look) : turn(inkFor(s, s.look), s.angle)), ...s.smudge];
  }
  return lensInk;
}

/** What each reader makes of the tile under the lens. */
export function lensReadings(s: ArmState) {
  const picture = photo(lens(s));
  return READER_IDS.map((id) => {
    const p = sharesOf(id, picture);
    const digit = p.indexOf(Math.max(...p)) + 1;
    return { id, digit, share: p[digit - 1], right: digit === s.look };
  });
}

/** The small network on all eight tiles, one of them damaged: alone, and with the rule. */
export function smudged(s: ArmState) {
  const pictures = Array.from({ length: 8 }, (_, i) => photo(i + 1 === s.look ? lens(s) : inkFor(s, i + 1)));
  const p = pictures.map((x) => sharesOf('small', x));
  const each = judgeEach(p), together = judgeTogether(p);
  return { each: each.digits, together: together.digits, sure: together.sure, broken: each.digits[s.look - 1] !== s.look, saved: together.digits.every((d, i) => d === i + 1) };
}

let race: { blind: number; guided: number; steps: number } | null = null;
export function raceResult() {
  if (!race) {
    const blind = search(RACE, 'blind', 1), guided = search(RACE, 'distance', 1);
    race = { blind: blind.expanded, guided: guided.expanded, steps: guided.cells.length };
  }
  return race;
}
export const templateAt = (deg: number, id: ReaderId = 'template') => REPORT.tilt[id][REPORT.tilt.degrees.indexOf(deg)];

/* ---------------- reducer ---------------- */

function mixed(n: number): readonly number[] {
  // a round should be long enough to watch and short enough not to wait for
  for (let k = 0; ; k += 1) {
    const b = shuffle(0x51f3 + n * 1009 + k * 17, 40);
    const len = search(b, 'distance', 1).cells.length;
    if (len >= 10 && len <= 16) return b;
  }
}
const setAt = <T,>(list: readonly T[], i: number, v: T): T[] => list.map((x, k) => (k === i ? v : x));
const nextBlank = (s: ArmState) => {
  const i = s.ink.findIndex((k) => k.length === 0);
  return i < 0 ? null : i + 1;
};

function advance(run: Run, board: readonly number[]): { run: Run; board: readonly number[] } {
  const { round } = run;
  switch (run.stage) {
    case 'scan':
      return { run: { ...run, stage: 'read' }, board };
    case 'read':
      return { run: { ...run, stage: round.plan ? 'think' : 'end' }, board };
    case 'think':
      return { run: { ...run, stage: round.plan!.cells.length ? 'move' : 'end' }, board };
    case 'move': {
      const moved = run.moved + 1;
      return { run: { ...run, moved, stage: moved < round.plan!.cells.length ? 'move' : 'end' }, board: push(board, round.plan!.cells[run.moved]) };
    }
    default:
      return { run, board };
  }
}

/** A new question clears the guess at the old one. */
const ASKS_ANEW: Partial<Record<ArmAction['type'], keyof Bet>> = { slide: 'steps', shuffle: 'steps', probe: 'saved', look: 'saved', clean: 'saved', eye: 'done', partRule: 'done', brain: 'done', stop: 'done' };

export function reduce(s: ArmState, a: ArmAction): ArmState {
  const next = play(s, a);
  const asks = ASKS_ANEW[a.type];
  return next === s || !asks || next.bet[asks] === null ? next : { ...next, bet: { ...next.bet, [asks]: null } };
}

function play(s: ArmState, a: ArmAction): ArmState {
  const busy = s.run !== null && s.run.stage !== 'end';
  switch (a.type) {
    case 'write':
      return busy ? s : { ...s, writing: a.digit, run: null };
    case 'stroke': {
      const line = thin(a.points);
      const old = s.mine[a.digit - 1] ? s.ink[a.digit - 1] : [];
      if (busy || !line.length || old.length >= MAX_STROKES) return s;
      return { ...s, run: null, ink: setAt(s.ink, a.digit - 1, [...old, line]), mine: setAt(s.mine, a.digit - 1, true) };
    }
    case 'wipe':
      return busy ? s : { ...s, run: null, ink: setAt(s.ink, a.digit - 1, []), mine: setAt(s.mine, a.digit - 1, false) };
    case 'sample':
      return busy ? s : { ...s, run: null, ink: setAt(s.ink, a.digit - 1, sample(a.digit, 1 + (s.shuffles % 5))), mine: setAt(s.mine, a.digit - 1, false) };
    case 'sampleAll':
      return busy ? s : { ...s, run: null, writing: null, ink: s.ink.map((k, i) => (k.length ? k : sample(i + 1, 1 + (i % 5)))) };
    case 'nextBlank':
      return busy ? s : { ...s, writing: nextBlank(s) };
    case 'slide': {
      const hole = s.board.indexOf(0);
      const near = Math.abs((a.cell % 3) - (hole % 3)) + Math.abs(Math.floor(a.cell / 3) - Math.floor(hole / 3)) === 1;
      return busy || s.writing !== null || !near ? s : { ...s, run: null, board: push(s.board, a.cell) };
    }
    case 'shuffle':
      return busy || !isWritten(s) ? s : { ...s, run: null, writing: null, shuffles: s.shuffles + 1, board: mixed(s.shuffles + 1) };
    case 'start':
      if (busy || !isWritten(s) || isFinished(s.board)) return s;
      return { ...s, writing: null, run: { round: runRound(s.board, s.ink.map(photo), FIRST), stage: 'scan', moved: 0 } };
    case 'halt':
      return busy ? { ...s, run: null } : s;
    case 'tick': {
      if (s.exam?.running) {
        const { eye, brain, rule, stop } = s.parts;
        const rounds = [...s.exam.rounds, examRound(s.exam.rounds.length, { eye: eye!, brain: brain!, rule, stop })];
        return { ...s, exam: { rounds, running: rounds.length < EXAM.length } };
      }
      return s.run ? { ...s, ...advance(s.run, s.board) } : s;
    }

    case 'probe':
      return { ...s, probe: a.probe, look: a.probe === 'smudge' ? 5 : 4, smudge: [], angle: a.probe === 'tilt' && s.shown.tilt ? TILT_AT : 0, rule: false };
    case 'guess':
      if (a.what === 'tilt' ? s.shown.tilt : s.shown.search) return s;
      return { ...s, guess: { ...s.guess, [a.what]: a.value } };
    case 'reveal':
      if (s.probe === 'smudge') return s;
      return { ...s, shown: { ...s.shown, [s.probe]: true }, angle: s.probe === 'tilt' ? TILT_AT : s.angle };
    case 'angle':
      return { ...s, angle: a.value };
    case 'look':
      return { ...s, look: a.digit, smudge: [], rule: false };
    case 'scribble':
      if (s.probe !== 'smudge' || s.smudge.length >= MAX_STROKES) return s;
      return settle({ ...s, smudge: [...s.smudge, thin(a.points)] });
    case 'clean':
      return { ...s, smudge: [], rule: false };
    case 'rule':
      return settle({ ...s, rule: a.on });

    case 'eye':
      return s.exam?.running ? s : { ...s, exam: null, parts: { ...s.parts, eye: a.eye } };
    case 'partRule':
      return s.exam?.running ? s : { ...s, exam: null, parts: { ...s.parts, rule: a.on } };
    case 'brain':
      return s.exam?.running ? s : { ...s, exam: null, parts: { ...s.parts, brain: a.brain } };
    case 'stop':
      return s.exam?.running ? s : { ...s, exam: null, parts: { ...s.parts, stop: a.value } };
    case 'bet': {
      // each guess is open only until its answer starts to show
      const open = { steps: s.run === null && isWritten(s) && !isFinished(s.board), saved: s.probe === 'smudge' && !s.rule, done: s.exam === null };
      const on = Object.fromEntries(Object.entries(a.on).filter(([k]) => open[k as keyof Bet]));
      return Object.keys(on).length ? { ...s, bet: { ...s.bet, ...on } } : s;
    }
    case 'exam':
      return s.parts.eye && s.parts.brain && !s.exam?.running ? { ...s, exam: { rounds: [], running: true } } : s;
  }
}

/** The third experiment is over once a tile the network misreads is read right thanks to the rule. */
function settle(s: ArmState): ArmState {
  if (s.shown.smudge || !s.rule || !s.smudge.length) return s;
  const r = smudged(s);
  return r.broken && r.saved ? { ...s, shown: { ...s.shown, smudge: true } } : s;
}

/* ---------------- verdicts ---------------- */

const wan = (n: number) => (n >= 10_000 ? `${Math.round(n / 1000) / 10} 万` : n.toLocaleString('en-US'));
export { wan as formatOps };
/** With a counter word: 「163.1 万次」, 「7,840 次」. */
export const counted = (n: number, unit: string) => (n >= 10_000 ? `${wan(n)}${unit}` : `${wan(n)} ${unit}`);

export const ENDING_TEXT = {
  done: '拼好了',
  asked: '请人来看',
  repeat: '读重了',
  stuck: '搜遍无解',
  wrong: '拼错了',
} as const;

function playVerdict(s: ArmState): GradeResult | null {
  if (!s.run || s.run.stage !== 'end' || s.run.round.ending !== 'done') return null;
  const { round } = s.run;
  return {
    passed: true,
    summary: '它看清了八个字，想出了路线，也真的拼好了',
    checks: [],
    metrics: [
      { label: '看字', value: counted(round.ops.eye, '次乘加') },
      { label: '翻过局面', value: round.plan!.expanded.toLocaleString('en-US') },
      { label: '推了', value: `${round.plan!.cells.length} 步` },
    ],
  };
}

function inspectVerdict(s: ArmState): GradeResult | null {
  const { tilt, search: raced, smudge } = s.shown;
  if (!tilt || !raced || !smudge) return null;
  const r = raceResult();
  return {
    passed: true,
    summary: '三处都拆开看过了',
    checks: [],
    metrics: [
      { label: `转 ${TILT_AT}° 模板还对`, value: `${Math.round(templateAt(TILT_AT) * 100)}%` },
      { label: '盲搜', value: counted(r.blind, '个局面') },
      { label: '数距离', value: counted(r.guided, '个局面') },
    ],
  };
}

const breathe = () => new Promise<void>((done) => setTimeout(done, 0));

/** The verdict always runs all twelve boards itself; what is on screen is not trusted. */
export async function gradeBuild(s: ArmState): Promise<GradeResult> {
  const { eye, rule, brain, stop } = s.parts;
  if (!eye || !brain) return { passed: false, summary: `还没插${!eye ? '「眼」' : '「脑」'}`, checks: [{ label: '眼和脑都要有', passed: false }] };
  const rounds: Round[] = [];
  for (let i = 0; i < EXAM.length; i += 1) {
    rounds.push(examRound(i, { eye, rule, brain, stop }));
    await breathe();
  }
  const r = report(rounds);
  const count = (e: string) => r.endings.filter((x) => x === e).length;
  const bad = count('repeat') + count('stuck') + count('wrong');
  const asked = count('asked');
  return {
    passed: r.passed,
    summary: r.passed
      ? '十二盘没有一盘做错，也没有大材小用'
      : bad
        ? `有 ${bad} 盘做错。看看是没认清，还是没有发现自己没认清`
        : asked > MAY_ASK
          ? `${asked} 盘都要请人看，太没把握了`
          : `每盘平均 ${counted(r.average, '次')}运算，超过了 ${wan(BUDGET)}`,
    checks: [
      { label: '没有一盘做错', passed: bad === 0, detail: `做错 ${bad} 盘` },
      { label: `最多 ${MAY_ASK} 盘请人看`, passed: asked <= MAY_ASK, detail: `请了 ${asked} 盘` },
      { label: `平均不超过 ${counted(BUDGET, '次')}运算`, passed: r.average <= BUDGET, detail: `实际 ${wan(r.average)}` },
    ],
    metrics: [
      { label: '拼好', value: `${count('done')} 盘` },
      { label: '请人看', value: `${asked} 盘` },
      { label: '平均运算', value: wan(r.average) },
    ],
  };
}

export const verdict = (s: ArmState, act: string) => (act === 'play' ? playVerdict(s) : act === 'inspect' ? inspectVerdict(s) : gradeBuild(s));

/* ---------------- drafts ---------------- */

export const serialize = (s: ArmState) => ({ v: 1, ink: s.ink, mine: s.mine, board: s.board, shuffles: s.shuffles, guess: s.guess, shown: s.shown, parts: s.parts });

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isBoard = (b: unknown): b is number[] => Array.isArray(b) && b.length === 9 && SOLVED.every((v) => b.includes(v));
const inRange = (n: unknown, lo: number, hi: number): n is number => typeof n === 'number' && n >= lo && n <= hi;

/** Reads what it can and starts afresh with the rest. */
export function restore(draft?: unknown): ArmState {
  if (!isObject(draft) || draft.v !== 1) return fresh;
  const ink = Array.isArray(draft.ink) && draft.ink.length === 8 && draft.ink.every(isStrokes) ? draft.ink : fresh.ink;
  const mine = Array.isArray(draft.mine) && draft.mine.length === 8 && draft.mine.every((x) => typeof x === 'boolean') ? draft.mine : fresh.mine;
  const g = isObject(draft.guess) ? draft.guess : {}, k = isObject(draft.shown) ? draft.shown : {}, p = isObject(draft.parts) ? draft.parts : {};
  const s: ArmState = {
    ...fresh,
    ink,
    mine,
    board: isBoard(draft.board) ? draft.board : fresh.board,
    shuffles: inRange(draft.shuffles, 0, 1e6) ? Math.floor(draft.shuffles) : 0,
    guess: { tilt: inRange(g.tilt, 0, 100) ? g.tilt : 60, blind: inRange(g.blind, 1, 2e5) ? g.blind : 1000, guided: inRange(g.guided, 1, 2e5) ? g.guided : 1000 },
    shown: { tilt: k.tilt === true, search: k.search === true, smudge: k.smudge === true },
    parts: {
      eye: READER_IDS.find((x) => x === p.eye) ?? null,
      rule: p.rule === true,
      brain: BRAIN_IDS.find((x) => x === p.brain) ?? null,
      stop: STOPS.find((x) => x === p.stop) ?? 0,
    },
  };
  return { ...s, writing: nextBlank(s) };
}

/** A machine left in the middle of a round finishes it at once when the player walks away. */
export function enter(s: ArmState, act: string): ArmState {
  const base = { ...s, run: null, exam: s.exam?.running ? null : s.exam, smudge: [], angle: 0, rule: false, bet: fresh.bet };
  return act === 'play' ? { ...base, writing: nextBlank(base) } : { ...base, writing: null };
}
export const totalOf = totalOps;
