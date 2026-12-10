/**
 * Turing machine simulator (Brookshear §12.2, course Ch11 p15–17).
 *
 * The tape is unbounded in both directions. A configuration stores the written stretch as
 * `cells` starting at absolute position `left`; everything outside it is the blank symbol.
 * Positions are absolute integers so a scene can keep cells in place while the head moves.
 */

export const BLANK = '_';
/** A rule whose `read` is ANY matches whatever symbol is under the head (the book's "Ignored"). */
export const ANY = '?';
export const DEFAULT_STEP_LIMIT = 500;

export type Move = 'L' | 'R' | 'N';

export interface TmRule {
  readonly state: string;
  readonly read: string;
  readonly write: string;
  readonly move: Move;
  readonly next: string;
}

export interface TmMachine {
  readonly start: string;
  /** Entering any of these states stops the machine. */
  readonly halt: readonly string[];
  /** Tape alphabet; must contain BLANK. */
  readonly alphabet: readonly string[];
  readonly rules: readonly TmRule[];
}

export interface Tape {
  /** Absolute position of `cells[0]`. */
  readonly left: number;
  readonly cells: readonly string[];
}

export interface TmFrame {
  readonly state: string;
  readonly head: number;
  readonly tape: Tape;
  /** Index into `machine.rules` of the rule fired from this frame, or null on the last frame. */
  readonly rule: number | null;
}

export type TmStop = 'halt' | 'stuck' | 'limit';

export interface TmRun {
  /** frames[0] is the start; frames[k] is the configuration after k steps. */
  readonly frames: readonly TmFrame[];
  readonly stop: TmStop;
  readonly steps: number;
  readonly final: TmFrame;
}

export function readAt(tape: Tape, pos: number): string {
  const i = pos - tape.left;
  return i >= 0 && i < tape.cells.length ? tape.cells[i] : BLANK;
}

/** Writes one symbol, growing the stored stretch with blanks when needed. */
export function writeAt(tape: Tape, pos: number, sym: string): Tape {
  let { left } = tape;
  const cells = [...tape.cells];
  if (cells.length === 0) {
    return { left: pos, cells: [sym] };
  }
  while (pos < left) {
    cells.unshift(BLANK);
    left -= 1;
  }
  while (pos >= left + cells.length) cells.push(BLANK);
  cells[pos - left] = sym;
  return { left, cells };
}

/** Parses a tape written as a string, e.g. "*101*"; `_` (or a space) stands for blank. */
export function tapeFromString(text: string, left = 0): Tape {
  return { left, cells: [...text].map((c) => (c === ' ' ? BLANK : c)) };
}

/** The tape with leading/trailing blanks removed, as a string ("" for an all-blank tape). */
export function tapeToString(tape: Tape): string {
  return tape.cells.join('').replace(/^_+|_+$/g, '');
}

/** Finds the rule for (state, symbol): an exact match wins over an ANY rule. */
export function findRule(machine: TmMachine, state: string, sym: string): number | null {
  let wildcard: number | null = null;
  for (let i = 0; i < machine.rules.length; i += 1) {
    const r = machine.rules[i];
    if (r.state !== state) continue;
    if (r.read === sym) return i;
    if (r.read === ANY && wildcard === null) wildcard = i;
  }
  return wildcard;
}

/** Executes one step from a frame. Returns null when the machine has stopped (halt or stuck). */
export function stepFrame(machine: TmMachine, frame: TmFrame): { next: TmFrame; rule: number } | null {
  if (machine.halt.includes(frame.state)) return null;
  const rule = findRule(machine, frame.state, readAt(frame.tape, frame.head));
  if (rule === null) return null;
  const r = machine.rules[rule];
  const tape = writeAt(frame.tape, frame.head, r.write);
  const head = frame.head + (r.move === 'L' ? -1 : r.move === 'R' ? 1 : 0);
  return { next: { state: r.next, head, tape, rule: null }, rule };
}

/** Runs the machine from `tape` with the head at absolute position `head`, recording every frame. */
export function runTm(machine: TmMachine, tape: Tape, head: number, limit = DEFAULT_STEP_LIMIT): TmRun {
  const frames: TmFrame[] = [];
  let cur: TmFrame = { state: machine.start, head, tape, rule: null };
  let stop: TmStop = 'limit';
  for (let k = 0; ; k += 1) {
    if (machine.halt.includes(cur.state)) {
      stop = 'halt';
      break;
    }
    if (k >= limit) break;
    const s = stepFrame(machine, cur);
    if (!s) {
      stop = 'stuck';
      break;
    }
    frames.push({ ...cur, rule: s.rule });
    cur = s.next;
  }
  frames.push(cur);
  return { frames, stop, steps: frames.length - 1, final: cur };
}

export interface TmIssue {
  readonly rule: number | null;
  readonly message: string;
}

/** Static checks: unknown symbols, duplicate (state, read) pairs, rules leaving a halt state. */
export function validateMachine(machine: TmMachine): TmIssue[] {
  const issues: TmIssue[] = [];
  if (!machine.alphabet.includes(BLANK)) issues.push({ rule: null, message: '字母表里缺少空白符' });
  const seen = new Map<string, number>();
  machine.rules.forEach((r, i) => {
    if (r.read !== ANY && !machine.alphabet.includes(r.read)) issues.push({ rule: i, message: `第 ${i + 1} 条规则读的「${r.read}」不在字母表里` });
    if (!machine.alphabet.includes(r.write)) issues.push({ rule: i, message: `第 ${i + 1} 条规则写的「${r.write}」不在字母表里` });
    if (machine.halt.includes(r.state)) issues.push({ rule: i, message: `${r.state} 是停机状态，不该再有规则` });
    const key = `${r.state}\u0000${r.read}`;
    const prev = seen.get(key);
    if (prev !== undefined) issues.push({ rule: i, message: `${r.state} 读到「${r.read}」有两条规则（第 ${prev + 1}、${i + 1} 条），机器不知道选哪条` });
    else seen.set(key, i);
  });
  return issues;
}

/**
 * Brookshear Figure 12.3: increments the binary number to the left of the head. The head starts
 * on the `*` that marks the right end of the number.
 */
export const ADD_ONE_MACHINE: TmMachine = {
  start: 'START',
  halt: ['HALT'],
  alphabet: ['0', '1', '*', BLANK],
  rules: [
    { state: 'START', read: '*', write: '*', move: 'L', next: 'ADD' },
    { state: 'ADD', read: '0', write: '1', move: 'R', next: 'RETURN' },
    { state: 'ADD', read: '1', write: '0', move: 'L', next: 'CARRY' },
    { state: 'ADD', read: '*', write: '*', move: 'R', next: 'HALT' },
    { state: 'CARRY', read: '0', write: '1', move: 'R', next: 'RETURN' },
    { state: 'CARRY', read: '1', write: '0', move: 'L', next: 'CARRY' },
    { state: 'CARRY', read: '*', write: '1', move: 'L', next: 'OVERFLOW' },
    { state: 'OVERFLOW', read: ANY, write: '*', move: 'R', next: 'RETURN' },
    { state: 'RETURN', read: '0', write: '0', move: 'R', next: 'RETURN' },
    { state: 'RETURN', read: '1', write: '1', move: 'R', next: 'RETURN' },
    { state: 'RETURN', read: '*', write: '*', move: 'N', next: 'HALT' },
  ],
};

/** Position of the right-end `*` of a tape written as "*bits*" from position 0. */
export function rightStar(text: string): number {
  return text.lastIndexOf('*');
}
