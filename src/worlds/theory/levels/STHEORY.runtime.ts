import type { GradeResult } from '../../../platform/contracts.ts';
import { ADD_ONE_MACHINE, ANY, BLANK, rightStar, type TmRun } from '../engine/turing.ts';
import { isIntIn, isRecord, isStr } from './common.ts';
import { START, clampStep, emptyTable, isTableAction, machineOf, reduceTable, runOn, serializeTable, tableFromDraft, type TmTable, type TmTableAction } from './tmTable.ts';

/** S-THEORY: a free Turing-machine bench. No target, no auto-solve; grading always passes. */

export const SANDBOX_ALPHABET: readonly string[] = ['0', '1', '*', 'X', 'Y', BLANK];
export const TAPE_MAX = 24;
export const PRESETS = ['addOne', 'invert', 'empty'] as const;
export type Preset = (typeof PRESETS)[number];

export interface SandboxState {
  readonly table: TmTable;
  readonly tape: string;
  readonly head: number;
  readonly step: number;
  readonly playing: boolean;
  readonly tick: number;
}

export type SandboxAction =
  | TmTableAction
  | { readonly type: 'tape'; readonly text: string }
  | { readonly type: 'head'; readonly head: number }
  | { readonly type: 'preset'; readonly preset: Preset }
  | { readonly type: 'step' }
  | { readonly type: 'back' }
  | { readonly type: 'reset' }
  | { readonly type: 'toEnd' }
  | { readonly type: 'play' }
  | { readonly type: 'pause' };

/** Keeps only alphabet symbols; a space becomes a blank cell. */
export function cleanTape(text: string): string {
  return [...text.slice(0, TAPE_MAX * 2)]
    .map((c) => (c === ' ' ? BLANK : c.toUpperCase()))
    .filter((c) => SANDBOX_ALPHABET.includes(c))
    .slice(0, TAPE_MAX)
    .join('');
}

function tableOf(rules: readonly { state: string; read: string; write: string; move: 'L' | 'R' | 'N'; next: string }[]): TmTable {
  let t = emptyTable(SANDBOX_ALPHABET);
  for (const r of rules) if (r.state !== START && !t.states.includes(r.state)) t = reduceTable(t, { type: 'addState', name: r.state });
  for (const r of rules) {
    // The editor has no "any symbol" column, so a wildcard rule is spelled out per symbol.
    const reads = r.read === ANY ? SANDBOX_ALPHABET : [r.read];
    for (const read of reads) t = reduceTable(t, { ...r, type: 'setRule', read, write: r.write === ANY ? read : r.write });
  }
  return { ...t, selected: null };
}

const INVERT_RULES = [
  { state: START, read: '*', write: '*', move: 'L', next: 'FLIP' },
  { state: 'FLIP', read: '0', write: '1', move: 'L', next: 'FLIP' },
  { state: 'FLIP', read: '1', write: '0', move: 'L', next: 'FLIP' },
  { state: 'FLIP', read: '*', write: '*', move: 'R', next: 'BACK' },
  { state: 'BACK', read: '0', write: '0', move: 'R', next: 'BACK' },
  { state: 'BACK', read: '1', write: '1', move: 'R', next: 'BACK' },
  { state: 'BACK', read: '*', write: '*', move: 'N', next: 'HALT' },
] as const;

export function presetState(p: Preset): Pick<SandboxState, 'table' | 'tape' | 'head'> {
  if (p === 'addOne') return { table: tableOf(ADD_ONE_MACHINE.rules), tape: '*1011*', head: rightStar('*1011*') };
  if (p === 'invert') return { table: tableOf(INVERT_RULES), tape: '*0110*', head: rightStar('*0110*') };
  return { table: emptyTable(SANDBOX_ALPHABET), tape: '*101*', head: rightStar('*101*') };
}

export function createSandboxState(draft?: unknown): SandboxState {
  const base: SandboxState = { ...presetState('addOne'), step: 0, playing: false, tick: 0 };
  if (!isRecord(draft) || !isStr(draft.tape, TAPE_MAX)) return base;
  const tape = cleanTape(draft.tape);
  if (tape.length === 0) return base;
  const head = isIntIn(draft.head, 0, tape.length - 1) ? draft.head : tape.length - 1;
  return { ...base, table: tableFromDraft(draft.table, SANDBOX_ALPHABET), tape, head };
}

export function serializeSandbox(s: SandboxState): unknown {
  return { table: serializeTable(s.table), tape: s.tape, head: s.head };
}

export function sandboxRun(s: SandboxState): TmRun {
  return runOn(machineOf(s.table), s.tape, s.head);
}

const rewind = (s: SandboxState, patch: Partial<SandboxState>): SandboxState => ({ ...s, ...patch, step: 0, playing: false, tick: s.tick + 1 });

export function reduceSandbox(s: SandboxState, a: SandboxAction): SandboxState {
  if (isTableAction(a)) {
    const table = reduceTable(s.table, a);
    if (table === s.table) return s;
    return table.rules === s.table.rules && table.states === s.table.states ? { ...s, table } : rewind(s, { table });
  }
  const run = sandboxRun(s);
  const last = run.frames.length - 1;
  switch (a.type) {
    case 'tape': {
      const tape = cleanTape(typeof a.text === 'string' ? a.text : '');
      if (tape === s.tape || tape.length === 0) return s;
      return rewind(s, { tape, head: Math.min(s.head, tape.length - 1) });
    }
    case 'head':
      return isIntIn(a.head, 0, s.tape.length - 1) && a.head !== s.head ? rewind(s, { head: a.head }) : s;
    case 'preset':
      return PRESETS.includes(a.preset) ? rewind(s, presetState(a.preset)) : s;
    case 'step':
      if (s.step >= last) return s.playing ? { ...s, playing: false } : s;
      return { ...s, step: s.step + 1, playing: s.playing && s.step + 1 < last, tick: s.tick + 1 };
    case 'back':
      return s.step === 0 ? s : { ...s, step: s.step - 1, playing: false, tick: s.tick + 1 };
    case 'reset':
      return s.step === 0 && !s.playing ? s : { ...s, step: 0, playing: false };
    case 'toEnd':
      return { ...s, step: clampStep(last, run), playing: false, tick: s.tick + 1 };
    case 'play':
      return s.step >= last ? { ...s, step: 0, playing: last > 0 } : { ...s, playing: true };
    case 'pause':
      return s.playing ? { ...s, playing: false } : s;
    default:
      return s;
  }
}

export function gradeSandbox(): GradeResult {
  return { passed: true, summary: '沙盒没有标准答案，随便试', checks: [] };
}
