import { createMachine, stepInstruction, type MachineState } from '../../cpu/engine/machine.ts';
import { REG, toI16 } from '../../cpu/engine/isa.ts';
import { compileMiniC, type CompileResult } from '../engine/pipeline.ts';
import type { AstNode } from '../engine/parser.ts';

/**
 * What the machines on the stage show is read off a real run: the compiled program is stepped on
 * CS-RISC-16 and the moments that matter are noted down with the instruction count they fall on.
 */

export const TRACE_LIMIT = 20000;

/** Steps a fresh machine to the end, calling `note` after every instruction. `false` from it stops the run. */
export function replay(compiled: CompileResult, inputs: readonly number[], note: (m: MachineState, from: number) => boolean | void, limit = TRACE_LIMIT): MachineState | null {
  if (!compiled.ok || !compiled.assembled) return null;
  const m = createMachine(compiled.assembled, { inputs });
  for (let i = 0; i < limit && !m.halted; i += 1) {
    const from = m.pc;
    stepInstruction(m);
    if (note(m, from) === false) break;
  }
  return m;
}

export interface NodeValue {
  readonly value: number;
  /** Instructions executed when the value was ready. */
  readonly at: number;
}

/** The value every syntax-tree node last produced: R0 at the moment its own code is done. */
export function nodeValues(compiled: CompileResult, inputs: readonly number[]): ReadonlyMap<string, NodeValue> {
  const ends = new Map<number, (typeof compiled.sourceMap)[number][]>();
  for (const e of compiled.sourceMap) if (e.addrEnd >= 0) ends.set(e.addrEnd + 1, [...(ends.get(e.addrEnd + 1) ?? []), e]);
  const out = new Map<string, NodeValue>();
  replay(compiled, inputs, (m, from) => {
    for (const e of ends.get(m.pc) ?? []) if (from >= e.addrStart && from <= e.addrEnd) out.set(e.astNodeId, { value: toI16(m.regs[REG.R0]), at: m.instructionCount });
  });
  return out;
}

/** The same expression without its brackets, worked strictly from left to right by the real compiler. */
function flatSource(source: string, compiled: CompileResult, init: AstNode): string | null {
  const words = compiled.tokens.filter((t) => t.span.start >= init.span.start && t.span.end <= init.span.end && t.value !== '(' && t.value !== ')').map((t) => t.value);
  if (words.length < 5 || words.length % 2 === 0 || words.some((w, i) => /^\w+$/.test(w) !== (i % 2 === 0))) return null;
  let text = words[0];
  for (let i = 1; i < words.length; i += 2) text = `(${text} ${words[i]} ${words[i + 1]})`;
  return source.slice(0, init.span.start) + text + source.slice(init.span.end);
}

/** Two honest answers to "what will it print": the tree's, and the one a hasty reader gives. */
export function guessValues(source: string, compiled: CompileResult, inputs: readonly number[], decl: AstNode | null): { readonly truth: number; readonly hasty: number } | null {
  if (!compiled.ok || decl?.kind !== 'VarDeclStmt' || !decl.init) return null;
  const flat = flatSource(source, compiled, decl.init);
  if (!flat) return null;
  const other = compileMiniC(flat);
  if (!other.ok) return null;
  // both programs are the same up to the declaration, so it starts at the same character
  const read = (c: CompileResult) => {
    const own = c.sourceMap.find((e) => e.sourceSpan.start === decl.span.start);
    return own && nodeValues(c, inputs).get(own.astNodeId)?.value;
  };
  const truth = read(compiled);
  const hasty = read(other);
  return truth === undefined || hasty === undefined || truth === hasty ? null : { truth, hasty };
}
