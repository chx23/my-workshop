import type { ChapterRelic } from '../../../platform/contracts.ts';
import type { TreeNode } from '../../../platform/relics.ts';
import type { AstNode } from '../engine/parser.ts';
import { prettySymbol } from '../engine/grammar.ts';
import { getAstChildren, walkAst } from '../engine/pipeline.ts';
import { MEM_MAP } from '../../cpu/engine/isa.ts';
import { tracePixels } from '../scenes/pressPlan.ts';
import { traceSort } from '../scenes/sortPlan.ts';
import { COMPILER_LEVEL_BY_ID } from './compilerLevels.ts';
import { inputsFor, type CompilerState } from './compilerRuntime.ts';
import { setWords } from './galley.ts';

/** What the player takes along from each chapter, read off what they left on the machines. */

const label = (n: AstNode): string =>
  n.kind === 'BinaryExpr' || n.kind === 'UnaryExpr' ? n.op : n.kind === 'IdentExpr' ? n.name : n.kind === 'IntLiteral' ? n.raw : n.kind === 'CallExpr' ? `${n.callee}()` : n.kind === 'IndexExpr' ? `${n.arrayName}[]` : '=';
export const plainTree = (n: AstNode): TreeNode => ({ op: label(n).slice(0, 24), kids: getAstChildren(n).slice(0, 8).map(plainTree) });

/** The formula the player set in the first act, and the tree the compiler made of it. */
export function syntaxTreeRelic(state: CompilerState | undefined): ChapterRelic | null {
  if (!state?.compiled.ast) return null;
  let init: AstNode | null = null;
  walkAst(state.compiled.ast, (n) => {
    if (n.kind === 'VarDeclStmt' && n.init?.kind === 'BinaryExpr') init = n.init;
  });
  const node = init as AstNode | null;
  if (!node) return null;
  const expr = setWords(state.compiled.tokens.filter((t) => t.span.start >= node.span.start && t.span.end <= node.span.end).map((t) => t.value));
  if (expr.length > 120) return null;
  return { kind: 'syntaxTree', data: { expr, tree: plainTree(node) }, caption: `${expr}，最后算的是 ${prettySymbol(label(node))}` };
}

/** The numbers the player's program was given, and the order it left them in. */
export function sorterRelic(state: CompilerState | undefined): ChapterRelic | null {
  if (!state) return null;
  const { before, after } = traceSort(state.compiled, inputsFor(COMPILER_LEVEL_BY_ID[state.levelId], state.inputCase));
  if (!before.length || after.length !== before.length) return null;
  return { kind: 'sorter', data: { before, after }, caption: `你的程序把 ${before.join(' ')} 排成了 ${after.join(' ')}` };
}

/** The picture on the screen of the real machine when the player's program has stopped. */
export function pictureRelic(state: CompilerState | undefined): ChapterRelic | null {
  const run = state && tracePixels(state.compiled);
  if (!run?.strokes.length) return null;
  const [width, height] = [MEM_MAP.FB_WIDTH, MEM_MAP.FB_HEIGHT];
  return { kind: 'picture', data: { width, height, pixels: run.pixels }, caption: `你的程序印了 ${run.strokes.length} 下，印出这张 ${width} × ${height} 的图` };
}
