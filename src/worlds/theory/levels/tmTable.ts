import { BLANK, runTm, type Move, type TmMachine, type TmRule, type TmRun, type Tape } from '../engine/turing.ts';
import { isRecord, isStr } from './common.ts';

/**
 * A player-editable state table (rows = states, columns = tape symbols), shared by T01 and the
 * sandbox. START is always the first row; HALT is the only halting state and has no row.
 */

export const START = 'START';
export const HALT = 'HALT';
export const MAX_STATES = 8;
export const MOVES: readonly Move[] = ['L', 'R', 'N'];

export interface TmTable {
  readonly alphabet: readonly string[];
  readonly states: readonly string[];
  readonly rules: readonly TmRule[];
  readonly selected: { readonly state: string; readonly read: string } | null;
}

export type TmTableAction =
  | { readonly type: 'addState'; readonly name: string }
  | { readonly type: 'removeState'; readonly name: string }
  | { readonly type: 'setRule'; readonly state: string; readonly read: string; readonly write: string; readonly move: Move; readonly next: string }
  | { readonly type: 'clearRule'; readonly state: string; readonly read: string }
  | { readonly type: 'select'; readonly state: string; readonly read: string }
  | { readonly type: 'deselect' };

const TABLE_ACTIONS = new Set(['addState', 'removeState', 'setRule', 'clearRule', 'select', 'deselect']);

export function isTableAction(a: { readonly type: string }): a is TmTableAction {
  return TABLE_ACTIONS.has(a.type);
}

export function emptyTable(alphabet: readonly string[]): TmTable {
  return { alphabet, states: [START], rules: [], selected: null };
}

/** Upper-cases and trims a state name; null when it is not a usable new name. */
export function normalizeStateName(raw: string, existing: readonly string[]): string | null {
  const name = raw.trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9_]{0,9}$/.test(name)) return null;
  if (name === HALT || existing.includes(name)) return null;
  return name;
}

export function ruleAt(t: TmTable, state: string, read: string): TmRule | undefined {
  return t.rules.find((r) => r.state === state && r.read === read);
}

export function reduceTable(t: TmTable, a: TmTableAction): TmTable {
  switch (a.type) {
    case 'addState': {
      const name = normalizeStateName(a.name, t.states);
      if (!name || t.states.length >= MAX_STATES) return t;
      return { ...t, states: [...t.states, name] };
    }
    case 'removeState': {
      if (a.name === START || !t.states.includes(a.name)) return t;
      return {
        ...t,
        states: t.states.filter((s) => s !== a.name),
        rules: t.rules.filter((r) => r.state !== a.name && r.next !== a.name),
        selected: t.selected?.state === a.name ? null : t.selected,
      };
    }
    case 'setRule': {
      const okNext = a.next === HALT || t.states.includes(a.next);
      if (!t.states.includes(a.state) || !t.alphabet.includes(a.read) || !t.alphabet.includes(a.write) || !MOVES.includes(a.move) || !okNext) return t;
      const rule: TmRule = { state: a.state, read: a.read, write: a.write, move: a.move, next: a.next };
      const rest = t.rules.filter((r) => !(r.state === a.state && r.read === a.read));
      return { ...t, rules: [...rest, rule], selected: { state: a.state, read: a.read } };
    }
    case 'clearRule':
      return { ...t, rules: t.rules.filter((r) => !(r.state === a.state && r.read === a.read)) };
    case 'select':
      if (!t.states.includes(a.state) || !t.alphabet.includes(a.read)) return t;
      return { ...t, selected: { state: a.state, read: a.read } };
    case 'deselect':
      return t.selected ? { ...t, selected: null } : t;
    default:
      return t;
  }
}

export function machineOf(t: TmTable): TmMachine {
  return { start: START, halt: [HALT], alphabet: t.alphabet, rules: t.rules };
}

export function serializeTable(t: TmTable): unknown {
  return { states: t.states, rules: t.rules };
}

/** Rebuilds a table from a draft, dropping anything that does not fit the alphabet. */
export function tableFromDraft(draft: unknown, alphabet: readonly string[]): TmTable {
  let t = emptyTable(alphabet);
  if (!isRecord(draft) || !Array.isArray(draft.states) || !Array.isArray(draft.rules)) return t;
  for (const s of draft.states) if (isStr(s, 12) && s !== START) t = reduceTable(t, { type: 'addState', name: s });
  for (const r of draft.rules) {
    if (!isRecord(r) || !isStr(r.state, 12) || !isStr(r.read, 1) || !isStr(r.write, 1) || !isStr(r.next, 12) || !isStr(r.move, 1)) continue;
    t = reduceTable(t, { type: 'setRule', state: r.state, read: r.read, write: r.write, move: r.move as Move, next: r.next });
  }
  return { ...t, selected: null };
}

/* ---------------- runs ---------------- */

export const RUN_LIMIT = 200;

let cacheKey = '';
let cacheRun: TmRun | null = null;

/** Runs a machine on a tape written from position 0 with the head at `head`; memoised on the last call. */
export function runOn(machine: TmMachine, input: string, head: number, limit = RUN_LIMIT): TmRun {
  const key = JSON.stringify([machine.rules, machine.start, input, head, limit]);
  if (key === cacheKey && cacheRun) return cacheRun;
  const tape: Tape = { left: 0, cells: [...input].map((c) => (c === ' ' ? BLANK : c)) };
  cacheRun = runTm(machine, tape, head, limit);
  cacheKey = key;
  return cacheRun;
}

export function clampStep(step: number, run: TmRun): number {
  return Math.max(0, Math.min(run.frames.length - 1, step));
}

/** Plain description of a rule, e.g. "ADD 读到 1：写 0，左移，进入 CARRY". */
export function describeRule(r: TmRule): string {
  const sym = (s: string) => (s === BLANK ? '空白' : s === '?' ? '任意符号' : s);
  const mv = r.move === 'L' ? '左移' : r.move === 'R' ? '右移' : '不动';
  return `${r.state} 读到 ${sym(r.read)}：写 ${sym(r.write)}，${mv}，进入 ${r.next}`;
}

/** A symbol as spoken in a sentence. */
export function symbolName(s: string): string {
  return s === BLANK ? '空白' : `「${s}」`;
}

export function symbolText(s: string): string {
  return s === BLANK ? '␣' : s;
}
