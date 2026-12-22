import type { GradeCheck, GradeResult, TimedAction } from '../../../platform/contracts.ts';
import { DECIDERS, SAMPLE_PROGRAMS, afterAnswer, diagonalTable, diagonalize, type Decider, type Diagonal, type DiagonalTable } from '../engine/halting.ts';
import { gradeFromChecks, isIntIn, isRecord, scriptBuilder } from './common.ts';

/**
 * T03 停机问题. Pick a claimed halt-decider D, build the textbook's new_halting on top of it,
 * reason about what D says and what new_halting really does when fed its own encoding, then run
 * it. The engine evaluates D and runs the program; grading compares the player's answers to that.
 */

export const REQUIRED_DEFEATS = 3;

export type Bit = 0 | 1;

export interface Verdict {
  readonly built: boolean;
  /** Player's answer: what D says about new_halting run on itself. */
  readonly says: Bit | null;
  /** Player's answer: does new_halting really stop (1) or loop forever (0)? */
  readonly actual: Bit | null;
  readonly ran: boolean;
}

export const CONCLUSIONS: readonly { readonly id: string; readonly text: string }[] = [
  { id: 'smarter', text: '换一台更聪明的判官，总能躲过这个陷阱' },
  { id: 'impossible', text: '哪台判官都会在“自己的 new_halting”上答错，所以不存在能判断所有程序的 halting' },
  { id: 'illegal', text: 'new_halting 不是一个合法的程序，所以论证不算数' },
];

export interface T03State {
  readonly decider: number;
  readonly verdicts: Readonly<Record<string, Verdict>>;
  readonly conclusion: string | null;
  readonly tick: number;
  /** The sample manual in the judge's slot, if any. */
  readonly tray: number | null;
  /** Sample manuals each judge has been tried on. */
  readonly trials: Readonly<Record<string, readonly number[]>>;
  /** How often the judge was allowed to change its mind after being proved wrong. */
  readonly flips: number;
}

export type T03Action =
  | { readonly type: 'pick'; readonly index: number }
  | { readonly type: 'build' }
  | { readonly type: 'says'; readonly value: Bit }
  | { readonly type: 'actual'; readonly value: Bit }
  | { readonly type: 'run' }
  | { readonly type: 'retry' }
  | { readonly type: 'conclude'; readonly id: string }
  /** Hand one of the sample manuals to the judge. */
  | { readonly type: 'try'; readonly sample: number }
  /** Let the judge take its answer back. */
  | { readonly type: 'flip' };

const EMPTY: Verdict = { built: false, says: null, actual: null, ran: false };

export function verdictOf(s: T03State, id = DECIDERS[s.decider].id): Verdict {
  return s.verdicts[id] ?? EMPTY;
}

const diagCache = new Map<string, Diagonal>();
/** Engine result for one decider (pure, cached). */
export function diagonalFor(d: Decider): Diagonal {
  let v = diagCache.get(d.id);
  if (!v) {
    v = diagonalize(d);
    diagCache.set(d.id, v);
  }
  return v;
}

const tableCache = new Map<string, DiagonalTable>();
export function tableFor(d: Decider): DiagonalTable {
  let t = tableCache.get(d.id);
  if (!t) {
    t = diagonalTable(d);
    tableCache.set(d.id, t);
  }
  return t;
}

/** True when D answers every sample program correctly (the ones before new_halting). */
export function rightOnSamples(d: Decider): boolean {
  const t = tableFor(d);
  for (let i = 0; i < t.programs.length - 1; i += 1) {
    if (t.cells[i][i] === 'unknown' || t.predictions[i] !== (t.cells[i][i] === 'halts' ? 1 : 0)) return false;
  }
  return true;
}

/** The conclusion the engine supports: if every decider in the table is defeated, no decider can exist. */
export function supportedConclusion(): string {
  return DECIDERS.every((d) => diagonalFor(d).contradiction) ? 'impossible' : 'smarter';
}

/** What the judge says now and what the machine does, after every change of mind. */
export function standoff(s: T03State): { readonly says: Bit; readonly stops: boolean } {
  const says = (diagonalFor(DECIDERS[s.decider]).says ^ (s.flips & 1)) as Bit;
  return { says, stops: afterAnswer(says).verdict === 'halts' };
}

function isBit(x: unknown): x is Bit {
  return x === 0 || x === 1;
}

export function createT03State(draft?: unknown): T03State {
  const base: T03State = { decider: 0, verdicts: {}, conclusion: null, tick: 0, tray: null, trials: {}, flips: 0 };
  if (!isRecord(draft) || !isIntIn(draft.decider, 0, DECIDERS.length - 1) || !isRecord(draft.verdicts)) return base;
  const verdicts: Record<string, Verdict> = {};
  for (const d of DECIDERS) {
    const v = draft.verdicts[d.id];
    if (v === undefined) continue;
    if (!isRecord(v) || typeof v.built !== 'boolean' || typeof v.ran !== 'boolean' || !(v.says === null || isBit(v.says)) || !(v.actual === null || isBit(v.actual))) return base;
    verdicts[d.id] = { built: v.built, ran: v.ran && v.built, says: v.says, actual: v.actual };
  }
  const conclusion = typeof draft.conclusion === 'string' && CONCLUSIONS.some((c) => c.id === draft.conclusion) ? draft.conclusion : null;
  return { ...base, decider: draft.decider, verdicts, conclusion };
}

export function serializeT03(s: T03State): unknown {
  return { decider: s.decider, verdicts: s.verdicts, conclusion: s.conclusion };
}

export function reduceT03(s: T03State, a: T03Action): T03State {
  const id = DECIDERS[s.decider].id;
  const v = verdictOf(s);
  const put = (next: Verdict): T03State => ({ ...s, verdicts: { ...s.verdicts, [id]: next }, tick: s.tick + 1 });
  switch (a.type) {
    case 'pick':
      return isIntIn(a.index, 0, DECIDERS.length - 1) && a.index !== s.decider ? { ...s, decider: a.index, tick: s.tick + 1, tray: null, flips: 0 } : s;
    case 'build':
      return v.built ? s : { ...put({ ...v, built: true }), tray: null };
    case 'says':
      return !v.built || v.ran || !isBit(a.value) ? s : put({ ...v, says: a.value });
    case 'actual':
      return !v.built || v.ran || !isBit(a.value) ? s : put({ ...v, actual: a.value });
    case 'run':
      return !v.built || v.ran || v.says === null || v.actual === null ? s : put({ ...v, ran: true });
    case 'retry':
      return v.built ? { ...put({ built: true, says: null, actual: null, ran: false }), flips: 0 } : s;
    case 'try': {
      if (v.built || !isIntIn(a.sample, 0, SAMPLE_PROGRAMS.length - 1)) return s;
      const seen = s.trials[id] ?? [];
      return { ...s, tray: a.sample, tick: s.tick + 1, trials: seen.includes(a.sample) ? s.trials : { ...s.trials, [id]: [...seen, a.sample] } };
    }
    case 'flip':
      return roundCorrect(DECIDERS[s.decider], v) ? { ...s, flips: s.flips + 1, tick: s.tick + 1 } : s;
    case 'conclude':
      return CONCLUSIONS.some((c) => c.id === a.id) ? { ...s, conclusion: a.id } : s;
    default:
      return s;
  }
}

/** Whether a decider's round is answered correctly, judged by the engine's diagonal. */
export function roundCorrect(d: Decider, v: Verdict): boolean {
  const diag = diagonalFor(d);
  const really: Bit | null = diag.actual.verdict === 'halts' ? 1 : diag.actual.verdict === 'loops' ? 0 : null;
  return v.ran && v.says === diag.says && really !== null && v.actual === really;
}

export function gradeT03(s: T03State): GradeResult {
  const attempted = DECIDERS.filter((d) => verdictOf(s, d.id).ran);
  const correct = attempted.filter((d) => roundCorrect(d, verdictOf(s, d.id)));
  const checks: GradeCheck[] = attempted.map((d) => {
    const v = verdictOf(s, d.id);
    const diag = diagonalFor(d);
    const really = diag.actual.verdict === 'halts' ? 1 : 0;
    const ok = roundCorrect(d, v);
    return {
      label: `拆穿${d.name}`,
      passed: ok,
      detail: ok
        ? `${d.name}说 ${diag.says}，new_halting 却${really ? '停了' : '永不停'}`
        : v.says !== diag.says
          ? `${d.name}对 new_halting 的回答是 ${diag.says}（${diag.why}），不是 ${v.says}`
          : `new_halting 读到 X = ${diag.says}，所以它${really ? '会停' : '永远不停'}`,
    };
  });
  checks.push({
    label: `至少拆穿 ${REQUIRED_DEFEATS} 台判官`,
    passed: correct.length >= REQUIRED_DEFEATS,
    detail: `已拆穿 ${correct.length} 个`,
  });
  const strong = correct.some((d) => rightOnSamples(d));
  checks.push({
    label: '拆穿一台样例全对的判官',
    passed: strong,
    detail: strong ? '连样例全对的判官也逃不掉' : '试跑派、分析派在样例程序上都全对，也拆穿其中一台',
  });
  checks.push({
    label: '得出结论',
    passed: s.conclusion === supportedConclusion(),
    detail: s.conclusion === null ? '还没选结论' : s.conclusion === supportedConclusion() ? '停机问题不可计算' : '再想想：每台判官都输在同一种构造上',
  });
  return gradeFromChecks(checks, { metrics: [{ label: '拆穿', value: `${correct.length} / ${DECIDERS.length}` }] });
}

const DEMO_ORDER = ['nowhile', 'simulate', 'static'];

export function autoSolveT03(start: T03State): TimedAction<T03Action>[] {
  const b = scriptBuilder(start, reduceT03);
  for (const id of DEMO_ORDER) {
    const index = DECIDERS.findIndex((d) => d.id === id);
    const d = DECIDERS[index];
    const diag = diagonalFor(d);
    const really: Bit = diag.actual.verdict === 'halts' ? 1 : 0;
    if (roundCorrect(d, verdictOf(b.state, id))) continue;
    b.push({ type: 'pick', index }, 900, `选${d.name}：${d.rule}`);
    if (verdictOf(b.state).ran) b.push({ type: 'retry' }, 700, '上次答错了，清空重来。');
    b.push({ type: 'build' }, 1300, '在它上面造 new_halting：先问判官“我自己会停吗”，答 1 就原地打转。');
    b.push({ type: 'says', value: diag.says }, 1600, `把 new_halting 的代码交给${d.name}：${diag.why}，所以回答 ${diag.says}。`);
    b.push({ type: 'actual', value: really }, 1600, really ? 'X = 0，while 一次都不进，new_halting 立刻停机。' : 'X = 1，while 里什么也不改，X 永远是 1，永远不停。');
    b.push({ type: 'run' }, 1700, `运行它：${d.name}说 ${diag.says}，结果${really ? '它停了' : '它停不下来'}。判官答错了。`);
  }
  if (b.state.conclusion !== supportedConclusion()) b.push({ type: 'conclude', id: supportedConclusion() }, 1500, '不管换哪台判官，同样的构造都能让它答错：停机问题不可计算。');
  return b.actions;
}
