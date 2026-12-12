import type { GradeResult, TimedAction } from '../../../platform/contracts.ts';
import { cloneMachineState, createMachine, runMachine, stepInstruction, type MachineState } from '../../cpu/engine/machine.ts';
import type { Token } from '../engine/lexer.ts';
import type { AstNode } from '../engine/parser.ts';
import {
  compileMiniC,
  findAstNodeById,
  findMostSpecificSourceMapForAddr,
  findMostSpecificSourceMapForAsmLine,
  findSourceMapForAstNode,
  getAstChildren,
  walkAst,
  type CompileResult,
} from '../engine/pipeline.ts';
import { COMPILER_LEVEL_BY_ID, gradeCompilerLevel, parseCompilerDraft, type CompilerLevelSpec } from './compilerLevels.ts';

/**
 * React-free runtime shared by every Mini-C level (C01–C06, S-COMPILER).
 * The source is recompiled on every edit (real lexer → parser → codegen → assembler), so the
 * token / AST / assembly views and the 3D pipeline are always pure functions of this state.
 */

export type CompilerTab = 'tokens' | 'ast' | 'asm';

export type CompilerSelection =
  | { readonly kind: 'line'; readonly line: number }
  | { readonly kind: 'pixel'; readonly index: number }
  | { readonly kind: 'node'; readonly nodeId: string }
  | null;

export interface CompilerState {
  readonly levelId: string;
  readonly source: string;
  /** Result of compiling `source` (kept in sync by the reducer). */
  readonly compiled: CompileResult;
  /** Bumped by the explicit 编译 action; the 3D pipeline replays its build animation on it. */
  readonly compileTick: number;
  /** Index into the level's public test cases (-1 = level default inputs). */
  readonly inputCase: number;
  readonly machine: MachineState | null;
  readonly playing: boolean;
  /** Bumped on every machine step; scenes key one-shot effects on it. */
  readonly tick: number;
  readonly tab: CompilerTab;
  readonly selection: CompilerSelection;
}

export type CompilerAction =
  | { readonly type: 'edit'; readonly source: string }
  | { readonly type: 'compile' }
  | { readonly type: 'selectInputs'; readonly index: number }
  | { readonly type: 'step'; readonly count?: number }
  | { readonly type: 'run' }
  | { readonly type: 'play'; readonly on: boolean }
  | { readonly type: 'resetMachine' }
  | { readonly type: 'select'; readonly selection: CompilerSelection }
  | { readonly type: 'tab'; readonly tab: CompilerTab };

export interface CompilerDraftV3 {
  readonly source: string;
  readonly inputCase?: number;
}

export const RUN_LIMIT = 50000;
const MAX_STEP_BATCH = 5000;

export function publicCases(spec: CompilerLevelSpec) {
  return spec.testCases.filter((tc) => !tc.hidden);
}

export function inputsFor(spec: CompilerLevelSpec, index: number): readonly number[] {
  const tc = publicCases(spec)[index];
  return tc?.inputs ?? spec.defaultInputs;
}

function bootMachine(state: CompilerState): MachineState | null {
  if (!state.compiled.ok || !state.compiled.assembled) return null;
  const spec = COMPILER_LEVEL_BY_ID[state.levelId];
  return createMachine(state.compiled.assembled, { inputs: inputsFor(spec, state.inputCase) });
}

export function createCompilerState(levelId: string, draft?: unknown): CompilerState {
  const spec = COMPILER_LEVEL_BY_ID[levelId];
  if (!spec) throw new Error(`Unknown Mini-C level ${levelId}`);
  const parsed = parseCompilerDraft(draft);
  const source = parsed && parsed.source.length <= 20000 ? parsed.source : spec.starterSource;
  const cases = publicCases(spec).length;
  const rawCase = draft && typeof draft === 'object' ? (draft as Record<string, unknown>).inputCase : undefined;
  const inputCase = typeof rawCase === 'number' && Number.isInteger(rawCase) && rawCase >= 0 && rawCase < cases ? rawCase : cases > 0 ? 0 : -1;
  return {
    levelId,
    source,
    compiled: compileMiniC(source),
    compileTick: 0,
    inputCase,
    machine: null,
    playing: false,
    tick: 0,
    tab: 'ast',
    selection: null,
  };
}

export function serializeCompilerDraft(state: CompilerState): CompilerDraftV3 {
  return { source: state.source, inputCase: state.inputCase };
}

function advance(state: CompilerState, count: number): CompilerState {
  const base = state.machine && !state.machine.halted ? cloneMachineState(state.machine) : bootMachine(state);
  if (!base) return state;
  const n = Math.max(1, Math.min(MAX_STEP_BATCH, Math.floor(count)));
  for (let i = 0; i < n && !base.halted; i += 1) stepInstruction(base);
  return { ...state, machine: base, tick: state.tick + 1, playing: state.playing && !base.halted };
}

export function reduceCompiler(state: CompilerState, action: CompilerAction): CompilerState {
  if (state.selection?.kind === 'pixel' && action.type !== 'tab') state = { ...state, selection: null };
  switch (action.type) {
    case 'edit': {
      if (action.source === state.source) return state;
      return { ...state, source: action.source, compiled: compileMiniC(action.source), machine: null, playing: false };
    }
    case 'compile':
      return { ...state, compiled: compileMiniC(state.source), compileTick: state.compileTick + 1, machine: null, playing: false };
    case 'selectInputs':
      return { ...state, inputCase: action.index, machine: null, playing: false };
    case 'resetMachine':
      return { ...state, machine: null, playing: false };
    case 'select':
      return action.selection?.kind === 'pixel'
        ? { ...state, selection: action.selection, playing: false, tab: 'asm' }
        : { ...state, selection: action.selection };
    case 'tab':
      return { ...state, tab: action.tab };
    case 'play': {
      if (!action.on) return { ...state, playing: false };
      const machine = state.machine && !state.machine.halted ? state.machine : bootMachine(state);
      return machine ? { ...state, machine, playing: true } : state;
    }
    case 'step':
      return advance(state, action.count ?? 1);
    case 'run': {
      const base = state.machine && !state.machine.halted ? cloneMachineState(state.machine) : bootMachine(state);
      if (!base) return state;
      runMachine(base, RUN_LIMIT);
      return { ...state, machine: base, tick: state.tick + 1, playing: false };
    }
    default:
      return state;
  }
}

/* ---------------- source map lookups (views) ---------------- */

export function lineStarts(source: string): number[] {
  const out = [0];
  for (let i = 0; i < source.length; i += 1) if (source[i] === '\n') out.push(i + 1);
  return out;
}

export function lineOfOffset(starts: readonly number[], offset: number): number {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= offset) lo = mid;
    else hi = mid - 1;
  }
  return lo + 1;
}

/** The assembly line of the instruction the machine is about to run (or just ran). */
export function execAsmLine(state: CompilerState): number | null {
  const m = state.machine;
  const asm = state.compiled.assembled;
  if (!m || !asm) return null;
  const addr = m.halted ? (m.fetchedPc ?? m.pc) : m.pc;
  return asm.addrToLine[addr] ?? null;
}

/** The Mini-C source line the machine is executing, through the compiler's source map. */
export function execSourceLine(state: CompilerState): number | null {
  const m = state.machine;
  if (!m) return null;
  const addr = m.halted ? (m.fetchedPc ?? m.pc) : m.pc;
  const entry = findMostSpecificSourceMapForAddr(state.compiled.sourceMap, addr);
  if (!entry || entry.astNodeId === state.compiled.ast?.nodeId) return null;
  return entry.sourceSpan.line;
}

/** The narrowest AST node whose code the machine is executing (null before boot or at the final HLT). */
export function execNodeId(state: CompilerState): string | null {
  const m = state.machine;
  if (!m) return null;
  const entry = findMostSpecificSourceMapForAddr(state.compiled.sourceMap, m.halted ? (m.fetchedPc ?? m.pc) : m.pc);
  if (!entry || entry.astNodeId === state.compiled.ast?.nodeId) return null;
  return entry.astNodeId;
}

const EXPR_KINDS = new Set<AstNode['kind']>(['AssignExpr', 'BinaryExpr', 'UnaryExpr', 'CallExpr', 'IndexExpr', 'IdentExpr', 'IntLiteral']);

export function parentMap(compiled: CompileResult): Map<string, AstNode> {
  const parents = new Map<string, AstNode>();
  if (compiled.ast) walkAst(compiled.ast, (n) => getAstChildren(n).forEach((c) => parents.set(c.nodeId, n)));
  return parents;
}

export interface LinkedView {
  /** The node the selection resolves to (gold in every view). */
  readonly primaryNodeId: string | null;
  readonly nodeIds: ReadonlySet<string>;
  readonly tokenIds: ReadonlySet<string>;
  readonly sourceLines: readonly number[];
  readonly asmLines: readonly number[];
}

const EMPTY_VIEW: LinkedView = { primaryNodeId: null, nodeIds: new Set(), tokenIds: new Set(), sourceLines: [], asmLines: [] };

function asmRange(compiled: CompileResult, nodeId: string): number[] {
  const e = findSourceMapForAstNode(compiled.sourceMap, nodeId);
  if (!e) return [];
  const out: number[] = [];
  for (let l = e.asmStartLine; l <= e.asmEndLine; l += 1) out.push(l);
  return out;
}

/** Resolves a line selection to the largest AST node that lives entirely on that line. */
export function primaryNodeForLine(compiled: CompileResult, source: string, line: number): AstNode | null {
  if (!compiled.ast) return null;
  const starts = lineStarts(source);
  let best: AstNode | null = null;
  let bestLen = -1;
  let cover: AstNode | null = null;
  let coverLen = Number.POSITIVE_INFINITY;
  walkAst(compiled.ast, (n) => {
    if (n.kind === 'Program') return;
    const a = lineOfOffset(starts, n.span.start);
    const b = lineOfOffset(starts, Math.max(n.span.start, n.span.end - 1));
    const len = n.span.end - n.span.start;
    if (a === line && b === line && len > bestLen) {
      best = n;
      bestLen = len;
    }
    if (a === line && len < coverLen && !EXPR_KINDS.has(n.kind)) {
      cover = n;
      coverLen = len;
    }
  });
  return best ?? cover;
}

export function linkedView(state: CompilerState): LinkedView {
  const { compiled } = state;
  let selection = state.selection;
  let writtenLine: number | undefined;
  if (selection?.kind === 'pixel') {
    const store = state.machine?.pixelStores[selection.index];
    if (!store) return EMPTY_VIEW;
    writtenLine = compiled.assembled?.addrToLine[store.pc];
    const e = findMostSpecificSourceMapForAddr(compiled.sourceMap, store.pc);
    selection = e ? { kind: 'node', nodeId: e.astNodeId } : null;
  }
  if (!selection || !compiled.ast) return EMPTY_VIEW;
  const starts = lineStarts(state.source);
  let node: AstNode | null = null;
  if (selection.kind === 'node') node = findAstNodeById(compiled.ast, selection.nodeId);
  else node = primaryNodeForLine(compiled, state.source, selection.line);
  const tokenIds = new Set<string>();
  const nodeIds = new Set<string>();
  const sourceLines: number[] = [];
  if (selection.kind === 'line') {
    compiled.tokens.filter((t) => t.span.line === selection.line).forEach((t) => tokenIds.add(t.id));
    sourceLines.push(selection.line);
  }
  if (!node) return { ...EMPTY_VIEW, tokenIds, sourceLines };
  walkAst(node, (n) => nodeIds.add(n.nodeId));
  if (selection.kind === 'node') {
    compiled.tokens.filter((t) => t.span.start >= node!.span.start && t.span.end <= node!.span.end).forEach((t) => tokenIds.add(t.id));
    const a = lineOfOffset(starts, node.span.start);
    const b = lineOfOffset(starts, Math.max(node.span.start, node.span.end - 1));
    for (let l = a; l <= Math.min(b, a + 40); l += 1) sourceLines.push(l);
  }
  return { primaryNodeId: node.nodeId, nodeIds, tokenIds, sourceLines, asmLines: writtenLine ? [writtenLine] : asmRange(compiled, node.nodeId) };
}

/** Selection for a click on an assembly line: the narrowest AST node that generated it. */
export function selectionForAsmLine(compiled: CompileResult, asmLine: number): CompilerSelection {
  const e = findMostSpecificSourceMapForAsmLine(compiled.sourceMap, asmLine);
  return e ? { kind: 'node', nodeId: e.astNodeId } : null;
}

export function tokensOnLine(tokens: readonly Token[], line: number): Token[] {
  return tokens.filter((t) => t.span.line === line);
}

export function diagnosticLines(compiled: CompileResult): number[] {
  return compiled.diagnostics.flatMap((d) => (d.span ? [d.span.line] : []));
}

/* ---------------- grading ---------------- */

const referenceCost = new Map<string, number>();

function instructionsUsed(levelId: string, source: string): number | null {
  const g = gradeCompilerLevel(levelId, source);
  return g.passed ? g.cases.reduce((s, c) => s + c.instructions, 0) : null;
}

/** Runs the real compiler + CS-RISC-16 machine on every test case and maps it onto the platform result. */
export function gradeCompiler(state: CompilerState): GradeResult {
  const spec = COMPILER_LEVEL_BY_ID[state.levelId];
  const g = gradeCompilerLevel(state.levelId, state.source);
  if (g.diagnostics.length > 0) {
    return {
      passed: false,
      summary: g.summary,
      checks: g.diagnostics.slice(0, 6).map((d) => ({ label: d.span ? `第 ${d.span.line} 行` : '结构检查', passed: false, detail: d.message })),
      focus: { kind: 'diagnostics', lines: g.diagnostics.flatMap((d) => (d.span ? [d.span.line] : [])) },
    };
  }
  const used = g.cases.reduce((s, c) => s + c.instructions, 0);
  const cycles = g.cases.reduce((s, c) => s + c.cycles, 0);
  let stars: number | undefined;
  if (g.passed && !spec.isSandbox) {
    if (!referenceCost.has(state.levelId)) {
      const ref = instructionsUsed(state.levelId, spec.referenceSource);
      if (ref !== null) referenceCost.set(state.levelId, ref);
    }
    const ref = referenceCost.get(state.levelId);
    stars = ref === undefined ? 3 : used <= ref ? 3 : used <= ref * 1.5 ? 2 : 1;
  }
  const firstFail = g.cases.findIndex((c) => !c.passed);
  const publicIndex = firstFail >= 0 ? publicCases(spec).findIndex((tc) => tc.id === g.cases[firstFail].id) : -1;
  return {
    passed: g.passed,
    summary: g.passed ? `全部 ${g.totalCount} 组测试通过` : `通过 ${g.passedCount} / ${g.totalCount} 组测试`,
    checks: g.cases.map((c) => ({ label: c.label, passed: c.passed, detail: c.detail })),
    stars,
    metrics: [
      { label: '执行指令', value: String(used) },
      { label: '生成指令', value: String(state.compiled.assembled?.instructions.length ?? 0) },
      { label: '微拍', value: String(cycles) },
    ],
    focus: firstFail >= 0 ? { kind: 'case', publicIndex, caseId: g.cases[firstFail].id } : undefined,
  };
}

/* ---------------- auto-solve script helpers ---------------- */

export interface ScriptEdit {
  /** Exact text to replace in the current source (first occurrence). */
  readonly find: string;
  readonly replace: string;
  readonly caption: string;
}

/**
 * Turns a list of textual fixes into visible editor actions. Multi-line insertions are typed
 * one line at a time so the player can follow what is being written.
 */
export function editActions(start: string, edits: readonly ScriptEdit[], lineDelayMs = 650): { actions: TimedAction<CompilerAction>[]; final: string } {
  const actions: TimedAction<CompilerAction>[] = [];
  let current = start;
  for (const e of edits) {
    const at = current.indexOf(e.find);
    if (at < 0) throw new Error(`demo edit target not found: ${e.find}`);
    const before = current.slice(0, at);
    const after = current.slice(at + e.find.length);
    const lines = e.replace.split('\n');
    for (let k = 1; k <= lines.length; k += 1) {
      const partial = lines.slice(0, k).join('\n');
      const done = k === lines.length;
      // Skip partial states that would only add an empty line.
      if (!done && lines[k - 1].trim() === '') continue;
      actions.push({
        action: { type: 'edit', source: before + partial + (done ? '' : '\n') + after },
        delayMs: k === 1 ? 1100 : lineDelayMs,
        caption: e.caption,
      });
    }
    current = before + e.replace + after;
  }
  return { actions, final: current };
}

/** Counts the instructions until the machine first satisfies `until` (null if it never does). */
export function instructionsUntil(source: string, inputs: readonly number[], until: (m: MachineState) => boolean, limit = 20000): number | null {
  const compiled = compileMiniC(source);
  if (!compiled.assembled || !compiled.ok) return null;
  const m = createMachine(compiled.assembled, { inputs });
  for (let i = 1; i <= limit && !m.halted; i += 1) {
    stepInstruction(m);
    if (until(m)) return i;
  }
  return null;
}

/** Finds the first AST node of the compiled source matching `pred` (for scripted spotlights). */
export function findNode(source: string, pred: (n: AstNode) => boolean): AstNode {
  const compiled = compileMiniC(source);
  let hit: AstNode | null = null;
  if (compiled.ast) walkAst(compiled.ast, (n) => {
    if (!hit && pred(n)) hit = n;
  });
  if (!hit) throw new Error('demo spotlight node not found');
  return hit;
}
