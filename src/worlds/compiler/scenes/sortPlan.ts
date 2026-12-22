import type { MachineState } from '../../cpu/engine/machine.ts';
import { toI16 } from '../../cpu/engine/isa.ts';
import type { AstNode, ExprNode, StmtNode } from '../engine/parser.ts';
import { findAstNodeById, findMostSpecificSourceMapForAddr, walkAst, type CompileResult } from '../engine/pipeline.ts';
import { replay } from '../levels/execution.ts';
import { gapsOf, mainOf, type Gap } from '../levels/galley.ts';

/**
 * A sorting run as it would look with solid blocks. Memory only knows values that are written over
 * one another; to show which block goes where, every write into the array is traced back to what
 * the statement read: another cell (that block slides over) or a variable (the block that was lifted
 * out is put down). A block that is written over and kept nowhere is gone.
 */

export interface SortBlock {
  readonly id: number;
  readonly value: number;
}

export type SortKind = 'in' | 'lift' | 'look' | 'move' | 'drop' | 'out' | 'end';

export interface SortMoment {
  readonly at: number;
  readonly kind: SortKind;
  /** The cell the moment is about. */
  readonly slot: number;
  /** Block in every cell; `null` where the cell still holds an old number but no block. */
  readonly cells: readonly (number | null)[];
  readonly held: number | null;
  readonly lost: readonly number[];
  /** What the memory cells really hold. */
  readonly memory: readonly number[];
  readonly vars: Readonly<Record<string, number>>;
  readonly out: number;
  /** Where in the source the machine is. */
  readonly offset: number;
}

export interface SortRun {
  readonly blocks: readonly SortBlock[];
  readonly moments: readonly SortMoment[];
  readonly size: number;
  readonly moves: number;
  readonly before: readonly number[];
  readonly after: readonly number[];
  readonly endless: boolean;
}

const EMPTY: SortRun = { blocks: [], moments: [], size: 0, moves: 0, before: [], after: [], endless: false };
const MAX_MOMENTS = 900;

export function traceSort(compiled: CompileResult, inputs: readonly number[]): SortRun {
  const main = mainOf(compiled.ast);
  const layout = main && compiled.functions[main.name];
  const arr = layout?.locals.find((l) => l.kind === 'local-array');
  if (!layout || !arr || !compiled.ast) return EMPTY;
  const root = compiled.ast;
  const scalars = layout.locals.filter((l) => l !== arr && l.kind === 'local');
  const parent = new Map<string, AstNode>();
  walkAst(root, (n) => {
    if (n.kind === 'AssignExpr' || n.kind === 'VarDeclStmt') parent.set(n.nodeId, n);
  });
  /** What a store instruction belongs to: the value expression and the name it goes to. */
  const writes = new Map<number, { value: ExprNode | null; name: string | null } | null>();
  const writeAt = (pc: number) => {
    if (!writes.has(pc)) {
      const e = findMostSpecificSourceMapForAddr(compiled.sourceMap, pc);
      const n = e ? findAstNodeById(root, e.astNodeId) : null;
      writes.set(pc, n?.kind === 'AssignExpr' ? { value: n.value, name: n.target.kind === 'IdentExpr' ? n.target.name : null } : n?.kind === 'VarDeclStmt' ? { value: n.init, name: n.name } : null);
    }
    return writes.get(pc) ?? null;
  };

  const blocks: SortBlock[] = [];
  const moments: SortMoment[] = [];
  const cells = new Map<number, number | null>();
  const lost: number[] = [];
  let hand: { name: string; block: number; home: number } | null = null;
  let size = 0;
  let fp = -1;
  let base = -1;
  let look = -1;
  let moves = 0;
  let outs = 0;
  const make = (value: number) => blocks.push({ id: blocks.length, value }) - 1;
  const word = (m: MachineState, slot: number) => toI16(m.memory[(base + slot) & 0xfff]);
  const note = (m: MachineState, kind: SortKind, slot: number, pc = m.pc) => {
    if (moments.length >= MAX_MOMENTS) return;
    moments.push({
      at: m.instructionCount, kind, slot, held: hand?.block ?? null, lost: [...lost], out: m.outNum.length,
      offset: findMostSpecificSourceMapForAddr(compiled.sourceMap, pc)?.sourceSpan.start ?? -1,
      cells: Array.from({ length: size }, (_, i) => cells.get(i) ?? null),
      memory: Array.from({ length: size }, (_, i) => word(m, i)),
      vars: Object.fromEntries(scalars.map((s) => [s.name, toI16(m.memory[(fp + s.offsetFromFp) & 0xfff])])),
    });
  };
  /** A lifted block that nobody wrote over is still in its cell. */
  const settle = (m: MachineState) => {
    if (!hand) return;
    if ((cells.get(hand.home) ?? null) === null && word(m, hand.home) === blocks[hand.block].value) cells.set(hand.home, hand.block);
    else if (![...cells.values()].includes(hand.block)) lost.push(hand.block);
    hand = null;
  };

  const machine = replay(compiled, inputs, (m, pc) => {
    if (m.callFrames.length !== 1) return;
    // the frame of `main` stands still once its body runs; on the way out FP already points elsewhere
    if (!size) {
      fp = m.fp;
      base = (fp + arr.offsetFromFp) & 0xfff;
    }
    const addr = m.trace.lastAccessAddr;
    const kind = m.trace.lastAccessKind;
    if (m.outNum.length !== outs) {
      outs = m.outNum.length;
      settle(m);
      note(m, 'out', look, pc);
    }
    if (kind === null || kind === undefined || addr === null || addr === undefined) return;
    const slot = (addr - base) & 0xfff;
    const inside = slot < (arr.arraySize ?? 0);
    if (kind !== 'write') {
      if (inside && slot < size) {
        look = slot;
        note(m, 'look', slot, pc);
      }
      return;
    }
    const w = writeAt(pc);
    // the prologue saves the old frame pointer where the array will be
    if (inside && !w) return;
    if (inside && w && w.name === null) {
      const v = toI16(m.memory[addr]);
      let block: number;
      let how: SortKind = 'in';
      if (w?.value?.kind === 'IndexExpr' && look >= 0 && look !== slot) {
        const from = cells.get(look) ?? null;
        block = from ?? make(v);
        if (from !== null) cells.set(look, null);
        how = 'move';
        moves += 1;
      } else if (w?.value?.kind === 'IdentExpr' && hand && hand.name === w.value.name && blocks[hand.block].value === v) {
        block = hand.block;
        hand = null;
        how = 'drop';
      } else block = make(v);
      const under = cells.get(slot) ?? null;
      if (under !== null && under !== block) lost.push(under);
      cells.set(slot, block);
      size = Math.max(size, slot + 1);
      note(m, how, slot, pc);
      return;
    }
    if (w?.name && w.value?.kind === 'IndexExpr' && look >= 0 && (cells.get(look) ?? null) !== null) {
      settle(m);
      hand = { name: w.name, block: cells.get(look)!, home: look };
      cells.set(look, null);
      note(m, 'lift', look, pc);
    }
  });
  if (!machine) return EMPTY;
  settle(machine);
  if (machine.halted && size) note(machine, 'end', -1);
  return { blocks, moments: dropIdle(moments), size, moves, before: inputs.slice(1).map(toI16), after: machine.outNum.map(toI16), endless: !machine.halted };
}

/** A look right before a block is lifted, moved or printed is part of that motion. */
function dropIdle(moments: readonly SortMoment[]): SortMoment[] {
  return moments.filter((m, i) => m.kind !== 'look' || !['lift', 'move', 'out'].includes(moments[i + 1]?.kind));
}

/** How many cells from the left are in order. */
export function sortedRun(memory: readonly number[]): number {
  let n = memory.length ? 1 : 0;
  while (n < memory.length && memory[n - 1] <= memory[n]) n += 1;
  return n;
}

/* ---------------- the program beside it ---------------- */

export interface Row {
  readonly id: string;
  readonly nodeId: string;
  readonly text: string;
  readonly test: boolean;
  /** Reading in and printing are there from the start; they stand as one closed row each. */
  readonly closed: boolean;
  readonly depth: number;
  readonly y: number;
  readonly span: { readonly start: number; readonly end: number };
}
export interface Listing {
  readonly rows: readonly Row[];
  readonly gaps: readonly { readonly gap: Gap; readonly y: number; readonly depth: number }[];
  /** The place before the result is printed. */
  readonly open: string | null;
  readonly height: number;
}

const calls = (n: AstNode, name: string) => {
  let hit = false;
  walkAst(n, (x) => {
    if (x.kind === 'CallExpr' && x.callee === name) hit = true;
  });
  return hit;
};

/** The statements of `main` as rows, one unit apart. */
export function listProgram(compiled: CompileResult, source: string): Listing {
  const main = mainOf(compiled.ast);
  if (!main) return { rows: [], gaps: [], open: null, height: 1 };
  const byId = new Map(gapsOf(source, main).map((g) => [g.id, g]));
  const rows: Row[] = [];
  const gaps: { gap: Gap; y: number; depth: number }[] = [];
  const brief = (a: number, b: number) => source.slice(a, b).replace(/\s+/g, ' ').trim();
  let y = 0;
  const add = (s: StmtNode, text: string, depth: number, test: boolean) => {
    rows.push({ id: s.nodeId, nodeId: s.nodeId, text, test, closed: false, depth, y, span: s.span });
    y -= 1;
  };
  // reading in and printing are there from the start, each stands as one closed row
  const top = main.body.statements;
  const read = top.findIndex((s) => s.kind === 'WhileStmt' && calls(s, 'in'));
  const out = top.findIndex((s, i) => i > read && s.kind === 'WhileStmt' && calls(s, 'out'));
  const print = out > read + 1 && top[out - 1].kind === 'ExprStmt' ? out - 1 : out;
  const fold = (a: number, b: number, text: string) => {
    rows.push({ id: top[a].nodeId, nodeId: top[b].nodeId, text, test: false, closed: true, depth: 0, y, span: { start: top[a].span.start, end: top[b].span.end } });
    y -= 1;
  };
  const block = (s: StmtNode, path: string, depth: number) => {
    const list = s.kind === 'BlockStmt' ? s.statements : [s];
    list.forEach((stmt, i) => {
      if (depth === 0 && read >= 0 && i <= read) return i === read ? fold(0, read, '把数一个个读进数组') : undefined;
      if (depth === 0 && print >= 0 && i > print) return undefined;
      const gap = byId.get(`${path}/${i}`);
      if (gap) gaps.push({ gap, y: y + 0.5, depth });
      const here = `${path}/${i}`;
      if (depth === 0 && i === print) return fold(print, list.length - 1, '从左到右印出来');
      if (stmt.kind === 'WhileStmt') {
        add(stmt, `while (${brief(stmt.condition.span.start, stmt.condition.span.end)})`, depth, true);
        block(stmt.body, `${here}.body`, depth + 1);
      } else if (stmt.kind === 'IfStmt') {
        add(stmt, `if (${brief(stmt.condition.span.start, stmt.condition.span.end)})`, depth, true);
        block(stmt.thenBranch, `${here}.then`, depth + 1);
        if (stmt.elseBranch) block(stmt.elseBranch, `${here}.else`, depth + 1);
      } else if (stmt.kind === 'BlockStmt') block(stmt, here, depth);
      else add(stmt, brief(stmt.span.start, stmt.span.end), depth, false);
      return undefined;
    });
    const end = depth === 0 && print >= 0 ? undefined : byId.get(`${path}/${list.length}`);
    if (end) gaps.push({ gap: end, y: y + (list.length ? 0.62 : 0.5), depth });
    if (depth) y -= 0.24;
  };
  block(main.body, main.name, 0);
  return { rows, gaps, open: read >= 0 ? `${main.name}/${read + 1}` : null, height: -y };
}
