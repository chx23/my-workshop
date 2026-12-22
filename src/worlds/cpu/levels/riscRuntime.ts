import type { GradeResult, TimedAction } from '../../../platform/contracts.ts';
import { assemble, type AssembleResult } from '../engine/assembler.ts';
import { cloneMachineState, createMachine, runMachine, stepInstruction, stepPhase, type MachineState } from '../engine/machine.ts';
import { gradeRiscLevel, RISC_LEVEL_BY_ID, type RiscLevelSpec } from './riscLevels.ts';
import { cursorOf, insertCard, placedAt, removeLines, RISC_PLAY, toggleOmitted } from './riscPlay.ts';

/**
 * Shared, React-free runtime for every CS-RISC-16 level (R01–R08, S-RISC).
 * The level reducer owns the source text, the assembled program and a live machine; the
 * 3D datapath and the code panel are pure views over this state.
 */

export interface RiscState {
  readonly levelId: string;
  readonly source: string;
  readonly assembled: AssembleResult;
  /** Index into the level's public test inputs (or -1 for the level default inputs). */
  readonly inputCase: number;
  /** Live machine; null until the player steps or runs. Rebuilt when the source changes. */
  readonly machine: MachineState | null;
  /** 1-based editor lines with a breakpoint. */
  readonly breakpoints: readonly number[];
  /** Continuous play (the panel ticks `step` actions while true). */
  readonly playing: boolean;
  /** Increments on every machine step; scenes key one-shot effects on it. */
  readonly tick: number;
  readonly pixel?: number;
  /** Source line the next card goes under (0 = above everything). */
  readonly cursor?: number;
  /** The option chosen for the lesson's question, for this input. */
  readonly guess?: number;
}

export type RiscAction =
  | { readonly type: 'edit'; readonly source: string }
  | { readonly type: 'selectInputs'; readonly index: number }
  | { readonly type: 'step'; readonly unit: 'phase' | 'instruction' }
  | { readonly type: 'run' }
  | { readonly type: 'pixel'; readonly index: number }
  | { readonly type: 'play'; readonly on: boolean }
  | { readonly type: 'resetMachine' }
  /** Program rack: point at a line, put a card under it (or under `under`), take a card or a line back, lift out one plate. */
  | { readonly type: 'cursor'; readonly line: number }
  | { readonly type: 'putCard'; readonly card: number; readonly under?: number }
  | { readonly type: 'takeCard'; readonly card: number }
  | { readonly type: 'takeLine'; readonly line: number }
  | { readonly type: 'omit' }
  | { readonly type: 'guess'; readonly option: number }
  | { readonly type: 'toggleBreakpoint'; readonly line: number };

export interface RiscDraftV3 {
  readonly source: string;
  readonly inputCase?: number;
  readonly breakpoints?: readonly number[];
}

export const RUN_LIMIT = 50000;

export function publicCases(spec: RiscLevelSpec) {
  return spec.testCases.filter((tc) => !tc.hidden);
}

export function inputsFor(spec: RiscLevelSpec, index: number): { inputs: readonly number[]; memory?: Readonly<Record<number, number>> } {
  const tc = publicCases(spec)[index];
  if (!tc) return { inputs: spec.defaultInputs, memory: spec.defaultMemory };
  return { inputs: tc.inputs ?? spec.defaultInputs, memory: tc.initialMemory ?? spec.defaultMemory };
}

export function bootMachine(state: RiscState): MachineState | null {
  if (!state.assembled.ok) return null;
  const spec = RISC_LEVEL_BY_ID[state.levelId];
  const { inputs, memory } = inputsFor(spec, state.inputCase);
  return createMachine(state.assembled, { inputs, initialMemory: memory });
}

/** Runs the player's own program from the start on the input now chosen. */
export function runOwn(s: RiscState) {
  const { inputs, memory } = inputsFor(RISC_LEVEL_BY_ID[s.levelId], s.inputCase);
  return runMachine(createMachine(s.assembled, { inputs, initialMemory: memory }), RUN_LIMIT);
}

function breakpointAddrs(state: RiscState): Set<number> {
  const out = new Set<number>();
  for (const line of state.breakpoints) {
    const addr = state.assembled.lineToAddr[line];
    if (addr !== undefined) out.add(addr);
  }
  return out;
}

export function createRiscState(levelId: string, draft?: unknown): RiscState {
  const spec = RISC_LEVEL_BY_ID[levelId];
  if (!spec) throw new Error(`Unknown CS-RISC-16 level ${levelId}`);
  const d = parseRiscDraftV3(draft);
  const source = d?.source ?? spec.starterSource;
  const cases = publicCases(spec).length;
  return {
    levelId,
    source,
    assembled: assemble(source),
    inputCase: d && d.inputCase !== undefined && d.inputCase < cases ? d.inputCase : cases > 0 ? 0 : -1,
    machine: null,
    breakpoints: d?.breakpoints ?? [],
    playing: false,
    tick: 0,
  };
}

export function parseRiscDraftV3(raw: unknown): RiscDraftV3 | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.source !== 'string' || r.source.length > 20000) return null;
  const inputCase = typeof r.inputCase === 'number' && Number.isInteger(r.inputCase) && r.inputCase >= -1 ? r.inputCase : undefined;
  const breakpoints = Array.isArray(r.breakpoints)
    ? r.breakpoints.filter((n): n is number => typeof n === 'number' && Number.isInteger(n) && n > 0).slice(0, 64)
    : undefined;
  return { source: r.source, inputCase, breakpoints };
}

export function serializeRiscDraft(state: RiscState): RiscDraftV3 {
  return { source: state.source, inputCase: state.inputCase, breakpoints: state.breakpoints };
}

export function reduceRisc(state: RiscState, action: RiscAction): RiscState {
  if (action.type === 'cursor' && action.line === state.cursor) return state;
  if (action.type === 'pixel') return { ...state, playing: false, pixel: action.index };
  if (state.pixel !== undefined && action.type !== 'toggleBreakpoint') state = { ...state, pixel: undefined };
  switch (action.type) {
    case 'edit': {
      if (action.source === state.source) return state;
      return { ...state, source: action.source, assembled: assemble(action.source), machine: null, playing: false };
    }
    case 'cursor':
      return action.line >= 0 && action.line <= state.source.split('\n').length ? { ...state, cursor: action.line } : state;
    case 'putCard': {
      const card = RISC_PLAY[state.levelId]?.cards[action.card];
      if (!card || placedAt(state.levelId, state.source, card)) return state;
      const next = insertCard(state.source, action.under ?? cursorOf(state), card);
      return { ...reduceRisc(state, { type: 'edit', source: next.source }), cursor: next.cursor };
    }
    case 'takeCard': {
      const card = RISC_PLAY[state.levelId]?.cards[action.card];
      const at = card && placedAt(state.levelId, state.source, card);
      if (!at) return state;
      return { ...reduceRisc(state, { type: 'edit', source: removeLines(state.source, at.from, at.to) }), cursor: at.from - 1 };
    }
    case 'takeLine':
      if (action.line < 1 || action.line > state.source.split('\n').length) return state;
      return { ...reduceRisc(state, { type: 'edit', source: removeLines(state.source, action.line, action.line) }), cursor: action.line - 1 };
    case 'omit': {
      const omit = RISC_PLAY[state.levelId]?.omit;
      return omit ? reduceRisc(state, { type: 'edit', source: toggleOmitted(state.source, omit.code) }) : state;
    }
    case 'guess':
      return { ...state, guess: action.option };
    case 'selectInputs':
      return { ...state, inputCase: action.index, machine: null, playing: false, guess: undefined };
    case 'resetMachine':
      return { ...state, machine: null, playing: false };
    case 'toggleBreakpoint': {
      const has = state.breakpoints.includes(action.line);
      const breakpoints = has ? state.breakpoints.filter((l) => l !== action.line) : [...state.breakpoints, action.line].sort((a, b) => a - b);
      return { ...state, breakpoints };
    }
    case 'play': {
      if (!action.on) return { ...state, playing: false };
      if (!state.assembled.ok) return state;
      const machine = state.machine && !state.machine.halted ? state.machine : bootMachine(state);
      return { ...state, machine, playing: machine !== null };
    }
    case 'step': {
      const base = state.machine && !state.machine.halted ? cloneMachineState(state.machine) : bootMachine(state);
      if (!base) return state;
      if (action.unit === 'phase') stepPhase(base);
      else stepInstruction(base);
      base.pausedAtBreakpoint = false;
      const bps = breakpointAddrs(state);
      const hitBreakpoint = state.playing && bps.size > 0 && base.phase === 'FETCH' && bps.has(base.pc);
      if (hitBreakpoint) base.pausedAtBreakpoint = true;
      return { ...state, machine: base, tick: state.tick + 1, playing: state.playing && !base.halted && !hitBreakpoint };
    }
    case 'run': {
      const base = state.machine && !state.machine.halted ? cloneMachineState(state.machine) : bootMachine(state);
      if (!base) return state;
      base.pausedAtBreakpoint = false;
      runMachine(base, RUN_LIMIT, { breakpoints: breakpointAddrs(state) });
      return { ...state, machine: base, tick: state.tick + 1, playing: false };
    }
    default:
      return state;
  }
}

/** Whether the finished run gave the right result for the chosen input; null while there is no finished run. */
export function runCorrect(state: RiscState): boolean | null {
  const asked = publicCases(RISC_LEVEL_BY_ID[state.levelId])[state.inputCase];
  if (!asked || !state.machine?.halted) return null;
  return !state.machine.fault && asked.verify(state.machine).ok;
}

/**
 * The right option of the lesson's question, from a fresh run of the player's program. −1 until that
 * program has finished with the right result: a broken program would answer for a machine nobody asked about.
 */
export function askAnswer(state: RiscState): number {
  const ask = RISC_PLAY[state.levelId]?.ask;
  if (!ask || !runCorrect(state)) return -1;
  return ask.answer(state.machine!, bootMachine(state)!, state.assembled);
}

/** The editor line of the instruction currently in IR (or about to be fetched). */
export function currentLine(state: RiscState): number | null {
  const m = state.machine;
  if (!m) return null;
  const addr = m.phase === 'FETCH' ? m.pc : (m.fetchedPc ?? m.pc);
  return state.assembled.addrToLine[addr] ?? null;
}

const referenceCost = new Map<string, number>();

function totalInstructions(levelId: string, source: string): number | null {
  const g = gradeRiscLevel(levelId, source);
  if (!g.passed) return null;
  return g.cases.reduce((sum, c) => sum + (c.instructions ?? 0), 0);
}

/** Maps the real engine grade onto the platform result; stars compare instruction count with the reference solution. */
export function gradeRisc(state: RiscState): GradeResult {
  const spec = RISC_LEVEL_BY_ID[state.levelId];
  const g = gradeRiscLevel(state.levelId, state.source);
  if (!state.assembled.ok || g.diagnostics.length > 0) {
    return {
      passed: false,
      summary: g.summary,
      checks: g.diagnostics.slice(0, 6).map((d) => ({ label: `第 ${d.line} 行`, passed: false, detail: d.message })),
      focus: { kind: 'diagnostics', lines: g.diagnostics.map((d) => d.line) },
    };
  }
  const checks = g.cases.map((c) => ({ label: c.label, passed: c.passed, detail: c.detail }));
  const firstFail = g.cases.findIndex((c) => !c.passed);
  const used = g.cases.reduce((sum, c) => sum + (c.instructions ?? 0), 0);
  const cycles = g.cases.reduce((sum, c) => sum + (c.cycles ?? 0), 0);
  let stars: number | undefined;
  if (g.passed && !spec.isSandbox) {
    if (!referenceCost.has(state.levelId)) {
      const ref = totalInstructions(state.levelId, spec.referenceSource);
      if (ref !== null) referenceCost.set(state.levelId, ref);
    }
    const ref = referenceCost.get(state.levelId);
    stars = ref === undefined ? 3 : used <= ref ? 3 : used <= ref * 1.5 ? 2 : 1;
  }
  const publicIdx = firstFail >= 0 ? publicCases(spec).findIndex((tc) => tc.id === g.cases[firstFail].id) : -1;
  return {
    passed: g.passed,
    summary: g.passed ? `全部 ${g.totalCount} 组测试通过` : `通过 ${g.passedCount} / ${g.totalCount} 组测试`,
    checks,
    stars,
    metrics: [
      { label: '执行指令', value: String(used) },
      { label: '总拍数', value: String(cycles) },
    ],
    focus: firstFail >= 0 ? { kind: 'case', publicIndex: publicIdx, caseId: g.cases[firstFail].id } : undefined,
  };
}

/* ---------------- auto-solve script helpers ---------------- */

/**
 * Builds the "type it in" part of a demo: the editor goes from the level starter to the
 * reference source in a few visible edits (one per changed hunk), so the player sees which
 * lines the solution actually needed.
 */
export function editScript(from: string, to: string, captions: readonly string[] = [], delayMs = 900): TimedAction<RiscAction>[] {
  const a = from.split('\n');
  const b = to.split('\n');
  // Longest-common-subsequence diff, grouped into hunks applied top to bottom.
  const n = a.length;
  const m = b.length;
  const lcs: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }
  const out: TimedAction<RiscAction>[] = [];
  const current = [...a];
  let i = 0;
  let j = 0;
  let offset = 0; // current index shift between `a` and `current`
  let hunk = 0;
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) {
      i += 1;
      j += 1;
      continue;
    }
    const start = i + offset;
    const removed: string[] = [];
    const added: string[] = [];
    while (i < n || j < m) {
      if (i < n && j < m && a[i] === b[j]) break;
      if (j < m && (i >= n || lcs[i][j + 1] >= lcs[i + 1][j])) {
        added.push(b[j]);
        j += 1;
      } else {
        removed.push(a[i]);
        i += 1;
      }
    }
    current.splice(start, removed.length, ...added);
    offset += added.length - removed.length;
    out.push({ action: { type: 'edit', source: current.join('\n') }, delayMs, caption: captions[hunk] ?? captions[captions.length - 1] });
    hunk += 1;
  }
  return out;
}

/** `count` single-instruction steps sharing one caption (the first waits a little longer so the caption can be read). */
export function stepScript(count: number, caption: string, firstDelayMs = 1000, delayMs = 560): TimedAction<RiscAction>[] {
  return Array.from({ length: count }, (_, i) => ({ action: { type: 'step', unit: 'instruction' } as const, delayMs: i === 0 ? firstDelayMs : delayMs, caption }));
}

/** 1-based line of the first source line containing `needle` (throws if absent, so demo scripts fail loudly in tests). */
export function lineOf(source: string, needle: string): number {
  const idx = source.split('\n').findIndex((l) => l.includes(needle));
  if (idx < 0) throw new Error(`demo script: line containing "${needle}" not found`);
  return idx + 1;
}
