import type { GradeResult } from '../../../platform/contracts.ts';
import { assembleV8, bootV8, decodeV8, hex2, hex4, runV8, stepV8, type V8Program, type V8State } from '../engine/v8.ts';

/**
 * V04 补全程序: the “PickMax” program of the November 2024 midterm, Part 4, with five whole instructions blanked out. The player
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

/** The five answers in order, as the exam's key gives them. */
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

/** x − y overflows for these, so the exam's program (by design) picks wrong; shown as an observation only. */
export const V04_OVERFLOW_CASE: PickCase = { x: 0xc5, y: 0x72, hidden: false };

/** The keys on the desk: three shown questions, the pair that overflows, and two wheels of the player's own. */
export const V04_INPUTS: readonly PickCase[] = [...V04_CASES.filter((c) => !c.hidden), V04_OVERFLOW_CASE];
export const OVERFLOW_INPUT = V04_INPUTS.length - 1;
export const FREE_INPUT = V04_INPUTS.length;

export const s8 = (b: number) => (b & 0x80 ? b - 256 : b);
export const signedMax = (x: number, y: number) => (s8(x) >= s8(y) ? x : y);

export interface V04State {
  readonly source: string;
  readonly program: V8Program;
  readonly inputCase: number;
  /** The pair on the two free wheels. */
  readonly free: { readonly x: number; readonly y: number };
  /** Which one the player expects the program to keep. */
  readonly guess: 'x' | 'y' | null;
  /** Address of the socket the desk wheels are set to. */
  readonly socket: number;
  readonly machine: V8State | null;
  readonly tick: number;
}

export type V04Action =
  | { readonly type: 'edit'; readonly source: string }
  | { readonly type: 'selectInputs'; readonly index: number }
  | { readonly type: 'socket'; readonly addr: number }
  /** One wheel of the desk sets one digit of the instruction in the chosen socket. */
  | { readonly type: 'poke'; readonly addr: number; readonly place: number; readonly value: number }
  | { readonly type: 'guess'; readonly pick: 'x' | 'y' }
  | { readonly type: 'free'; readonly x: number; readonly y: number }
  | { readonly type: 'step' }
  | { readonly type: 'run' }
  | { readonly type: 'reset' };

export interface Slot {
  readonly addr: number;
  /** 1-based source line. */
  readonly line: number;
  /** Four characters, `?` where nothing is written yet. Null when the line cannot be read as one instruction. */
  readonly code: string | null;
  /** What the listing's comment asks for. */
  readonly need: string;
}

/** The program as a rack of instruction plates, one per source line that holds an instruction. */
export function slotsOf(s: Pick<V04State, 'source' | 'program'>): Slot[] {
  const lines = s.source.split('\n');
  return Object.entries(s.program.lineToAddr).map(([line, addr]) => {
    const raw = lines[Number(line) - 1];
    const cut = raw.indexOf(';');
    const text = (cut < 0 ? raw : raw.slice(0, cut)).replace(/^\s*[0-9A-F]{1,2}\s*:/i, '').replace(/\s+/g, '');
    const [hi, lo] = [s.program.bytes[addr], s.program.bytes[(addr + 1) & 0xff]];
    const code = text.includes('?') ? (/^[0-9A-F?]{4}$/i.test(text) ? text.toUpperCase() : null) : hi === undefined || lo === undefined ? null : hex4((hi << 8) | lo);
    return { addr, line: Number(line), code, need: cut < 0 ? '' : raw.slice(cut + 1).replace(/（[^）]*）/g, ' ').trim() };
  }).sort((a, b) => a.addr - b.addr);
}

/** Writes four characters over the instruction on one line and leaves its address and comment alone. */
function writeCode(source: string, line: number, code: string): string {
  const lines = source.split('\n');
  const raw = lines[line - 1];
  const cut = raw.indexOf(';');
  const head = /^\s*(?:[0-9A-F]{1,2}\s*:)?\s*/i.exec(raw)![0];
  const body = cut < 0 ? raw.slice(head.length) : raw.slice(head.length, cut);
  const gap = body.length - body.trimEnd().length;
  lines[line - 1] = head + code + ' '.repeat(cut < 0 ? 0 : Math.max(1, gap)) + (cut < 0 ? '' : raw.slice(cut));
  return lines.join('\n');
}

export const inputOfV04 = (s: Pick<V04State, 'inputCase' | 'free'>): PickCase => V04_INPUTS[s.inputCase] ?? { ...s.free, hidden: false };

export interface Roll {
  readonly from: number;
  readonly by: number;
  /** Where plain arithmetic would end; outside −128…127 the pointer has crossed the seam. */
  readonly plain: number;
  readonly landed: number;
  readonly overflow: boolean;
}

/** The last addition into R5 (x − y in this program), replayed on the real machine. */
export function rollOf(s: V04State): Roll | null {
  if (!s.machine || !s.program.ok) return null;
  let m = bootCase(s.program, inputOfV04(s));
  let roll: Roll | null = null;
  while (m.steps < s.machine.steps && !m.halted) {
    const ins = decodeV8((m.mem[m.pc] << 8) | m.mem[(m.pc + 1) & 0xff]);
    const [from, by] = [s8(m.regs[ins.s]), s8(m.regs[ins.t])];
    m = stepV8(m);
    if (ins.op !== 'ADD' || ins.r !== 5) continue;
    const plain = from + by;
    roll = { from, by, plain, landed: s8(m.regs[5]), overflow: plain < -128 || plain > 127 };
  }
  return roll;
}

export function bootCase(program: V8Program, c: PickCase): V8State {
  return bootV8(program, { pc: V04_START, memory: { 0xa0: c.x, 0xa1: c.y } });
}

const byteIn = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 255 ? v : fallback);

export function createV04State(draft?: unknown): V04State {
  const d = draft && typeof draft === 'object' ? (draft as { source?: unknown; inputCase?: unknown; free?: { x?: unknown; y?: unknown } }) : null;
  const source = d && typeof d.source === 'string' && d.source.length < 8000 ? d.source : V04_STARTER;
  const ic = d && typeof d.inputCase === 'number' && Number.isInteger(d.inputCase) && d.inputCase >= 0 && d.inputCase <= FREE_INPUT ? d.inputCase : 0;
  const free = { x: byteIn(d?.free?.x, 0x20), y: byteIn(d?.free?.y, 0x90) };
  const program = assembleV8(source, V04_START);
  const empty = slotsOf({ source, program }).find((k) => k.code?.includes('?'));
  return { source, program, inputCase: ic, free, guess: null, socket: empty?.addr ?? V04_BLANKS[0].addr, machine: null, tick: 0 };
}

export function serializeV04(s: V04State) {
  return { source: s.source, inputCase: s.inputCase, free: s.free };
}

const withSource = (s: V04State, source: string): V04State => (source === s.source ? s : { ...s, source, program: assembleV8(source, V04_START), machine: null });
const ready = (s: V04State) => (s.machine && !s.machine.halted ? s.machine : bootCase(s.program, inputOfV04(s)));

export function reduceV04(s: V04State, a: V04Action): V04State {
  switch (a.type) {
    case 'edit':
      return withSource(s, a.source);
    case 'socket':
      return slotsOf(s).some((k) => k.addr === a.addr) ? { ...s, socket: a.addr } : s;
    case 'poke': {
      const slot = slotsOf(s).find((k) => k.addr === a.addr);
      if (!slot || a.place < 0 || a.place > 3) return s;
      // a wheel always shows a digit, so the first touch turns the other blanks into zeros
      const digits = [...(slot.code ?? '0000').replace(/\?/g, '0')];
      digits[a.place] = (a.value & 15).toString(16).toUpperCase();
      return { ...withSource(s, writeCode(s.source, slot.line, digits.join(''))), socket: a.addr };
    }
    case 'selectInputs':
      return a.index >= 0 && a.index <= FREE_INPUT ? { ...s, inputCase: a.index, guess: null, machine: null } : s;
    case 'free':
      return { ...s, inputCase: FREE_INPUT, free: { x: a.x & 0xff, y: a.y & 0xff }, guess: null, machine: null };
    case 'guess':
      return { ...s, guess: a.pick, machine: s.machine?.halted ? null : s.machine };
    case 'reset':
      return { ...s, machine: null };
    case 'step':
      return s.program.ok ? { ...s, machine: stepV8(ready(s)), tick: s.tick + 1 } : s;
    case 'run':
      return s.program.ok ? { ...s, machine: runV8(ready(s), 200), tick: s.tick + 1 } : s;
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
        : `−59 − 114 = −173 超出了 8 位补码范围，x − y 溢出成了正数 83（十六进制 53），程序选了 ${hex2(m.mem[0xa2])}（−59）。考题答案也是 C5，这正是第 3 问要你指出的缺陷。`,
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
