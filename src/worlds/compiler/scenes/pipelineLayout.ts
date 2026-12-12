import type { Token } from '../engine/lexer.ts';
import type { AstNode } from '../engine/parser.ts';
import { findAstNodeById, findSourceMapForAstNode, getAstChildren, type CompileResult } from '../engine/pipeline.ts';
import { parentMap, primaryNodeForLine } from '../levels/compilerRuntime.ts';

/**
 * Pure layout of the compiler pipeline stage (scene units, y up, camera looks toward -z):
 *
 *   asm column (x≈2.6)      AST tree grows upward from the token belt; root on top
 *        │                  light beams join each AST node to the instructions it produced
 *   [CPU block]            token conveyor belt at the front (z≈1.6)
 */

export type V3 = readonly [number, number, number];

export const TREE_BASE_Y = 1.2;
export const TREE_TOP_Y = 6.4;
export const BELT_Z = 1.7;
export const BELT_X: readonly [number, number] = [-3.2, 1.5];
export const ASM_X = 2.575;
/** Instruction slab width: holds `LDR R0, [FP - 18]` at the 12 px label floor on a 1280×800 stage, with margin; the posts end where the old rack did, clear of the side panel at 1280 wide. */
export const ASM_W = 2.2;
/** Rightmost tree-node centre: a widest node (0.78) still clears the instruction slabs by about 0.15. */
export const TREE_RIGHT = ASM_X - ASM_W / 2 - 0.55;
export const TREE_X: readonly [number, number] = [-3.4, TREE_RIGHT];
export const ASM_Z = -0.6;
export const ASM_STEP = 0.34;
export const CPU_POS: V3 = [ASM_X, 0.5, ASM_Z];
const MAX_NODES = 15;
const MAX_DEPTH = 6;
const MAX_TOKENS = 16;
export const MAX_ASM = 12;

export interface TreeNodeView {
  readonly node: AstNode;
  readonly depth: number;
  readonly position: V3;
  readonly parentId: string | null;
  /** Children that were cut off to keep the stage readable. */
  readonly hidden: number;
  readonly text: string;
  readonly kind: string;
}

export interface TokenView {
  readonly token: Token;
  readonly position: V3;
}

export interface AsmView {
  readonly line: number;
  readonly text: string;
  readonly position: V3;
}

export interface PipelineLayout {
  readonly root: AstNode | null;
  readonly nodes: readonly TreeNodeView[];
  readonly tokens: readonly TokenView[];
  readonly asm: readonly AsmView[];
  readonly asmHidden: number;
  /** Beam endpoints: tree node → middle of its instruction range on the column. */
  readonly beams: readonly { readonly nodeId: string; readonly from: V3; readonly to: V3; readonly lines: readonly [number, number] }[];
  readonly maxDepth: number;
}

const EXPR = new Set<AstNode['kind']>(['AssignExpr', 'BinaryExpr', 'UnaryExpr', 'CallExpr', 'IndexExpr', 'IdentExpr', 'IntLiteral']);

const OP_GLYPH: Record<string, string> = { '*': '×', '/': '÷', '-': '−' };

/** Short chip caption for an AST node: what it is, then the syntax kind. */
export function nodeCaption(n: AstNode): { text: string; kind: string } {
  switch (n.kind) {
    case 'BinaryExpr':
      return { text: OP_GLYPH[n.op] ?? n.op, kind: '二元运算' };
    case 'UnaryExpr':
      return { text: n.op === '&' ? '&' : OP_GLYPH[n.op] ?? n.op, kind: n.op === '&' ? '取地址' : '一元运算' };
    case 'IntLiteral':
      return { text: n.raw, kind: '常数' };
    case 'IdentExpr':
      return { text: n.name, kind: '变量' };
    case 'AssignExpr':
      return { text: '=', kind: '赋值' };
    case 'CallExpr':
      return { text: `${n.callee}()`, kind: n.isBuiltin ? '内置调用' : '函数调用' };
    case 'IndexExpr':
      return { text: `${n.arrayName}[ ]`, kind: '数组下标' };
    case 'VarDeclStmt':
      return { text: `int ${n.name}${n.arraySize !== null ? `[${n.arraySize}]` : ''}`, kind: '声明' };
    case 'GlobalVarDecl':
      return { text: `int ${n.name}`, kind: '全局变量' };
    case 'ExprStmt':
      return { text: '语句 ;', kind: '表达式语句' };
    case 'ReturnStmt':
      return { text: 'return', kind: '返回' };
    case 'IfStmt':
      return { text: 'if', kind: n.elseBranch ? '分支 + else' : '分支' };
    case 'WhileStmt':
      return { text: 'while', kind: '循环' };
    case 'BlockStmt':
      return { text: '{ }', kind: `${n.statements.length} 条语句` };
    case 'FnDecl':
      return { text: `${n.name}()`, kind: '函数' };
    case 'Param':
      return { text: `${n.byRef ? 'ref ' : ''}int ${n.name}`, kind: '形参' };
    case 'EmptyStmt':
      return { text: ';', kind: '空语句' };
    case 'Program':
      return { text: '程序', kind: '根' };
  }
}

/** The statement-level node the stage should show for the current selection. */
export function focusRootFor(compiled: CompileResult, source: string, primaryNodeId: string | null, fallbackLine: number): AstNode | null {
  if (!compiled.ast) return null;
  const parents = parentMap(compiled);
  let node: AstNode | null = primaryNodeId ? findAstNodeById(compiled.ast, primaryNodeId) : null;
  if (!node) node = primaryNodeForLine(compiled, source, fallbackLine);
  if (!node) {
    const main = compiled.ast.declarations.find((d) => d.kind === 'FnDecl' && d.name === 'main');
    node = main && main.kind === 'FnDecl' ? (main.body.statements[0] ?? main) : null;
  }
  while (node && EXPR.has(node.kind)) {
    const p = parents.get(node.nodeId);
    if (!p) break;
    node = p;
  }
  return node;
}

function asmTextLines(assembly: string): string[] {
  return assembly.split('\n');
}

function isInstructionLine(text: string): boolean {
  const t = text.trim();
  return t.length > 0 && !t.startsWith(';') && !t.startsWith('.');
}

export function buildPipelineLayout(compiled: CompileResult, root: AstNode | null, opts: { readonly treeTop?: number; readonly treeX?: readonly [number, number]; readonly storeLine?: number } = {}): PipelineLayout {
  if (!root) return { root: null, nodes: [], tokens: [], asm: [], asmHidden: 0, beams: [], maxDepth: 0 };

  // Breadth-first cut: keep the shallow part of big statements (loops, functions).
  const kept = new Set<string>([root.nodeId]);
  let frontier: AstNode[] = [root];
  for (let d = 0; d < MAX_DEPTH && frontier.length > 0; d += 1) {
    const next: AstNode[] = [];
    for (const n of frontier) {
      for (const c of getAstChildren(n)) {
        if (kept.size >= MAX_NODES) break;
        kept.add(c.nodeId);
        next.push(c);
      }
    }
    frontier = next;
  }

  // Tidy tree: leaves take consecutive slots, parents sit over their children.
  const slots = new Map<string, number>();
  const depthOf = new Map<string, number>();
  const hiddenOf = new Map<string, number>();
  const parentOf = new Map<string, string | null>();
  let leaf = 0;
  let maxDepth = 0;
  const visit = (n: AstNode, depth: number, parent: string | null): number => {
    depthOf.set(n.nodeId, depth);
    parentOf.set(n.nodeId, parent);
    maxDepth = Math.max(maxDepth, depth);
    const kids = getAstChildren(n).filter((c) => kept.has(c.nodeId));
    hiddenOf.set(n.nodeId, getAstChildren(n).length - kids.length);
    if (kids.length === 0) {
      const x = leaf;
      leaf += 1;
      slots.set(n.nodeId, x);
      return x;
    }
    const xs = kids.map((c) => visit(c, depth + 1, n.nodeId));
    const x = (xs[0] + xs[xs.length - 1]) / 2;
    slots.set(n.nodeId, x);
    return x;
  };
  visit(root, 0, null);

  const tx = opts.treeX ?? TREE_X;
  const width = tx[1] - tx[0];
  const span = Math.max(1, leaf - 1);
  const dx = Math.min(0.95, width / span);
  const x0 = (tx[0] + tx[1]) / 2 - (dx * (leaf - 1)) / 2;
  const dy = Math.min(1.25, ((opts.treeTop ?? TREE_TOP_Y) - TREE_BASE_Y) / Math.max(1, maxDepth));
  const nodes: TreeNodeView[] = [];
  const posOf = new Map<string, V3>();
  const order: AstNode[] = [];
  const collect = (n: AstNode) => {
    order.push(n);
    getAstChildren(n).filter((c) => kept.has(c.nodeId)).forEach(collect);
  };
  collect(root);
  for (const n of order) {
    const depth = depthOf.get(n.nodeId) ?? 0;
    const pos: V3 = [x0 + (slots.get(n.nodeId) ?? 0) * dx, TREE_BASE_Y + (maxDepth - depth) * dy, 0];
    posOf.set(n.nodeId, pos);
    const cap = nodeCaption(n);
    nodes.push({ node: n, depth, position: pos, parentId: parentOf.get(n.nodeId) ?? null, hidden: hiddenOf.get(n.nodeId) ?? 0, text: cap.text, kind: cap.kind });
  }

  // Token belt: the tokens cut from this statement's source text.
  const toks = compiled.tokens.filter((t) => t.span.start >= root.span.start && t.span.end <= root.span.end).slice(0, MAX_TOKENS);
  const bw = BELT_X[1] - BELT_X[0];
  const tdx = toks.length > 1 ? Math.min(0.52, bw / (toks.length - 1)) : 0;
  const tx0 = (BELT_X[0] + BELT_X[1]) / 2 - (tdx * (toks.length - 1)) / 2;
  const tokens = toks.map((token, i) => ({ token, position: [tx0 + i * tdx, 0.22, BELT_Z] as V3 }));

  // Assembly column: the instructions this statement compiled to.
  const entry = findSourceMapForAstNode(compiled.sourceMap, root.nodeId);
  const all = asmTextLines(compiled.assembly);
  const lines: number[] = [];
  if (entry) for (let l = entry.asmStartLine; l <= entry.asmEndLine; l += 1) if (isInstructionLine(all[l - 1] ?? '')) lines.push(l);
  // A pixel() call has more than 12 instructions. Keep the real store visible on selection.
  const storeRow = opts.storeLine ? lines.indexOf(opts.storeLine) : -1;
  const start = Math.max(0, storeRow - MAX_ASM + 1);
  const shown = lines.slice(start, start + MAX_ASM);
  // The column stands on the CPU: the last shown instruction sits just above it (one slot
  // lower when a "more" marker is needed), earlier instructions stack upward.
  const bottom = CPU_POS[1] + 0.9 + (lines.length > shown.length ? ASM_STEP : 0);
  const asm = shown.map((line, i) => ({
    line,
    text: (all[line - 1] ?? '').replace(/;.*$/, '').replace(/__mc_/g, '').trim(),
    position: [ASM_X, bottom + (shown.length - 1 - i) * ASM_STEP, ASM_Z] as V3,
  }));
  const rowOf = new Map(asm.map((a, i) => [a.line, i]));

  const beams: PipelineLayout['beams'][number][] = [];
  for (const n of nodes) {
    if (n.node.nodeId === root.nodeId && nodes.length > 1) continue;
    const e = findSourceMapForAstNode(compiled.sourceMap, n.node.nodeId);
    if (!e) continue;
    const rows = asm.filter((a) => a.line >= e.asmStartLine && a.line <= e.asmEndLine).map((a) => rowOf.get(a.line)!);
    if (rows.length === 0) continue;
    const store = opts.storeLine && rows.includes(storeRow - start) ? asm[storeRow - start] : null;
    const mid = store ? store.position[1] : (asm[Math.min(...rows)].position[1] + asm[Math.max(...rows)].position[1]) / 2;
    beams.push({
      nodeId: n.node.nodeId,
      from: n.position,
      to: [ASM_X - ASM_W / 2, mid, ASM_Z],
      lines: [e.asmStartLine, e.asmEndLine],
    });
  }

  return { root, nodes, tokens, asm, asmHidden: lines.length - shown.length, beams, maxDepth };
}
