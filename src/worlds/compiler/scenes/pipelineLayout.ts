import type { Token } from '../engine/lexer.ts';
import type { AstNode } from '../engine/parser.ts';
import { findAstNodeById, findSourceMapForAstNode, getAstChildren, type CompileResult } from '../engine/pipeline.ts';
import { parentMap, primaryNodeForLine } from '../levels/compilerRuntime.ts';

/**
 * Pure layout of the composing line (scene units, y up, the visitor looks toward -z):
 *
 *   strips of assembly and copper plates   the syntax tree on its iron stand, root on top
 *          (left, top to bottom)           every leaf hangs right above the word it was read from
 *   ------------------------------ sloping desk ------------------------------
 *   words, and below them the single letters they were tied from; the press; the case of spare type
 */

export type V3 = readonly [number, number, number];

/** The desk leans toward the visitor: `onDesk` turns a point on its top into stage coordinates. */
export const DESK = { y: 1.25, z: 3, tilt: 0.66 } as const;
export function onDesk(x: number, y: number, z: number): V3 {
  const c = Math.cos(DESK.tilt);
  const s = Math.sin(DESK.tilt);
  return [x, DESK.y + y * c - z * s, DESK.z + y * s + z * c];
}

export const WORD_ROW = -1.22;
export const LETTER_ROW = -0.66;
/** The case of loose type on the right of the desk, two rows of six. */
export const SPARES = ['(', ')', '+', '-', '*', '/', '%', 'a', 'b', 'c', '3', '2'];
export const SPARE_CASE = { x: 1.32, z: 1.0 } as const;
const LETTER_W = 0.24;
const WORD_MIN = 0.37;
const WORD_GAP = 0.045;
const ROW_SHIFT = -0.2;
const MAX_ROW = 6.7;

export const TREE_BASE_Y = 3.15;
export const TREE_TOP_Y = 7.55;
export const TREE_X = [-1.0, 3.35] as const;

/** Paper strip with its copper plate beside it. */
export const ASM_X = -2.93;
export const ASM_W = 2.8;
export const ASM_Z = 0;
export const ASM_TOP = 7.62;
export const ASM_STEP = 0.243;
const MAX_NODES = 15;
const MAX_DEPTH = 6;
const MAX_TOKENS = 18;
export const MAX_ASM = 24;

export interface TreeNodeView {
  readonly node: AstNode;
  /** Survives an edit that only moves the node: its caption and which one of its kind it is. */
  readonly key: string;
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
  /** Centre on the desk's word row; `position` is the same place in stage coordinates. */
  readonly x: number;
  readonly width: number;
  readonly position: V3;
}

export interface LetterView {
  readonly char: string;
  readonly x: number;
  readonly width: number;
  readonly offset: number;
}

export interface AsmView {
  readonly line: number;
  readonly text: string;
  readonly hex: string;
  readonly position: V3;
}

export interface PipelineLayout {
  readonly root: AstNode | null;
  readonly nodes: readonly TreeNodeView[];
  readonly tokens: readonly TokenView[];
  readonly asm: readonly AsmView[];
  readonly asmHidden: number;
  /** Which strips each tree node turned into. */
  readonly beams: readonly { readonly nodeId: string; readonly from: V3; readonly to: V3; readonly lines: readonly [number, number] }[];
  readonly maxDepth: number;
}

const EXPR = new Set<AstNode['kind']>(['AssignExpr', 'BinaryExpr', 'UnaryExpr', 'CallExpr', 'IndexExpr', 'IdentExpr', 'IntLiteral']);

const OP_GLYPH: Record<string, string> = { '*': '×', '/': '÷', '-': '−' };
export const glyph = (word: string) => OP_GLYPH[word] ?? word;

/** Short caption for an AST node: what it is, then the syntax kind. */
export function nodeCaption(n: AstNode): { text: string; kind: string } {
  switch (n.kind) {
    case 'BinaryExpr':
      return { text: glyph(n.op), kind: '二元运算' };
    case 'UnaryExpr':
      return { text: n.op === '&' ? '&' : glyph(n.op), kind: n.op === '&' ? '取地址' : '一元运算' };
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

/** When the block at `depth` drops into place while a translation replays: leaves first, the root last. */
export function nodeAppearAt(maxDepth: number, depth: number): number {
  return 1.0 + (maxDepth - depth) * (1.1 / Math.max(1, maxDepth));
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

/** Words side by side, wide enough for their letters; a long line shrinks to fit the desk. */
export function layWords(tokens: readonly Token[]): TokenView[] {
  const widths = tokens.map((t) => Math.max(WORD_MIN, t.value.length * LETTER_W));
  const total = widths.reduce((a, b) => a + b, 0) + WORD_GAP * Math.max(0, tokens.length - 1);
  const k = Math.min(1, MAX_ROW / Math.max(total, 0.1));
  let x = (-total * k) / 2 + ROW_SHIFT;
  return tokens.map((token, i) => {
    const width = widths[i] * k;
    const at = x + width / 2;
    x += width + WORD_GAP * k;
    return { token, x: at, width, position: onDesk(at, 0.16, WORD_ROW) };
  });
}

/** The single letters each word was tied from, under their word. */
export function layLetters(words: readonly TokenView[]): LetterView[] {
  return words.flatMap(({ token, x, width }) => {
    const n = token.value.length;
    const w = width / n;
    return [...token.value].map((char, i) => ({ char, x: x - width / 2 + (i + 0.5) * w, width: w, offset: token.span.start + i }));
  });
}

const isInstruction = (text: string) => {
  const t = text.trim();
  return t.length > 0 && !t.startsWith(';') && !t.startsWith('.') && !t.endsWith(':');
};

/** `LDR R0, [FP - 1] ; read a` as it is set on a strip: no remark, no loose space. */
export const stripText = (line: string) => line.replace(/;.*$/, '').replace(/__mc_/g, '').trim().replace(/,\s+/g, ',').replace(/\[\s*(\w+)\s*([+-])\s*(\w+)\s*\]/g, '[$1$2$3]');

export function buildPipelineLayout(compiled: CompileResult, root: AstNode | null, opts: { readonly storeLine?: number } = {}): PipelineLayout {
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
  const kidsOf = (n: AstNode) => getAstChildren(n).filter((c) => kept.has(c.nodeId));

  // The first line of the statement lies on the desk.
  const toks = compiled.tokens.filter((t) => t.span.start >= root.span.start && t.span.end <= root.span.end && t.span.line === root.span.line).slice(0, MAX_TOKENS);
  const tokens = layWords(toks);

  // Leaves hang over their own word; when some have none on the desk, they are spread evenly instead.
  const leaves: AstNode[] = [];
  const order: AstNode[] = [];
  const depthOf = new Map<string, number>();
  const parentOf = new Map<string, string | null>();
  let maxDepth = 0;
  const visit = (n: AstNode, depth: number, parent: string | null) => {
    order.push(n);
    depthOf.set(n.nodeId, depth);
    parentOf.set(n.nodeId, parent);
    maxDepth = Math.max(maxDepth, depth);
    const kids = kidsOf(n);
    if (!kids.length) leaves.push(n);
    kids.forEach((c) => visit(c, depth + 1, n.nodeId));
  };
  visit(root, 0, null);
  const wordX = leaves.map((l) => tokens.find((t) => t.token.span.start >= l.span.start && t.token.span.end <= l.span.end)?.x);
  const own = wordX.every((x, i) => x !== undefined && x > TREE_X[0] - 0.5 && x < TREE_X[1] + 0.3 && (i === 0 || x - wordX[i - 1]! > 0.5));
  const gap = Math.min(0.95, (TREE_X[1] - TREE_X[0]) / Math.max(1, leaves.length - 1));
  const mid = (TREE_X[0] + TREE_X[1]) / 2;
  const at = new Map<string, number>();
  const place = (n: AstNode): number => {
    const kids = kidsOf(n);
    const i = leaves.indexOf(n);
    const xs = kids.map(place);
    const x = kids.length ? (xs[0] + xs[xs.length - 1]) / 2 : own ? wordX[i]! : mid + (i - (leaves.length - 1) / 2) * gap;
    at.set(n.nodeId, x);
    return x;
  };
  const top = place(root);
  // `int r2 =` stands to the left of what it is given, and leaves the corner to what was brought along
  if (kidsOf(root).length === 1) at.set(root.nodeId, Math.max(TREE_X[0], top - 0.75));

  const dy = Math.min(1.16, (TREE_TOP_Y - TREE_BASE_Y) / Math.max(1, maxDepth));
  const seen = new Map<string, number>();
  const nodes = order.map((n): TreeNodeView => {
    const depth = depthOf.get(n.nodeId)!;
    const cap = nodeCaption(n);
    const nth = seen.get(cap.text) ?? 0;
    seen.set(cap.text, nth + 1);
    return {
      node: n, key: `${cap.text}#${nth}`, depth, position: [at.get(n.nodeId)!, TREE_BASE_Y + (maxDepth - depth) * dy, 0],
      parentId: parentOf.get(n.nodeId) ?? null, hidden: getAstChildren(n).length - kidsOf(n).length, text: cap.text, kind: cap.kind,
    };
  });

  // The instructions this statement compiled to, with the words the assembler made of them.
  const entry = findSourceMapForAstNode(compiled.sourceMap, root.nodeId);
  const all = compiled.assembly.split('\n');
  const lines: number[] = [];
  if (entry) for (let l = entry.asmStartLine; l <= entry.asmEndLine; l += 1) if (isInstruction(all[l - 1] ?? '')) lines.push(l);
  // A loop has more instructions than the rack has rows. Keep the wanted one in the window.
  const wanted = opts.storeLine ? lines.indexOf(opts.storeLine) : -1;
  const start = Math.max(0, Math.min(wanted - (MAX_ASM >> 1), lines.length - MAX_ASM));
  const shown = lines.slice(start, start + MAX_ASM);
  const wordAt = new Map(compiled.assembled?.instructions.map((i) => [i.line, i.word]));
  const asm = shown.map((line, i): AsmView => ({
    line,
    text: stripText(all[line - 1] ?? ''),
    hex: (wordAt.get(line) ?? 0).toString(16).toUpperCase().padStart(8, '0'),
    position: [ASM_X, ASM_TOP - i * ASM_STEP, ASM_Z],
  }));

  const beams = nodes.flatMap((n) => {
    if (n.node.nodeId === root.nodeId && nodes.length > 1) return [];
    const e = findSourceMapForAstNode(compiled.sourceMap, n.node.nodeId);
    const rows = e ? asm.filter((a) => a.line >= e.asmStartLine && a.line <= e.asmEndLine) : [];
    if (!e || !rows.length) return [];
    const y = (rows[0].position[1] + rows[rows.length - 1].position[1]) / 2;
    return [{ nodeId: n.node.nodeId, from: n.position, to: [ASM_X + ASM_W / 2, y, ASM_Z] as V3, lines: [e.asmStartLine, e.asmEndLine] as const }];
  });

  return { root, nodes, tokens, asm, asmHidden: lines.length - shown.length, beams, maxDepth };
}
