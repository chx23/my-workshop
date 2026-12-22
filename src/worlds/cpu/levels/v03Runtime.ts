import type { GradeResult } from '../../../platform/contracts.ts';
import { assembleV8, bootV8, hex2, rotateRight8, runV8, type V8Program } from '../engine/v8.ts';

/**
 * V03 掩码与移位: for each bit-manipulation goal the player picks one operation (AND / OR / XOR
 * with a mask, or ROTATE by n). The choice is compiled into a real 3-instruction V8 program and run
 * for all 256 possible input bytes; it passes only if every input gives the target.
 */

export type BitOp = 'AND' | 'OR' | 'XOR' | 'ROT';

export interface BitPuzzle {
  readonly id: string;
  readonly title: string;
  readonly short: string;
  readonly source: string;
  readonly target: (x: number) => number;
  /** Inputs the panel cycles through (the first one is the exam's example). */
  readonly samples: readonly number[];
}

export const BIT_PUZZLES: readonly BitPuzzle[] = [
  { id: 'low4', title: '只留低 4 位，高 4 位清零', short: '低 4 位', source: '题目整理 第 14 题', target: (x) => x & 0x0f, samples: [0b10110110, 0x5a, 0xf3] },
  { id: 'set7', title: '把最高位置 1，其余不变', short: '最高位置 1', source: '置位', target: (x) => x | 0x80, samples: [0b00101101, 0x9c, 0x01] },
  { id: 'not', title: '每一位都取反', short: '全部取反', source: '题目整理 第 13 题', target: (x) => x ^ 0xff, samples: [0b10101010, 0x0f, 0x3c] },
  { id: 'ror3', title: '循环右移 3 位', short: '循环右移 3 位', source: '题目整理 第 16 题', target: (x) => rotateRight8(x, 3), samples: [0b10110000, 0x81, 0x5e] },
  { id: 'swap', title: '交换高 4 位和低 4 位', short: '交换半字节', source: '循环移位', target: (x) => rotateRight8(x, 4), samples: [0x3c, 0xa5, 0x17] },
  { id: 'flip2', title: '只翻转最低 2 位', short: '翻转低 2 位', source: '异或掩码', target: (x) => x ^ 0x03, samples: [0b11100110, 0x00, 0x7d] },
];

export interface BitChoice {
  readonly op: BitOp;
  readonly mask: number;
  readonly rot: number;
}

export interface V03State {
  readonly choices: readonly BitChoice[];
  readonly selected: number;
  readonly sample: number;
  /** An input the player chose by hand or from the lamp field; null shows the question's own sample. */
  readonly probe: number | null;
  /** Per question, the choice that was last tried on all 256 inputs. */
  readonly swept: readonly (string | null)[];
  readonly tick: number;
}

export type V03Action =
  | { readonly type: 'select'; readonly index: number }
  | { readonly type: 'op'; readonly op: BitOp }
  | { readonly type: 'toggleBit'; readonly bit: number }
  | { readonly type: 'mask'; readonly value: number }
  | { readonly type: 'rot'; readonly n: number }
  | { readonly type: 'sample'; readonly index: number }
  | { readonly type: 'probe'; readonly x: number }
  | { readonly type: 'sweep' };

export const STARTER_CHOICE: BitChoice = { op: 'AND', mask: 0, rot: 0 };

/** The real V8 program for a choice. R1 holds the input; the answer ends up in R3. */
export function choiceSource(c: BitChoice): string {
  if (c.op === 'ROT') return `MOVE R1, R3        ; R3 ← R1\nROT R3, ${c.rot.toString(16).toUpperCase()}           ; 循环右移 ${c.rot} 位\nHALT`;
  const code = { AND: 8, OR: 7, XOR: 9 }[c.op];
  return `LOAD R2, ${hex2(c.mask)}       ; 掩码装进 R2\n${c.op} R3, R1, R2    ; ${code}312\nHALT`;
}

/** Two choices with the same key are the same program. */
export const choiceKey = (c: BitChoice) => (c.op === 'ROT' ? `ROT:${c.rot}` : `${c.op}:${c.mask}`);

const cache = new Map<string, V8Program>();
export function choiceProgram(c: BitChoice): V8Program {
  const key = choiceKey(c);
  let p = cache.get(key);
  if (!p) {
    p = assembleV8(choiceSource(c));
    cache.set(key, p);
  }
  return p;
}

/** Runs the compiled program on the V8 machine with R1 = x and returns R3. */
export function runChoice(c: BitChoice, x: number): number {
  const m = runV8(bootV8(choiceProgram(c), { regs: { 1: x } }), 10);
  return m.regs[3];
}

export interface PuzzleCheck {
  readonly correct: number;
  readonly firstWrong: number | null;
}

export function checkPuzzle(i: number, c: BitChoice): PuzzleCheck {
  const p = BIT_PUZZLES[i];
  let correct = 0;
  let firstWrong: number | null = null;
  // Try the samples first so the reported counterexample is a familiar one.
  const order = [...p.samples, ...Array.from({ length: 256 }, (_, x) => x).filter((x) => !p.samples.includes(x))];
  for (const x of order) {
    if (runChoice(c, x) === p.target(x)) correct += 1;
    else if (firstWrong === null) firstWrong = x;
  }
  return { correct, firstWrong };
}

/** For every input byte: does the program give what the question wants? */
export function sweepMap(i: number, c: BitChoice): boolean[] {
  return Array.from({ length: 256 }, (_, x) => runChoice(c, x) === BIT_PUZZLES[i].target(x));
}
export const isSwept = (s: V03State, i: number) => s.swept[i] === choiceKey(s.choices[i]);
export const inputOf = (s: V03State) => s.probe ?? BIT_PUZZLES[s.selected].samples[s.sample] ?? BIT_PUZZLES[s.selected].samples[0];

/** What a mask bit does to the bit that passes under it. */
export function maskEffect(op: BitOp, bit: number): 'keep' | 'clear' | 'set' | 'flip' {
  if (op === 'AND') return bit ? 'keep' : 'clear';
  if (!bit || op === 'ROT') return 'keep';
  return op === 'OR' ? 'set' : 'flip';
}

export function createV03State(draft?: unknown): V03State {
  const base: V03State = { choices: BIT_PUZZLES.map(() => STARTER_CHOICE), selected: 0, sample: 0, probe: null, swept: BIT_PUZZLES.map(() => null), tick: 0 };
  if (!draft || typeof draft !== 'object') return base;
  const d = draft as { choices?: unknown };
  if (!Array.isArray(d.choices) || d.choices.length !== BIT_PUZZLES.length) return base;
  const choices = d.choices.map((c): BitChoice => {
    const x = (c ?? {}) as Record<string, unknown>;
    const op = ['AND', 'OR', 'XOR', 'ROT'].includes(x.op as string) ? (x.op as BitOp) : 'AND';
    const mask = typeof x.mask === 'number' ? x.mask & 0xff : 0;
    const rot = typeof x.rot === 'number' ? Math.max(0, Math.min(7, Math.floor(x.rot))) : 0;
    return { op, mask, rot };
  });
  // questions that were already right had been tried before they were saved
  return { ...base, choices, swept: choices.map((c, i) => (checkPuzzle(i, c).correct === 256 ? choiceKey(c) : null)) };
}

export function serializeV03(s: V03State) {
  return { choices: s.choices };
}

function update(s: V03State, f: (c: BitChoice) => BitChoice): V03State {
  const choices = [...s.choices];
  choices[s.selected] = f(choices[s.selected]);
  return { ...s, choices, tick: s.tick + 1 };
}

export function reduceV03(s: V03State, a: V03Action): V03State {
  switch (a.type) {
    case 'select':
      return a.index >= 0 && a.index < BIT_PUZZLES.length ? { ...s, selected: a.index, sample: 0, probe: null, tick: s.tick + 1 } : s;
    case 'op':
      return update(s, (c) => ({ ...c, op: a.op }));
    case 'toggleBit':
      return a.bit >= 0 && a.bit < 8 ? update(s, (c) => ({ ...c, mask: c.mask ^ (1 << a.bit) })) : s;
    case 'mask':
      return update(s, (c) => ({ ...c, mask: a.value & 0xff }));
    case 'rot':
      return update(s, (c) => ({ ...c, rot: Math.max(0, Math.min(7, Math.floor(a.n))) }));
    case 'sample':
      return { ...s, sample: Math.max(0, Math.min(BIT_PUZZLES[s.selected].samples.length - 1, a.index)), probe: null, tick: s.tick + 1 };
    case 'probe':
      return { ...s, probe: a.x & 0xff, tick: s.tick + 1 };
    case 'sweep':
      return { ...s, swept: s.swept.map((k, i) => (i === s.selected ? choiceKey(s.choices[i]) : k)) };
    default:
      return s;
  }
}

export const bin8 = (n: number) => (n & 0xff).toString(2).padStart(8, '0');

export function gradeV03(s: V03State): GradeResult {
  const checks = BIT_PUZZLES.map((p, i) => {
    const c = s.choices[i];
    const r = checkPuzzle(i, c);
    const how = c.op === 'ROT' ? `循环右移 ${c.rot} 位` : `${c.op} ${bin8(c.mask)}`;
    return {
      label: `${i + 1}. ${p.title}`,
      passed: r.correct === 256,
      detail:
        r.firstWrong === null
          ? `${how}：256 个输入全部正确`
          : `${how}：256 个输入对了 ${r.correct} 个；x = ${bin8(r.firstWrong)} 时得到 ${bin8(runChoice(c, r.firstWrong))}，应为 ${bin8(p.target(r.firstWrong))}`,
    };
  });
  const passed = checks.every((c) => c.passed);
  const firstFail = checks.findIndex((c) => !c.passed);
  return {
    passed,
    summary: passed ? '6 个目标都对所有 256 种输入成立' : `完成 ${checks.filter((c) => c.passed).length} / 6 个目标`,
    checks,
    focus: firstFail >= 0 ? { puzzle: firstFail } : undefined,
  };
}
