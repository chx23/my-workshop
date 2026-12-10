import type { GradeResult } from '../../../platform/contracts.ts';
import { assembleV8, bootV8, hex2, runV8, stepV8, type V8Program, type V8State } from '../engine/v8.ts';

/**
 * V04 补全程序: the 2024 quiz “PickMax” program with five instructions blanked out. The player
 * fills them in; grading runs the completed program on the real V8 machine for several (x, y)
 * pairs and checks that [A2] holds the signed maximum.
 */

export const V04_START = 0x80;

export const V04_STARTER = `; PickMax：x 在 [A0]，y 在 [A1]（8 位补码），把较大的那个存进 [A2]
; 从 80 开始运行。把 ???? 换成 4 位十六进制指令（也可以写 LOAD R3, FF 这种助记符）
80: 11A0   ; R1 ← x
82: 12A1   ; R2 ← y
84: ????   ; R3 ← FF
86: ????   ; R4 ← R2 XOR R3      （取反，求 −y 的第一步）
88: 2301   ; R3 ← 01
8A: ????   ; R4 ← R4 + R3        （再加 1，现在 R4 = −y）
8C: 5514   ; R5 ← R1 + R4        （x − y）
8E: 2080   ; R0 ← 80             （只有符号位是 1 的掩码）
90: ????   ; R6 ← R5 AND R0      （取出 x − y 的符号位）
92: ????   ; 若 R6 = R0（x − y < 0）就跳到 98
94: 31A2   ; [A2] ← R1           （x 大）
96: C000
98: 32A2   ; [A2] ← R2           （y 大）
9A: C000`;

/** The five answers in order, as the quiz key gives them. */
export const V04_BLANKS: readonly { readonly addr: number; readonly word: string; readonly comment: string }[] = [
  { addr: 0x84, word: '23FF', comment: 'R3 ← FF' },
  { addr: 0x86, word: '9423', comment: 'R4 ← R2 XOR R3' },
  { addr: 0x8a, word: '5443', comment: 'R4 ← R4 + R3' },
  { addr: 0x90, word: '8605', comment: 'R6 ← R5 AND R0' },
  { addr: 0x92, word: 'B698', comment: '若 R6 = R0 就跳到 98' },
];

/** Fills the first `n` blanks of `source` with the key (used by the demo). */
export function fillBlanks(source: string, n: number): string {
  let out = source;
  for (const b of V04_BLANKS.slice(0, n)) out = out.replace(`${hex2(b.addr)}: ????`, `${hex2(b.addr)}: ${b.word}`);
  return out;
}

export interface PickCase {
  readonly x: number;
  readonly y: number;
  readonly hidden: boolean;
}

export const V04_CASES: readonly PickCase[] = [
  { x: 0x43, y: 0x7a, hidden: false },
  { x: 0x82, y: 0x94, hidden: false },
  { x: 0x05, y: 0xfb, hidden: false },
  { x: 0x7a, y: 0x7a, hidden: true },
  { x: 0xc5, y: 0xf0, hidden: true },
  { x: 0x10, y: 0xe0, hidden: true },
];

/** x − y overflows for these, so the quiz program (by design) picks wrong; shown as an observation only. */
export const V04_OVERFLOW_CASE: PickCase = { x: 0xc5, y: 0x72, hidden: false };

const s8 = (b: number) => (b & 0x80 ? b - 256 : b);
export const signedMax = (x: number, y: number) => (s8(x) >= s8(y) ? x : y);

export interface V04State {
  readonly source: string;
  readonly program: V8Program;
  readonly inputCase: number;
  readonly machine: V8State | null;
  readonly tick: number;
}

export type V04Action =
  | { readonly type: 'edit'; readonly source: string }
  | { readonly type: 'selectInputs'; readonly index: number }
  | { readonly type: 'step' }
  | { readonly type: 'run' }
  | { readonly type: 'reset' };

export const publicV04Cases = () => V04_CASES.filter((c) => !c.hidden);

export function bootCase(program: V8Program, c: PickCase): V8State {
  return bootV8(program, { pc: V04_START, memory: { 0xa0: c.x, 0xa1: c.y } });
}

export function createV04State(draft?: unknown): V04State {
  const d = draft && typeof draft === 'object' ? (draft as { source?: unknown; inputCase?: unknown }) : null;
  const source = d && typeof d.source === 'string' && d.source.length < 8000 ? d.source : V04_STARTER;
  const ic = d && typeof d.inputCase === 'number' && Number.isInteger(d.inputCase) && d.inputCase >= 0 && d.inputCase < publicV04Cases().length ? d.inputCase : 0;
  return { source, program: assembleV8(source, V04_START), inputCase: ic, machine: null, tick: 0 };
}

export function serializeV04(s: V04State) {
  return { source: s.source, inputCase: s.inputCase };
}

export function reduceV04(s: V04State, a: V04Action): V04State {
  switch (a.type) {
    case 'edit':
      return a.source === s.source ? s : { ...s, source: a.source, program: assembleV8(a.source, V04_START), machine: null };
    case 'selectInputs':
      return a.index >= 0 && a.index < publicV04Cases().length ? { ...s, inputCase: a.index, machine: null } : s;
    case 'reset':
      return { ...s, machine: null };
    case 'step': {
      if (!s.program.ok) return s;
      const base = s.machine && !s.machine.halted ? s.machine : bootCase(s.program, publicV04Cases()[s.inputCase]);
      return { ...s, machine: stepV8(base), tick: s.tick + 1 };
    }
    case 'run': {
      if (!s.program.ok) return s;
      const base = s.machine && !s.machine.halted ? s.machine : bootCase(s.program, publicV04Cases()[s.inputCase]);
      return { ...s, machine: runV8(base, 200), tick: s.tick + 1 };
    }
    default:
      return s;
  }
}

export function gradeV04(s: V04State): GradeResult {
  if (!s.program.ok) {
    return {
      passed: false,
      summary: `程序还不完整：${s.program.diagnostics.length} 处要改`,
      checks: s.program.diagnostics.slice(0, 6).map((d) => ({ label: `第 ${d.line} 行`, passed: false, detail: d.message })),
      focus: { kind: 'diagnostics', lines: s.program.diagnostics.map((d) => d.line) },
    };
  }
  const checks = V04_CASES.map((c, i) => {
    const m = runV8(bootCase(s.program, c), 200);
    const want = signedMax(c.x, c.y);
    const label = c.hidden ? `隐藏用例 ${i + 1}` : `x = ${hex2(c.x)}，y = ${hex2(c.y)}`;
    if (m.fault) return { label, passed: false, detail: `运行出错：${m.fault.message}` };
    const got = m.mem[0xa2];
    return {
      label,
      passed: got === want,
      detail: got === want ? `[A2] = ${hex2(got)}，${m.steps} 条指令后停机` : `[A2] 应为 ${hex2(want)}（${s8(want)}），实际是 ${hex2(got)}`,
    };
  });
  const passed = checks.every((c) => c.passed);
  if (passed) {
    const o = V04_OVERFLOW_CASE;
    const m = runV8(bootCase(s.program, o), 200);
    const right = m.mem[0xa2] === signedMax(o.x, o.y);
    checks.push({
      label: '附加观察：x = C5，y = 72（考题第 2 问第 3 行）',
      passed: true,
      detail: right
        ? '你的程序连溢出的情况也处理对了。'
        : `−59 − 114 = −173 超出了 8 位补码范围，x − y 溢出成了正数 53，程序选了 ${hex2(m.mem[0xa2])}（−59）。考题答案也是 C5，这正是第 3 问要你指出的缺陷。`,
    });
  }
  const firstFail = checks.findIndex((c) => !c.passed);
  return {
    passed,
    summary: passed ? `${V04_CASES.length} 组输入都把较大的数存进了 A2` : `通过 ${checks.filter((c) => c.passed).length} / ${V04_CASES.length} 组`,
    checks,
    focus: firstFail >= 0 ? { kind: 'case', index: firstFail } : undefined,
  };
}
