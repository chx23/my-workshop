import type { Token } from '../engine/lexer.ts';
import type { AstNode, FnDeclNode, ProgramNode, StmtNode } from '../engine/parser.ts';
import { walkAst } from '../engine/pipeline.ts';

/**
 * Editing by moving type. Every helper takes the source text and returns the new one, so a block
 * dropped on the stage and a key pressed in the editor end in the very same `edit` action.
 */

const CLOSERS = new Set([')', ']', ';', ',']);
const startsOperand = (prev: string | undefined) => prev === undefined || /^(?:[-+*/%<>=!&|]+|\(|\[|,|return)$/.test(prev);

/** Joins words the way a tidy programmer types them. */
export function setWords(words: readonly string[]): string {
  let out = '';
  words.forEach((w, i) => {
    const p = words[i - 1];
    const unary = (p === '-' || p === '&' || p === '!') && startsOperand(words[i - 2]);
    const call = w === '(' && /^\w+$/.test(p ?? '') && !/^(?:if|while|return)$/.test(p!);
    const tight = i === 0 || CLOSERS.has(w) || p === '(' || p === '[' || w === '[' || unary || call;
    out += tight ? w : ` ${w}`;
  });
  return out;
}

/** Sets a whole line anew from its words; remarks behind it stay. */
export function resetLine(source: string, line: readonly Token[], words: readonly string[]): string {
  return source.slice(0, line[0].span.start) + setWords(words) + source.slice(line[line.length - 1].span.end);
}

/** Puts one word before token `at` of the line (`at === line.length`: at its end). */
export function insertWord(source: string, line: readonly Token[], at: number, word: string): string {
  if (!line.length) return source;
  const words = line.map((t) => t.value);
  words.splice(at, 0, word);
  return resetLine(source, line, words);
}

export function removeWord(source: string, line: readonly Token[], at: number): string {
  if (line.length < 2 || !line[at]) return source;
  return resetLine(source, line, line.filter((_, i) => i !== at).map((t) => t.value));
}

/** A place where a whole statement fits: before statement `index` of a block, or at its end. */
export interface Gap {
  /** `path` of the block, then the index: `main/3`, `main/2.body/0`. */
  readonly id: string;
  readonly block: string;
  readonly index: number;
  readonly offset: number;
  readonly indent: string;
  /** The block is written on one line, so new text goes in without a line of its own. */
  readonly inline: boolean;
}

export function mainOf(ast: ProgramNode | null): FnDeclNode | null {
  return functionOf(ast, 'main');
}
export function functionOf(ast: ProgramNode | null, name: string): FnDeclNode | null {
  const f = ast?.declarations.find((d) => d.kind === 'FnDecl' && d.name === name);
  return f?.kind === 'FnDecl' ? f : null;
}

const lineStart = (s: string, i: number) => s.lastIndexOf('\n', i - 1) + 1;
const blank = (s: string) => /^\s*$/.test(s);

/** Every gap of a function body, outer blocks first. Behind a `return` nothing would ever run, so there is none. */
export function gapsOf(source: string, fn: FnDeclNode | null): Gap[] {
  const out: Gap[] = [];
  const visit = (block: StmtNode, path: string) => {
    if (block.kind !== 'BlockStmt') return;
    const close = block.span.end - 1;
    const outer = /^\s*/.exec(source.slice(lineStart(source, block.span.start)))![0];
    const first = block.statements[0];
    const firstLine = first ? source.slice(lineStart(source, first.span.start), first.span.start) : '';
    const indent = first && blank(firstLine) ? firstLine : `${outer.replace(/\n/g, '')}  `;
    const last = block.statements[block.statements.length - 1];
    const stops = [...block.statements.map((s) => s.span.start), ...(last?.kind === 'ReturnStmt' ? [] : [close])];
    stops.forEach((at, index) => {
      const from = lineStart(source, at);
      const inline = !blank(source.slice(from, at));
      out.push({ id: `${path}/${index}`, block: path, index, offset: inline ? at : from, indent, inline });
    });
    block.statements.forEach((s, i) => {
      if (s.kind === 'WhileStmt') visit(s.body, `${path}/${i}.body`);
      if (s.kind === 'IfStmt') {
        visit(s.thenBranch, `${path}/${i}.then`);
        if (s.elseBranch) visit(s.elseBranch, `${path}/${i}.else`);
      }
    });
  };
  if (fn) visit(fn.body, fn.name);
  return out;
}

export function insertSnippet(source: string, gap: Gap, snippet: string): string {
  const lines = snippet.split('\n');
  const text = gap.inline ? `${lines.map((l) => l.trim()).join(' ')} ` : lines.map((l) => `${gap.indent}${l}\n`).join('');
  return source.slice(0, gap.offset) + text + source.slice(gap.offset);
}

/** Takes a statement out together with the line it stood on. */
export function removeSpan(source: string, span: { readonly start: number; readonly end: number }): string {
  const from = lineStart(source, span.start);
  const nl = source.indexOf('\n', span.end);
  const to = nl < 0 ? source.length : nl + 1;
  const alone = blank(source.slice(from, span.start)) && /^\s*(?:\/\/.*)?$/.test(source.slice(span.end, nl < 0 ? undefined : nl));
  return alone ? source.slice(0, from) + source.slice(to) : source.slice(0, span.start) + source.slice(span.end).replace(/^ /, '');
}

export function replaceSpan(source: string, span: { readonly start: number; readonly end: number }, text: string): string {
  return source.slice(0, span.start) + text + source.slice(span.end);
}

/** Switches one parameter between a copy and a reference, in the header and at every call. */
export function setParamMode(source: string, ast: ProgramNode | null, name: string, index: number, byRef: boolean): string {
  const fn = functionOf(ast, name);
  const param = fn?.params[index];
  if (!ast || !param) return source;
  const cuts: { start: number; end: number; text: string }[] = [{ ...param.span, text: `${byRef ? 'ref ' : ''}int ${param.name}` }];
  walkAst(ast, (n: AstNode) => {
    if (n.kind !== 'CallExpr' || n.callee !== name) return;
    const arg = n.args[index];
    if (!arg) return;
    const text = source.slice(arg.span.start, arg.span.end);
    const isRef = arg.kind === 'UnaryExpr' && arg.op === '&';
    if (byRef && (arg.kind === 'IdentExpr' || arg.kind === 'IndexExpr')) cuts.push({ ...arg.span, text: `&${text}` });
    if (!byRef && isRef) cuts.push({ ...arg.span, text: text.replace(/^&\s*/, '') });
  });
  return cuts.sort((a, b) => b.start - a.start).reduce((s, c) => replaceSpan(s, c, c.text), source);
}
