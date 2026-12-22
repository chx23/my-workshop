/**
 * Halting problem demonstrator (Brookshear §12.4, course Ch11 p22–40).
 *
 * Programs are data: each is a Bare Bones text whose encoding (ASCII codes of its characters
 * written one after another) is a single huge integer. A program is *self-terminating* when it
 * stops after every variable is initialised to its own encoding.
 *
 * A candidate `halting(Y)` decider looks at a program's text and answers 1 (stops) or 0. Given
 * any decider D, the textbook builds
 *
 *     new_halting:  X = D(Y);  while X not 0 do; end;
 *
 * and runs it on its own encoding. The engine really evaluates D on new_halting's text, then
 * really runs the loop, so every decider in the table is caught out by the engine, not by fiat.
 */
import { BB_DEFAULT_LIMIT, decideTermination, parseBareBones, type BbDecision, type BbProgram } from './barebones.ts';

/** The program's text read as ASCII codes written one after another (course Ch11 p30). */
export function encodeProgram(text: string): bigint {
  let digits = '';
  for (const ch of text) digits += String(ch.codePointAt(0) ?? 0);
  return digits === '' ? 0n : BigInt(digits);
}

/** "77104…（共 312 位）" for display. */
export function shortCode(code: bigint, head = 8): string {
  const s = code.toString();
  return s.length <= head + 2 ? s : `${s.slice(0, head)}…（共 ${s.length} 位）`;
}

export interface ProgramData {
  readonly id: string;
  readonly name: string;
  /** Full text, as the decider sees it. */
  readonly text: string;
  /** Pure Bare Bones part that is executed (for new_halting: everything after the call). */
  readonly body: BbProgram;
  /** new_halting starts with `X = D(Y)`, calling the decider with this id. */
  readonly calls?: string;
}

function bb(text: string): BbProgram {
  const p = parseBareBones(text);
  if (!p.ok) throw new Error(`bad sample program: ${p.errors[0].message}`);
  return p.program;
}

function sample(id: string, name: string, text: string): ProgramData {
  return { id, name, text, body: bb(text) };
}

/** Sample programs; prog1 and prog2 are the slides' examples (Ch11 p31). */
export const SAMPLE_PROGRAMS: readonly ProgramData[] = [
  sample('prog1', 'prog1', 'while X not 0 do;\n  incr Z;\nend;'),
  sample('prog2', 'prog2', 'clear X;\nwhile X not 0 do;\n  incr Z;\nend;'),
  sample('prog3', 'prog3', 'clear Z;\nincr Z;\nwhile Z not 0 do;\n  incr X;\nend;'),
  sample('prog4', 'prog4', 'while X not 0 do;\n  clear X;\nend;'),
];

/** Runs `program` with every one of its variables set to `input` (and X, Y, the call's variables). */
export function runOnInput(program: BbProgram, input: bigint, limit = BB_DEFAULT_LIMIT): BbDecision {
  const init: Record<string, bigint> = { X: input, Y: input };
  for (const v of program.vars) init[v] = input;
  return decideTermination(program, init, limit);
}

/* ---------------- candidate deciders ---------------- */

export interface Decider {
  readonly id: string;
  readonly name: string;
  /** How it decides, in plain words. */
  readonly rule: string;
  /** 1 = "it stops", 0 = "it never stops", with the reason. */
  decide(p: ProgramData): { readonly says: 0 | 1; readonly why: string };
}

export const SIM_BUDGET = 1000;

export const DECIDERS: readonly Decider[] = [
  {
    id: 'optimist',
    name: '乐观派',
    rule: '不管什么程序，一律回答 1：会停。',
    decide: () => ({ says: 1, why: '它对谁都说会停' }),
  },
  {
    id: 'pessimist',
    name: '悲观派',
    rule: '不管什么程序，一律回答 0：不会停。',
    decide: () => ({ says: 0, why: '它对谁都说不停' }),
  },
  {
    id: 'nowhile',
    name: '查循环派',
    rule: '程序里出现 while 就回答 0，否则回答 1。',
    decide: (p) => (p.text.includes('while') ? { says: 0, why: '代码里有 while' } : { says: 1, why: '代码里没有 while' }),
  },
  {
    id: 'simulate',
    name: '试跑派',
    rule: `把程序用它自己的编码试跑 ${SIM_BUDGET} 步，停了回答 1，没停回答 0。`,
    decide: (p) => {
      if (p.calls) {
        // Simulating new_halting means first simulating its call D(Y), which is itself a
        // simulation of up to SIM_BUDGET steps, so the budget runs out on line 1.
        return { says: 0, why: `第一行要先调用试跑派自己，光这一步就要 ${SIM_BUDGET} 步以上，预算用完还没停` };
      }
      const d = runOnInput(p.body, encodeProgram(p.text), SIM_BUDGET);
      return d.verdict === 'halts' ? { says: 1, why: `${d.steps} 步就停了` } : { says: 0, why: `${SIM_BUDGET} 步内没停` };
    },
  },
  {
    id: 'static',
    name: '分析派',
    rule: '找“变量不为 0、循环体又不改它”的 while；找到就回答 0，找不到就当它会停，回答 1。',
    decide: (p) => {
      if (p.calls) return { says: 1, why: 'X 的值要等调用返回才知道，证明不了死循环，就当它会停' };
      const d = runOnInput(p.body, encodeProgram(p.text));
      return d.verdict === 'loops' ? { says: 0, why: d.reason } : { says: 1, why: d.verdict === 'halts' ? d.reason : '证明不了死循环，就当它会停' };
    },
  },
];

export function deciderById(id: string): Decider | undefined {
  return DECIDERS.find((d) => d.id === id);
}

/* ---------------- the diagonal construction ---------------- */

const NEW_HALTING_LOOP = 'while X not 0 do;\nend;';

/** Textbook new_halting built on top of decider D. */
export function buildNewHalting(d: Decider): ProgramData {
  return {
    id: `new_${d.id}`,
    name: `new_halting（基于${d.name}）`,
    text: `X = halting(Y);   // 这里调用的就是${d.name}\n${NEW_HALTING_LOOP}`,
    body: bb(NEW_HALTING_LOOP),
    calls: d.id,
  };
}

/**
 * Runs a program on an input encoding. For new_halting the first line is evaluated by really
 * asking D about the program whose encoding is the input; the loop then runs for real.
 */
export function runProgram(p: ProgramData, input: ProgramData): BbDecision & { readonly x?: 0 | 1 } {
  if (p.calls) {
    const d = deciderById(p.calls);
    if (!d) throw new Error(`unknown decider ${p.calls}`);
    const x = d.decide(input).says;
    return { ...decideTermination(p.body, { X: x }), x };
  }
  return runOnInput(p.body, encodeProgram(input.text));
}

export interface Diagonal {
  readonly decider: Decider;
  readonly program: ProgramData;
  /** What D answers about new_halting run on itself. */
  readonly says: 0 | 1;
  readonly why: string;
  /** What new_halting actually does on itself. */
  readonly actual: BbDecision;
  /** true whenever D's answer disagrees with what really happens. */
  readonly contradiction: boolean;
}

export function diagonalize(d: Decider): Diagonal {
  const program = buildNewHalting(d);
  const { says, why } = d.decide(program);
  const actual = runProgram(program, program);
  const really = actual.verdict === 'halts' ? 1 : actual.verdict === 'loops' ? 0 : null;
  return { decider: d, program, says, why, actual, contradiction: really !== null && really !== says };
}

/** What new_halting does once its judge has answered `x`, whatever judge that was: 1 keeps it turning, 0 lets it stop. */
export function afterAnswer(x: 0 | 1): BbDecision {
  return decideTermination(bb(NEW_HALTING_LOOP), { X: x });
}

export type Cell = 'halts' | 'loops' | 'unknown';

export interface DiagonalTable {
  readonly programs: readonly ProgramData[];
  /** cells[i][j]: does programs[i] stop when its variables start at programs[j]'s encoding? */
  readonly cells: readonly (readonly Cell[])[];
  /** D's answer about each program run on itself (the diagonal). */
  readonly predictions: readonly (0 | 1)[];
}

/** The sample programs plus D's new_halting, every pair actually run. */
export function diagonalTable(d: Decider, samples: readonly ProgramData[] = SAMPLE_PROGRAMS): DiagonalTable {
  const programs = [...samples, buildNewHalting(d)];
  const cells = programs.map((p) => programs.map((input) => runProgram(p, input).verdict));
  const predictions = programs.map((p) => d.decide(p).says);
  return { programs, cells, predictions };
}
