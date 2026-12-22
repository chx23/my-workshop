import { MEM_MAP } from '../../cpu/engine/isa.ts';
import type { AstNode, CallExprNode } from '../engine/parser.ts';
import { compileMiniC, getAstChildren, walkAst, type CompileResult } from '../engine/pipeline.ts';
import type { TreeNode } from '../../../platform/relics.ts';
import { replay } from '../levels/execution.ts';
import { mainOf } from '../levels/galley.ts';
import { plainTree } from '../levels/relics.ts';

/** What the program prints, stroke by stroke. */

export interface Stroke {
  readonly at: number;
  readonly pixel: number;
  readonly color: number;
  readonly pc: number;
}
export interface PrintRun {
  readonly strokes: readonly Stroke[];
  readonly pixels: readonly number[];
  readonly steps: number;
  readonly endless: boolean;
}
const MAX_STROKES = 4096;

export function tracePixels(compiled: CompileResult, inputs: readonly number[] = []): PrintRun {
  const strokes: Stroke[] = [];
  const m = replay(compiled, inputs, (s, pc) => {
    const a = s.trace.lastAccessAddr;
    if (s.trace.lastAccessKind === 'write' && a !== null && a >= MEM_MAP.FB_START && a <= MEM_MAP.FB_END && strokes.length < MAX_STROKES) {
      strokes.push({ at: s.instructionCount, pixel: a - MEM_MAP.FB_START, color: s.memory[a] & 15, pc });
    }
  });
  const pixels = Array.from({ length: MEM_MAP.FB_PIXELS }, (_, i) => (m ? m.memory[MEM_MAP.FB_START + i] & 15 : 0));
  return { strokes, pixels, steps: m?.instructionCount ?? 0, endless: Boolean(m && !m.halted) };
}

/**
 * A picture that was once drawn by hand, instruction by instruction, written as a Mini-C program:
 * one function prints a row from a number whose bits say which cells are inked.
 */
function reprintSource(width: number, height: number, pixels: readonly number[]): string {
  const calls: string[] = [];
  for (let y = 0; y < Math.min(height, MEM_MAP.FB_HEIGHT); y += 1) {
    // eight cells to a number: Mini-C halves signed 16-bit words
    for (let x = 0; x < Math.min(width, MEM_MAP.FB_WIDTH); x += 8) {
      const row = pixels.slice(y * width + x, y * width + Math.min(width, x + 8));
      for (const color of new Set(row.filter((c) => c > 0))) {
        calls.push(`  row(${x}, ${y}, ${row.reduce((s, c, i) => s + (c === color ? 2 ** i : 0), 0)}, ${color});`);
      }
    }
  }
  return ['int row(int x, int y, int bits, int c) {', '  while (bits > 0) {', '    if (bits % 2 == 1) {', '      pixel(x, y, c);', '    }', '    bits = bits / 2;', '    x = x + 1;', '  }', '  return 0;', '}', '', 'int main() {', ...calls, '  return 0;', '}', ''].join('\n');
}

export interface Reprint {
  readonly lines: number;
  readonly instructions: number;
  /** Read back from the screen, cut to the size of the old picture. */
  readonly pixels: readonly number[];
}
export function reprint(width: number, height: number, pixels: readonly number[]): Reprint | null {
  const source = reprintSource(width, height, pixels);
  const compiled = compileMiniC(source);
  if (!compiled.ok || width > MEM_MAP.FB_WIDTH || height > MEM_MAP.FB_HEIGHT) return null;
  const screen = tracePixels(compiled).pixels;
  return {
    lines: source.split('\n').filter((l) => l.trim()).length,
    instructions: compiled.assembled?.instructions.length ?? 0,
    pixels: Array.from({ length: width * height }, (_, i) => screen[Math.floor(i / width) * MEM_MAP.FB_WIDTH + (i % width)]),
  };
}

/** The richest `pixel(...)` of the program as a small tree, and the size of everything it went through. */
export function passport(compiled: CompileResult, source: string): { readonly tree: TreeNode; readonly expr: string; readonly lines: number; readonly nodes: number; readonly instructions: number } | null {
  if (!compiled.ast || !mainOf(compiled.ast)) return null;
  const size = (n: AstNode): number => 1 + getAstChildren(n).reduce((s, k) => s + size(k), 0);
  let best: CallExprNode | null = null;
  let nodes = 0;
  walkAst(compiled.ast, (n) => {
    nodes += 1;
    if (n.kind === 'CallExpr' && n.callee === 'pixel' && (!best || size(n) > size(best))) best = n;
  });
  const call = best as CallExprNode | null;
  if (!call) return null;
  return {
    tree: { op: 'pixel', kids: call.args.map(plainTree) },
    expr: source.slice(call.span.start, call.span.end),
    lines: source.split('\n').filter((l) => l.trim() && !l.trim().startsWith('//')).length,
    nodes,
    instructions: compiled.assembled?.instructions.length ?? 0,
  };
}
