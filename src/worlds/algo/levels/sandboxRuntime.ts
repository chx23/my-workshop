import type { GradeResult, TimedAction } from '../../../platform/contracts.ts';
import { binaryTrace, sequentialTrace } from '../engine/search.ts';
import { insertionTrace } from '../engine/sort.ts';
import { clampCursor, type StepEvent } from '../engine/steps.ts';

/**
 * S-ALGO: free sandbox. Pick sequential search, binary search or insertion sort, type your own
 * numbers, and step through the very same event stream the lessons use. There is no fixed
 * answer: the grade only records that a run was replayed to the end.
 */

export type SandboxAlgo = 'sequential' | 'binary' | 'insertion';
export const ALGOS: readonly SandboxAlgo[] = ['sequential', 'binary', 'insertion'];
export const ALGO_NAME: Record<SandboxAlgo, string> = { sequential: '顺序查找', binary: '二分查找', insertion: '插入排序' };
export const MAX_ITEMS = 16;
export const DEFAULT_TEXT = '42 7 19 88 3 56 23 71 15 64';

export function parseData(text: string): number[] {
  return text
    .split(/[\s,，、]+/)
    .filter(Boolean)
    .map(Number)
    .filter((n) => Number.isInteger(n) && n >= 0 && n <= 999)
    .slice(0, MAX_ITEMS);
}

export interface SandboxState {
  readonly algo: SandboxAlgo;
  readonly text: string;
  readonly target: number;
  readonly cursor: number;
  readonly finished: number;
}

export type SandboxAction =
  | { readonly type: 'algo'; readonly algo: SandboxAlgo }
  | { readonly type: 'text'; readonly text: string }
  | { readonly type: 'target'; readonly target: number }
  | { readonly type: 'cursor'; readonly cursor: number };

/** The list the algorithm runs on: searches need sorted data (the course's versions assume it). */
export function inputOf(s: Pick<SandboxState, 'algo' | 'text'>): number[] {
  const data = parseData(s.text);
  return s.algo === 'insertion' ? data : [...data].sort((a, b) => a - b);
}

export function runOf(s: Pick<SandboxState, 'algo' | 'text' | 'target'>): { events: readonly StepEvent[]; summary: string } {
  const list = inputOf(s);
  if (s.algo === 'insertion') {
    const t = insertionTrace(list);
    return { events: t.events, summary: `${list.length} 个数，比较 ${t.result.comparisons} 次，交换 ${t.result.swaps} 次` };
  }
  const t = s.algo === 'binary' ? binaryTrace(list, s.target) : sequentialTrace(list, s.target);
  return { events: t.events, summary: `${list.length} 条记录，${t.result.found ? '找到' : '没找到'} ${s.target}，比较 ${t.result.comparisons} 次` };
}

/** The array as it looks after `cursor` events (insertion sort rearranges it). */
export function arrayAt(s: SandboxState, events: readonly StepEvent[], cursor: number): readonly number[] {
  let a: readonly number[] = inputOf(s);
  for (const e of events.slice(0, cursor)) if (e.kind === 'swap' || e.kind === 'pass') a = e.array;
  return a;
}

export function createSandboxState(draft?: unknown): SandboxState {
  const base: SandboxState = { algo: 'binary', text: DEFAULT_TEXT, target: 56, cursor: 0, finished: 0 };
  if (!draft || typeof draft !== 'object') return base;
  const d = draft as Record<string, unknown>;
  return {
    ...base,
    algo: ALGOS.includes(d.algo as SandboxAlgo) ? (d.algo as SandboxAlgo) : base.algo,
    text: typeof d.text === 'string' ? d.text.slice(0, 120) : base.text,
    target: typeof d.target === 'number' && Number.isInteger(d.target) && d.target >= 0 && d.target <= 999 ? d.target : base.target,
  };
}

export const serializeSandboxDraft = (s: SandboxState): unknown => ({ algo: s.algo, text: s.text, target: s.target });

export function reduceSandbox(state: SandboxState, action: SandboxAction): SandboxState {
  switch (action.type) {
    case 'algo':
      return ALGOS.includes(action.algo) && action.algo !== state.algo ? { ...state, algo: action.algo, cursor: 0 } : state;
    case 'text':
      return typeof action.text === 'string' && action.text !== state.text ? { ...state, text: action.text.slice(0, 120), cursor: 0 } : state;
    case 'target':
      return Number.isInteger(action.target) && action.target >= 0 && action.target <= 999 && action.target !== state.target ? { ...state, target: action.target, cursor: 0 } : state;
    case 'cursor': {
      const n = runOf(state).events.length;
      const cursor = clampCursor(action.cursor, n);
      if (cursor === state.cursor) return state;
      return { ...state, cursor, finished: cursor === n && n > 0 ? state.finished + 1 : state.finished };
    }
    default:
      return state;
  }
}

export function gradeSandbox(state: SandboxState): GradeResult {
  const ran = state.finished > 0;
  return {
    passed: ran,
    summary: ran ? `回放过 ${state.finished} 次完整运行` : '沙盒没有标准答案：选一个算法，把回放播到底就行',
    checks: [{ label: '完整回放一次算法', passed: ran, detail: runOf(state).summary }],
  };
}

export function sandboxDemo(state: SandboxState): TimedAction<SandboxAction>[] {
  const s: TimedAction<SandboxAction>[] = [];
  if (state.algo !== 'binary') s.push({ action: { type: 'algo', algo: 'binary' }, delayMs: 600, caption: '选二分查找。' });
  if (state.text !== DEFAULT_TEXT) s.push({ action: { type: 'text', text: DEFAULT_TEXT }, delayMs: 600, caption: '用一组示例数据。' });
  const run = runOf({ ...state, algo: 'binary', text: DEFAULT_TEXT });
  run.events.forEach((e, k) => s.push({ action: { type: 'cursor', cursor: k + 1 }, delayMs: k === 0 ? 900 : 1100, caption: e.note }));
  s.push({ action: { type: 'algo', algo: 'insertion' }, delayMs: 1400, caption: '换成插入排序，同一组数据。' });
  const sort = runOf({ ...state, algo: 'insertion', text: DEFAULT_TEXT });
  sort.events.slice(0, 12).forEach((e, k) => s.push({ action: { type: 'cursor', cursor: k + 1 }, delayMs: 700, caption: e.note }));
  return s;
}
