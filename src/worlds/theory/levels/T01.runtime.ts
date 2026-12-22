import type { GradeCheck, GradeResult, TimedAction } from '../../../platform/contracts.ts';
import { ADD_ONE_MACHINE, ANY, BLANK, readAt, rightStar, tapeToString, type TmMachine, type TmRun } from '../engine/turing.ts';
import { gradeFromChecks, isIntIn, isRecord, isStr, scriptBuilder, setAt } from './common.ts';
import {
  clampStep,
  emptyTable,
  isTableAction,
  machineOf,
  reduceTable,
  ruleAt,
  runOn,
  serializeTable,
  symbolName,
  tableFromDraft,
  type TmTable,
  type TmTableAction,
} from './tmTable.ts';

/**
 * T01 图灵机. Part 1: run Brookshear's add-one machine on two tapes and predict the final tape.
 * Part 2: design a state table that inverts every bit and parks the head back on the right `*`.
 */

export const T01_ALPHABET: readonly string[] = ['0', '1', '*', BLANK];
/** Part 1 tapes: the textbook's 5, then a carry that overflows to the left. */
export const TRACE_TAPES: readonly string[] = ['*101*', '*111*'];
/** Part 2 tapes the player can watch. */
export const DESIGN_PUBLIC: readonly string[] = ['*1011*', '*0*', '*110*'];
/** Extra tapes only the grader runs. */
export const DESIGN_HIDDEN: readonly string[] = ['*1*', '*0000*', '*10101*', '**', '*111000*'];
export const PREDICT_MAX = 16;
/** The prediction is laid out on this many tiles, the first one under tape position GUESS_FROM. */
export const GUESS_CELLS = 7;
export const GUESS_FROM = -2;
const GUESS_CYCLE: readonly string[] = ['0', '1', '*', BLANK];

export type T01Tab = 'trace' | 'design';

export interface Viewer {
  readonly caseIndex: number;
  readonly step: number;
}

export interface T01State {
  readonly tab: T01Tab;
  readonly trace: Viewer;
  readonly predictions: readonly string[];
  readonly table: TmTable;
  readonly design: Viewer;
  readonly playing: boolean;
  readonly tick: number;
  /** The predictions as they lie on the tiles; the graded text is `predictions`. */
  readonly guess: readonly (readonly string[])[];
  /** Which tapes have been run to the end: until then no lamp says whether the prediction was right. */
  readonly seen: readonly boolean[];
  /** The last card that did not fit, until the machine moves on. */
  readonly fumble: { readonly rule: number; readonly n: number } | null;
}

export type T01Action =
  | TmTableAction
  | { readonly type: 'tab'; readonly tab: T01Tab }
  | { readonly type: 'case'; readonly index: number }
  | { readonly type: 'step' }
  | { readonly type: 'back' }
  | { readonly type: 'reset' }
  | { readonly type: 'toEnd' }
  | { readonly type: 'play' }
  | { readonly type: 'pause' }
  | { readonly type: 'predict'; readonly index: number; readonly text: string }
  /** Turn one tile of the prediction to its next symbol, or to a given one. */
  | { readonly type: 'guess'; readonly cell: number; readonly symbol?: string }
  /** Be the machine: choose the card for the next step. Only the right one is carried out. */
  | { readonly type: 'fire'; readonly rule: number };

/** Expected output of the design task: every bit flipped, stars kept. */
export function invertTape(text: string): string {
  return text.replace(/[01]/g, (c) => (c === '0' ? '1' : '0'));
}

/** Only 0, 1 and * may be typed into a prediction. */
export function cleanPrediction(text: string): string {
  return text.replace(/[^01*]/g, '').slice(0, PREDICT_MAX);
}

/** A prediction laid on the tiles, its right end on the last one. Nothing predicted yet: the tape as it is now. */
export function layGuess(prediction: string, caseIndex: number): string[] {
  const text = prediction || TRACE_TAPES[caseIndex];
  return Array.from({ length: GUESS_CELLS }, (_, i) => text[text.length - GUESS_CELLS + i] ?? BLANK);
}

/** What the tiles say. A gap in the middle is not a finished prediction. */
export function readGuess(cells: readonly string[]): string {
  const text = cells.join('').replace(/^_+|_+$/g, '');
  return text.includes(BLANK) ? '' : cleanPrediction(text);
}

export function createT01State(draft?: unknown): T01State {
  const base: T01State = {
    tab: 'trace',
    trace: { caseIndex: 0, step: 0 },
    predictions: TRACE_TAPES.map(() => ''),
    table: emptyTable(T01_ALPHABET),
    design: { caseIndex: 0, step: 0 },
    playing: false,
    tick: 0,
    guess: TRACE_TAPES.map((_, i) => layGuess('', i)),
    seen: TRACE_TAPES.map(() => false),
    fumble: null,
  };
  if (!isRecord(draft)) return base;
  const preds = draft.predictions;
  if (!Array.isArray(preds) || preds.length !== TRACE_TAPES.length || !preds.every((p) => isStr(p, PREDICT_MAX))) return base;
  if (!isRecord(draft.table)) return base;
  const predictions = preds.map((p: string) => cleanPrediction(p));
  return {
    ...base,
    tab: draft.tab === 'design' ? 'design' : 'trace',
    predictions,
    guess: predictions.map(layGuess),
    table: tableFromDraft(draft.table, T01_ALPHABET),
  };
}

export function serializeT01(s: T01State): unknown {
  return { tab: s.tab, predictions: s.predictions, table: serializeTable(s.table) };
}

export function traceRun(caseIndex: number): TmRun {
  const tape = TRACE_TAPES[caseIndex];
  return runOn(ADD_ONE_MACHINE, tape, rightStar(tape));
}

export function designRun(table: TmTable, tape: string): TmRun {
  return runOn(machineOf(table), tape, rightStar(tape));
}

/** The run the active tab is showing. */
export function activeRun(s: T01State): { run: TmRun; machine: TmMachine; viewer: Viewer } {
  if (s.tab === 'trace') return { run: traceRun(s.trace.caseIndex), machine: ADD_ONE_MACHINE, viewer: s.trace };
  return { run: designRun(s.table, DESIGN_PUBLIC[s.design.caseIndex]), machine: machineOf(s.table), viewer: s.design };
}

function withViewer(s: T01State, v: Viewer): T01State {
  if (s.tab === 'design') return { ...s, design: v };
  const ended = v.step === traceRun(v.caseIndex).frames.length - 1;
  return { ...s, trace: v, fumble: null, seen: ended ? setAt(s.seen, v.caseIndex, true) : s.seen };
}

/** The prediction for a tape is right, and the machine has shown it. */
export function confirmed(s: T01State, caseIndex: number): boolean {
  return s.seen[caseIndex] && s.predictions[caseIndex] === tapeToString(traceRun(caseIndex).final.tape);
}

/** Why the card just tried is not the one the machine needs now. */
export function explainFumble(s: T01State): string | null {
  if (!s.fumble || s.tab !== 'trace') return null;
  const f = traceRun(s.trace.caseIndex).frames[s.trace.step];
  const card = ADD_ONE_MACHINE.rules[s.fumble.rule];
  const sees = readAt(f.tape, f.head);
  if (card.state !== f.state) return `这张牌属于 ${card.state}，机器现在是 ${f.state}`;
  return `行对了。但格子里是${symbolName(sees)}，这张牌管的是${card.read === ANY ? '任何符号' : symbolName(card.read)}`;
}

export function reduceT01(s: T01State, a: T01Action): T01State {
  if (isTableAction(a)) {
    const table = reduceTable(s.table, a);
    if (table === s.table) return s;
    const rulesChanged = table.rules !== s.table.rules || table.states !== s.table.states;
    return { ...s, table, design: rulesChanged ? { ...s.design, step: 0 } : s.design, playing: rulesChanged ? false : s.playing };
  }
  const { run, viewer } = activeRun(s);
  const last = run.frames.length - 1;
  switch (a.type) {
    case 'tab':
      return a.tab === s.tab ? s : { ...s, tab: a.tab, playing: false, fumble: null };
    case 'case': {
      const n = s.tab === 'trace' ? TRACE_TAPES.length : DESIGN_PUBLIC.length;
      if (!isIntIn(a.index, 0, n - 1)) return s;
      return { ...withViewer(s, { caseIndex: a.index, step: 0 }), playing: false };
    }
    case 'step':
      if (viewer.step >= last) return s.playing ? { ...s, playing: false } : s;
      return { ...withViewer(s, { ...viewer, step: viewer.step + 1 }), playing: s.playing && viewer.step + 1 < last, tick: s.tick + 1 };
    case 'back':
      return viewer.step === 0 ? s : { ...withViewer(s, { ...viewer, step: viewer.step - 1 }), playing: false, tick: s.tick + 1 };
    case 'reset':
      return { ...withViewer(s, { ...viewer, step: 0 }), playing: false };
    case 'toEnd':
      return { ...withViewer(s, { ...viewer, step: clampStep(last, run) }), playing: false, tick: s.tick + 1 };
    case 'play':
      return viewer.step >= last ? { ...withViewer(s, { ...viewer, step: 0 }), playing: last > 0 } : { ...s, playing: true };
    case 'pause':
      return s.playing ? { ...s, playing: false } : s;
    case 'predict':
      if (!isIntIn(a.index, 0, TRACE_TAPES.length - 1) || typeof a.text !== 'string') return s;
      return { ...s, predictions: setAt(s.predictions, a.index, cleanPrediction(a.text)), guess: setAt(s.guess, a.index, layGuess(cleanPrediction(a.text), a.index)) };
    case 'guess': {
      if (s.tab !== 'trace' || !isIntIn(a.cell, 0, GUESS_CELLS - 1)) return s;
      const i = s.trace.caseIndex;
      const symbol = a.symbol ?? GUESS_CYCLE[(GUESS_CYCLE.indexOf(s.guess[i][a.cell]) + 1) % GUESS_CYCLE.length];
      if (!GUESS_CYCLE.includes(symbol)) return s;
      const cells = setAt(s.guess[i], a.cell, symbol);
      return { ...s, guess: setAt(s.guess, i, cells), predictions: setAt(s.predictions, i, readGuess(cells)) };
    }
    case 'fire': {
      if (s.tab !== 'trace' || viewer.step >= last || !isIntIn(a.rule, 0, ADD_ONE_MACHINE.rules.length - 1)) return s;
      if (run.frames[viewer.step].rule !== a.rule) return { ...s, playing: false, fumble: { rule: a.rule, n: (s.fumble?.n ?? 0) + 1 } };
      return reduceT01({ ...s, playing: false }, { type: 'step' });
    }
    default:
      return s;
  }
}

/** Runs the player's table on one tape and says what went wrong, if anything. */
export function checkDesign(table: TmTable, tape: string): GradeCheck {
  const run = designRun(table, tape);
  const want = invertTape(tape);
  const got = tapeToString(run.final.tape);
  const label = `纸带 ${tape}`;
  if (run.stop === 'stuck') {
    const f = run.final;
    const sym = f.tape.cells[f.head - f.tape.left] ?? BLANK;
    return { label, passed: false, detail: `第 ${run.steps} 步卡住了：${f.state} 读到「${sym === BLANK ? '空白' : sym}」没有规则` };
  }
  if (run.stop === 'limit') return { label, passed: false, detail: `跑了 ${run.steps} 步还没停机，可能在来回打转` };
  if (got !== want) return { label, passed: false, detail: `停机时纸带是 ${got || '（空）'}，应当是 ${want}` };
  const home = rightStar(tape);
  if (run.final.head !== home) return { label, passed: false, detail: `纸带对了，但读写头停在第 ${run.final.head} 格，应当回到右端的 *（第 ${home} 格）` };
  return { label, passed: true, detail: `${run.steps} 步得到 ${got}` };
}

export function gradeT01(s: T01State): GradeResult {
  const checks: GradeCheck[] = TRACE_TAPES.map((tape, i) => {
    const want = tapeToString(traceRun(i).final.tape);
    const got = s.predictions[i];
    return {
      label: `预测加一机：${tape}`,
      passed: got === want,
      detail: got === '' ? '还没有写预测' : got === want ? `${tape} 加一后是 ${want}` : `你预测 ${got}，单步走一遍看看最后纸带是什么`,
    };
  });
  for (const tape of [...DESIGN_PUBLIC, ...DESIGN_HIDDEN]) checks.push(checkDesign(s.table, tape));
  const steps = [...DESIGN_PUBLIC, ...DESIGN_HIDDEN].reduce((sum, t) => sum + designRun(s.table, t).steps, 0);
  const ruleCount = s.table.rules.length;
  return gradeFromChecks(checks, {
    stars: ruleCount <= 7 ? 3 : ruleCount <= 9 ? 2 : 1,
    metrics: [
      { label: '规则', value: String(ruleCount) },
      { label: '状态', value: String(s.table.states.length + 1) },
      { label: '总步数', value: String(steps) },
    ],
  });
}

/** Reference design: START steps left into FLIP, FLIP flips until the left *, BACK walks home. */
const DESIGN_SOLUTION: readonly { state: string; read: string; write: string; move: 'L' | 'R' | 'N'; next: string; caption: string }[] = [
  { state: 'START', read: '*', write: '*', move: 'L', next: 'FLIP', caption: 'START 站在右端的 *：原样写回，左移一格，进入 FLIP。' },
  { state: 'FLIP', read: '0', write: '1', move: 'L', next: 'FLIP', caption: 'FLIP 读到 0：写成 1，继续往左。' },
  { state: 'FLIP', read: '1', write: '0', move: 'L', next: 'FLIP', caption: 'FLIP 读到 1：写成 0，继续往左。' },
  { state: 'FLIP', read: '*', write: '*', move: 'R', next: 'BACK', caption: 'FLIP 碰到左端的 *：数字翻完了，掉头右移，进入 BACK。' },
  { state: 'BACK', read: '0', write: '0', move: 'R', next: 'BACK', caption: 'BACK 和教材里的 RETURN 一样：读到 0 原样写回，右移。' },
  { state: 'BACK', read: '1', write: '1', move: 'R', next: 'BACK', caption: 'BACK 读到 1 也原样写回，右移。' },
  { state: 'BACK', read: '*', write: '*', move: 'N', next: 'HALT', caption: 'BACK 回到右端的 *：不动，进入 HALT。' },
];

export function autoSolveT01(start: T01State): TimedAction<T01Action>[] {
  const b = scriptBuilder(start, reduceT01);
  b.push({ type: 'tab', tab: 'trace' }, 400, '先看教材里的加一机。纸带 *101* 表示二进制 5，读写头站在右端的 *。');
  TRACE_TAPES.forEach((tape, i) => {
    const want = tapeToString(traceRun(i).final.tape);
    b.push({ type: 'case', index: i }, 700, i === 0 ? '选教材例子的纸带 *101*。' : '再换 *111*：这次进位会一路冲到最左边。');
    b.push({ type: 'predict', index: i, text: want }, 1100, i === 0 ? `5 加 1 是 6，二进制 110，所以预测 ${want}。` : `7 加 1 是 8，要多出一位：预测 ${want}。`);
    const frames = traceRun(i).frames;
    if (i === 0) {
      const says = ['START 读到 *：写回 *，左移，进入 ADD。', 'ADD 读到 1：写 0，左移，进入 CARRY（要进位）。', 'CARRY 读到 0：写 1，右移，进入 RETURN。', 'RETURN 读到 0：原样写回，右移。', 'RETURN 读到 *：不动，进入 HALT，纸带上是 6。'];
      for (let k = 0; k < frames.length - 1; k += 1) b.push({ type: 'step' }, 1000, says[k] ?? '执行一步。');
    } else {
      b.push({ type: 'toEnd' }, 1300, 'CARRY 读到左端的 * 时写下 1，OVERFLOW 再在更左边补一个 *，纸带变长了。');
    }
  });
  b.push({ type: 'tab', tab: 'design' }, 900, '轮到你设计：把 * 和 * 之间的每一位取反，最后读写头回到右端的 *。');
  for (const name of ['FLIP', 'BACK']) {
    if (!b.state.table.states.includes(name)) b.push({ type: 'addState', name }, 700, name === 'FLIP' ? '新建状态 FLIP：一路往左翻转。' : '新建状态 BACK：翻完后走回右端。');
  }
  for (const r of DESIGN_SOLUTION) {
    const cur = ruleAt(b.state.table, r.state, r.read);
    if (cur && cur.write === r.write && cur.move === r.move && cur.next === r.next) continue;
    b.push({ type: 'setRule', state: r.state, read: r.read, write: r.write, move: r.move, next: r.next }, 850, r.caption);
  }
  // Remove any extra rules a player left behind that the solution never fires but could confuse.
  for (const r of b.state.table.rules) {
    if (!DESIGN_SOLUTION.some((x) => x.state === r.state && x.read === r.read)) b.push({ type: 'clearRule', state: r.state, read: r.read }, 500, `删掉多余的规则：${r.state} 读到 ${r.read}。`);
  }
  b.push({ type: 'case', index: 0 }, 700, '用 *1011* 试跑一遍。');
  b.push({ type: 'toEnd' }, 1200, '跑完：纸带变成 *0100*，读写头回到右端的 *。可以提交了。');
  return b.actions;
}
