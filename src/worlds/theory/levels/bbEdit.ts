import type { BbOp } from '../engine/barebones.ts';

/**
 * Editing a Bare Bones program plate by plate. The text stays the single source of truth: an edit
 * takes the parsed statements, changes the list and prints it again.
 */

export type BbKind = 'clear' | 'incr' | 'decr' | 'while';
export const BB_KINDS: readonly BbKind[] = ['incr', 'decr', 'clear', 'while'];

export interface BbLine {
  readonly kind: BbKind | 'end';
  readonly name: string;
}

export function linesOf(ops: readonly BbOp[]): BbLine[] {
  return ops.map((o) => ({ kind: o.kind, name: o.kind === 'end' ? '' : o.name }));
}

/** Nesting depth of every line; an `end` stands level with its `while`. */
export function depths(lines: readonly BbLine[]): number[] {
  let d = 0;
  return lines.map((l) => {
    if (l.kind === 'end') return (d = Math.max(0, d - 1));
    return l.kind === 'while' ? d++ : d;
  });
}

/** Index of the partner of a `while` or an `end`; the line itself for anything else. */
export function partner(lines: readonly BbLine[], i: number): number {
  const dir = lines[i]?.kind === 'while' ? 1 : lines[i]?.kind === 'end' ? -1 : 0;
  if (dir === 0) return i;
  let open = 0;
  for (let k = i; k >= 0 && k < lines.length; k += dir) {
    if (lines[k].kind === 'while') open += dir;
    if (lines[k].kind === 'end') open -= dir;
    if (open === 0) return k;
  }
  return i;
}

/** Adds a line behind `at` (−1: in front of everything). A loop comes with its end. */
export function insertAfter(lines: readonly BbLine[], at: number, kind: BbKind, name: string): BbLine[] {
  const add: BbLine[] = kind === 'while' ? [{ kind, name }, { kind: 'end', name: '' }] : [{ kind, name }];
  return [...lines.slice(0, at + 1), ...add, ...lines.slice(at + 1)];
}

/** Takes a line out. Removing one end of a loop removes the other too, and keeps what is inside. */
export function removeLine(lines: readonly BbLine[], i: number): BbLine[] {
  const j = partner(lines, i);
  return lines.filter((_, k) => k !== i && k !== j);
}

/** Leading comment lines, kept when a program is printed again. */
export function headerOf(source: string): string {
  const out: string[] = [];
  for (const line of source.split(/\r?\n/)) {
    if (!/^\s*(\/\/|#)/.test(line)) break;
    out.push(line);
  }
  return out.length ? `${out.join('\n')}\n` : '';
}

export function printLines(header: string, lines: readonly BbLine[]): string {
  const depth = depths(lines);
  return header + lines.map((l, i) => `${'  '.repeat(depth[i])}${l.kind === 'while' ? `while ${l.name} not 0 do` : l.kind === 'end' ? 'end' : `${l.kind} ${l.name}`};\n`).join('');
}
