import type { TreeNode } from '../../../platform/relics.ts';
import type { AstNode } from '../engine/parser.ts';
import { prettySymbol, type ParseTree } from '../engine/grammar.ts';
import { compileMiniC, walkAst } from '../engine/pipeline.ts';
import { toI16 } from '../../cpu/engine/isa.ts';
import { replay } from './execution.ts';
import { plainTree } from './relics.ts';

/**
 * One tree is not yet the right tree. The rules of the course let the right-hand part of a sentence
 * join up first, so 12 − 3 + 2 comes to 7. Here the same sentence goes to the compiler of C01 and
 * runs on the real machine, and the two results stand side by side.
 */

/** The numbers the three variables stand for. With these, a different order gives a different result. */
export const VARIABLES: Readonly<Record<string, number>> = { x: 12, y: 3, z: 2 };

const apply = (op: string, a: number, b: number) => (op === '+' ? a + b : op === '-' ? a - b : op === '*' ? a * b : a / b);

/** Works a parse tree out from the leaves up. Division is exact, so nothing hides behind rounding. */
export function treeValue(t: ParseTree): number | null {
  if (t.productionId === null) return VARIABLES[t.symbol] ?? null;
  if (t.children.length === 1) return treeValue(t.children[0]);
  const [left, op, right] = t.children;
  const b = treeValue(right);
  if (op.symbol === '=') return b;
  const a = treeValue(left);
  return a === null || b === null ? null : apply(op.symbol, a, b);
}
/** At most two decimals: 1.5, 0.67, −7. */
export const plainNumber = (v: number | null) => (v === null ? '?' : String(Math.round(v * 100) / 100).replace('-', '−'));

/** Only the sums of a parse tree, without the names of its rules: the shape a compiler keeps. */
export function sumsOf(t: ParseTree): TreeNode {
  if (t.productionId === null) return { op: t.symbol, kids: [] };
  if (t.children.length === 1) return sumsOf(t.children[0]);
  const [left, op, right] = t.children;
  return op.symbol === '=' ? sumsOf(right) : { op: op.symbol, kids: [sumsOf(left), sumsOf(right)] };
}

const ranks: Record<string, number> = { '+': 1, '-': 1, '*': 2, '/': 2 };
/** The sentence with a bracket wherever the tree binds something the eye would have to guess: x − (y + z). */
export function bracketed(t: TreeNode): string {
  if (!t.kids.length) return t.op;
  const part = (k: TreeNode) => (k.kids.length && ranks[k.op] <= ranks[t.op] ? `(${bracketed(k)})` : bracketed(k));
  return `${part(t.kids[0])} ${prettySymbol(t.op)} ${part(t.kids[1])}`;
}

export interface Working {
  readonly value: number;
  /** One sum after another, in the order they are done: 3 + 2 = 5, then 12 − 5 = 7. */
  readonly steps: readonly string[];
}
/** `whole`: division as the machine does it, the part behind the point thrown away. */
export function working(t: TreeNode, whole: boolean): Working {
  if (!t.kids.length) return { value: VARIABLES[t.op], steps: [] };
  const [a, b] = t.kids.map((k) => working(k, whole));
  const exact = apply(t.op, a.value, b.value);
  const value = whole ? Math.trunc(exact) : exact;
  return { value, steps: [...a.steps, ...b.steps, `${plainNumber(a.value)} ${prettySymbol(t.op)} ${plainNumber(b.value)} = ${plainNumber(value)}`] };
}

export interface Crosscheck {
  readonly mine: { readonly tree: TreeNode; readonly value: number };
  /** The tree the compiler built, and what its program printed. */
  readonly compiler: { readonly tree: TreeNode; readonly value: number };
  /** `order`: the two trees really work out differently. `whole`, `narrow`: only division or sixteen bits get in the way. */
  readonly verdict: 'agree' | 'order' | 'whole' | 'narrow';
}

const same = (a: number, b: number) => Math.abs(a - b) < 1e-9;

export function crosscheck(tree: ParseTree, tokens: readonly string[]): Crosscheck | null {
  const mine = sumsOf(tree);
  const sentence = tokens.slice(tokens.indexOf('=') + 1).join(' ');
  const given = Object.entries(VARIABLES).map(([k, v]) => `  int ${k} = ${v};\n`).join('');
  const compiled = compileMiniC(`int main() {\n${given}  int answer = ${sentence};\n  out(answer);\n  return 0;\n}\n`);
  if (!compiled.ok || !compiled.ast) return null;
  let init: AstNode | null = null;
  walkAst(compiled.ast, (n) => {
    if (n.kind === 'VarDeclStmt' && n.name === 'answer') init = n.init;
  });
  const printed = replay(compiled, [], () => undefined)?.outNum[0];
  if (!init || printed === undefined) return null;
  const theirs = plainTree(init);
  const value = toI16(printed);
  const own = working(mine, false).value;
  const verdict = same(value, own) ? 'agree' : !same(working(theirs, false).value, own) ? 'order' : working(theirs, true).value === value ? 'whole' : 'narrow';
  return { mine: { tree: mine, value: own }, compiler: { tree: theirs, value }, verdict };
}
