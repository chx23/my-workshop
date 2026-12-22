import { STARTER_SOURCE } from './programRuntime.ts';

/** Instruction cards for the bench: everything the countdown needs, and a few it does not. */
export const CARDS: readonly string[] = ['LOAD 240', 'STORE 242', 'MOVI B, 1', 'loop: OUT', 'JZ done', 'SUB', 'JMP loop', 'done: HLT', 'OUT', 'ADD', 'MOVI A, 0', 'HLT'];

export interface CodeLine {
  /** Row in the source text, from 0. */
  readonly row: number;
  readonly text: string;
}

/** Lines of the source that hold an instruction. */
export function codeLines(source: string): CodeLine[] {
  return source
    .split(/\r\n|\n|\r/)
    .map((t, row) => ({ row, text: t.split(';')[0].trim() }))
    .filter((l) => l.text && !/^[A-Za-z_]\w*\s*:$/.test(l.text));
}

/** Slips a card in after the given instruction (−1: before the first). The untouched starter is cleared away first. */
export function insertCard(source: string, after: number, card: string): string {
  if (source === STARTER_SOURCE) return `${card}\n`;
  const lines = source.replace(/\s+$/, '').split(/\r\n|\n|\r/);
  const code = codeLines(source);
  const at = code.length === 0 ? lines.length : after < 0 ? code[0].row : code[Math.min(after, code.length - 1)].row + 1;
  lines.splice(at, 0, card);
  return `${lines.filter((l, i) => l || i > 0).join('\n')}\n`;
}

export function tearOut(source: string, index: number): string {
  const line = codeLines(source)[index];
  if (!line) return source;
  const lines = source.split(/\r\n|\n|\r/);
  lines.splice(line.row, 1);
  return lines.join('\n');
}
