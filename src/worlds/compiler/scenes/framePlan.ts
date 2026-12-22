import type { MachineState } from '../../cpu/engine/machine.ts';
import { MEM_MAP, REG, toI16 } from '../../cpu/engine/isa.ts';
import type { AstNode, CallExprNode, FnDeclNode, ReturnStmtNode } from '../engine/parser.ts';
import { compileMiniC, findAstNodeById, findMostSpecificSourceMapForAddr, walkAst, type CompileResult } from '../engine/pipeline.ts';
import { replay } from '../levels/execution.ts';
import { functionOf, setParamMode } from '../levels/galley.ts';

/** Calls as they happen on the real stack: which frames stand, what is in their cells, who wrote where. */

export interface Cell {
  readonly name: string;
  readonly addr: number;
  readonly kind: 'local' | 'param' | 'ref';
  /** `null` until something has been put in. */
  readonly value: number | null;
}
export interface Frame {
  readonly fn: string;
  readonly cells: readonly Cell[];
}
export interface CallMoment {
  readonly at: number;
  readonly kind: 'write' | 'call' | 'return' | 'out' | 'end';
  /** `main` first. */
  readonly frames: readonly Frame[];
  /** Address that was written. */
  readonly wrote: number | null;
  /** The reference parameter the write went through. */
  readonly through: string | null;
  /** What the function that just ended gives back. */
  readonly result: number | null;
  readonly fn: string;
  readonly offset: number;
  readonly out: number;
}
export interface CallRun {
  readonly moments: readonly CallMoment[];
  /** Most frames that stood on the stack at once, `main` not counted. */
  readonly depth: number;
  readonly outputs: readonly number[];
  /** The stack never came down again. */
  readonly endless: boolean;
}

const DEEP = 40;
const MAX_MOMENTS = 500;

export function traceCalls(compiled: CompileResult, inputs: readonly number[]): CallRun {
  const moments: CallMoment[] = [];
  const written = new Set<number>();
  let depth = 0;
  let most = 0;
  let outs = 0;
  let endless = false;
  const framesOf = (m: MachineState): Frame[] => [...m.callFrames].reverse().map((f) => {
    const fn = compiled.functions[f.functionName];
    const cell = (l: { name: string; offsetFromFp: number; kind: string }): Cell => {
      const addr = (f.fp + l.offsetFromFp) & 0xfff;
      const kind = l.kind === 'param' ? 'param' : l.kind === 'ref-param' ? 'ref' : 'local';
      const raw = m.memory[addr];
      return { name: l.name, addr, kind, value: kind === 'local' && !written.has(addr) ? null : kind === 'ref' ? raw & 0xfff : toI16(raw) };
    };
    return { fn: f.functionName, cells: fn ? [...fn.params, ...fn.locals.filter((l) => l.kind === 'local')].map(cell) : [] };
  });
  const machine = replay(compiled, inputs, (m, pc) => {
    const now = m.callFrames.length;
    const add = (kind: CallMoment['kind'], more: Partial<CallMoment> = {}) => {
      if (moments.length >= MAX_MOMENTS) return;
      const frames = framesOf(m);
      moments.push({ at: m.instructionCount, kind, frames, wrote: null, through: null, result: null, fn: frames[frames.length - 1]?.fn ?? '', offset: findMostSpecificSourceMapForAddr(compiled.sourceMap, pc)?.sourceSpan.start ?? -1, out: m.outNum.length, ...more });
    };
    if (now > depth) {
      depth = now;
      // cells of the new frame start out empty, whatever an earlier call left there
      const f = m.callFrames[0];
      for (const l of compiled.functions[f.functionName]?.locals ?? []) written.delete((f.fp + l.offsetFromFp) & 0xfff);
      most = Math.max(most, now - 1);
      if (now > 1) add('call');
      if (now > DEEP) {
        endless = true;
        return false;
      }
      return true;
    }
    if (now < depth) {
      const from = moments[moments.length - 1];
      depth = now;
      if (now >= 1) add('return', { result: toI16(m.regs[REG.R0]), fn: from?.frames[from.frames.length - 1]?.fn ?? '' });
      return true;
    }
    if (m.outNum.length !== outs) {
      outs = m.outNum.length;
      add('out');
    }
    const addr = m.trace.lastAccessAddr;
    if (m.trace.lastAccessKind !== 'write' || addr === null || addr < MEM_MAP.STACK_START || !now) return true;
    // pushes and prologues also write to the stack; only statements write to variables. The store of an
    // assignment is filed under the name on its left.
    const e = findMostSpecificSourceMapForAddr(compiled.sourceMap, pc);
    const node = e && compiled.ast ? findAstNodeById(compiled.ast, e.astNodeId) : null;
    if (node?.kind !== 'AssignExpr' && node?.kind !== 'VarDeclStmt' && node?.kind !== 'IdentExpr') return true;
    const frames = framesOf(m);
    if (!frames.some((f) => f.cells.some((c) => c.addr === addr))) return true;
    written.add(addr);
    const top = frames[frames.length - 1];
    add('write', { wrote: addr, through: top.cells.find((c) => c.kind === 'ref' && c.value === addr)?.name ?? null });
    return true;
  });
  if (machine?.halted && moments.length) moments.push({ ...moments[moments.length - 1], at: machine.instructionCount, kind: 'end', wrote: null, through: null, result: null, offset: -1, out: machine.outNum.length });
  return { moments, depth: most, outputs: machine?.outNum.map(toI16) ?? [], endless: endless || Boolean(machine && !machine.halted) || Boolean(machine?.fault) };
}

/* ---------------- what the program says about its functions ---------------- */

export interface Inlet {
  readonly name: string;
  readonly index: number;
  readonly byRef: boolean;
  /** Name of the variable handed over at the first call. */
  readonly from: string | null;
}
export interface Part {
  readonly name: string;
  readonly fn: FnDeclNode;
  readonly inlets: readonly Inlet[];
}

/** Every function with parameters, and what `main` hands to it. */
export function partsOf(compiled: CompileResult): Part[] {
  const ast = compiled.ast;
  if (!ast) return [];
  return ast.declarations.flatMap((d) => {
    if (d.kind !== 'FnDecl' || d.name === 'main' || !d.params.length) return [];
    let call: CallExprNode | null = null;
    walkAst(ast, (n: AstNode) => {
      if (n.kind === 'CallExpr' && n.callee === d.name) call ??= n;
    });
    const args = (call as CallExprNode | null)?.args ?? [];
    return [{
      name: d.name,
      fn: d,
      inlets: d.params.map((p, index) => {
        const a = args[index];
        const v = a?.kind === 'UnaryExpr' ? a.operand : a;
        return { name: p.name, index, byRef: p.byRef, from: v?.kind === 'IdentExpr' ? v.name : null };
      }),
    }];
  });
}

/**
 * What the program would print with every parameter a copy, with every parameter a reference, and
 * as it stands. All three are compiled and run; the player has to tell which one it will be.
 */
export function printedEitherWay(source: string, compiled: CompileResult, inputs: readonly number[]): { readonly right: string; readonly choices: readonly string[] } | null {
  const print = (s: string) => {
    const c = s === source ? compiled : compileMiniC(s);
    return c.ok ? replay(c, inputs, () => undefined)?.outNum.map(toI16).join(' ') ?? null : null;
  };
  const all = (byRef: boolean) => {
    let s = source;
    for (const p of partsOf(compiled)) {
      for (const i of p.inlets) {
        const now = compileMiniC(s);
        if (now.ast) s = setParamMode(s, now.ast, p.name, i.index, byRef);
      }
    }
    return s;
  };
  const right = print(source);
  if (right === null) return null;
  const choices = [...new Set([right, print(all(false)), print(all(true))].filter((c): c is string => Boolean(c)))].sort();
  return choices.length > 1 ? { right, choices } : null;
}

/** The last `return` of a function: the one that is reached when no earlier one was. */
export function lastReturn(compiled: CompileResult, name: string): ReturnStmtNode | null {
  const fn = functionOf(compiled.ast, name);
  let hit: ReturnStmtNode | null = null;
  if (fn) for (const s of fn.body.statements) if (s.kind === 'ReturnStmt') hit = s;
  return hit;
}

/** A return expression with this layer's own number in it. The call stays open until its answer is back. */
export function worked(source: string, compiled: CompileResult, name: string, value: number, answer: number | null): string | null {
  const expr = lastReturn(compiled, name)?.value;
  const param = functionOf(compiled.ast, name)?.params[0]?.name;
  if (!expr || !param) return null;
  let text = '';
  let at = expr.span.start;
  let open = false;
  const calls: { start: number; end: number }[] = [];
  walkAst(expr, (n) => {
    if (n.kind === 'CallExpr') calls.push(n.span);
  });
  for (const t of compiled.tokens) {
    if (t.span.start < at || t.span.end > expr.span.end) continue;
    const c = calls.find((s) => s.start === t.span.start);
    if (c) {
      text += ` ${answer === null ? '□' : answer}`;
      at = c.end;
      open = true;
    } else {
      text += ` ${t.kind === 'ident' && t.value === param ? value : t.value}`;
      at = t.span.end;
    }
  }
  return open ? text.trim().replace(/\*/g, '×').replace(/-/g, '−') : null;
}
