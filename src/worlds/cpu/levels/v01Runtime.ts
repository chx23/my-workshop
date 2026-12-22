import type { GradeResult } from '../../../platform/contracts.ts';
import { createV8, decodeV8, describeV8, hex2, hex4, stepV8, type V8State } from '../engine/v8.ts';

/**
 * V01 指令编码: write the 4-hex-digit machine instruction for a sentence (encode), or pick the
 * sentence a given instruction means (decode). Encodings are graded by running the player's word
 * and the reference word on the same probe machines and comparing the whole machine state, so any
 * encoding with the same effect counts (5056 and 5065 both add R5 and R6 into R0).
 */

export type V01Item =
  | { readonly kind: 'encode'; readonly prompt: string; readonly ref: number; readonly source: string }
  | { readonly kind: 'decode'; readonly word: number; readonly options: readonly number[]; readonly source: string };

export const V01_ITEMS: readonly V01Item[] = [
  { kind: 'encode', prompt: '把地址 6C 里的内容装入 R5', ref: 0x156c, source: '题目整理 第 11 题' },
  { kind: 'encode', prompt: '把 R3 的内容存到地址 45', ref: 0x3345, source: '题目整理 第 12 题' },
  { kind: 'encode', prompt: '把地址 7A 里的内容装入 R1', ref: 0x117a, source: '2024 年作业 2 第 3a 题' },
  { kind: 'encode', prompt: '把 RA 的内容复制到 RB', ref: 0x40ab, source: '2024 年作业 2 第 3b 题' },
  { kind: 'encode', prompt: '若 RB 等于 R0，就跳到地址 CF', ref: 0xbbcf, source: '2024 年作业 2 第 3c 题' },
  { kind: 'encode', prompt: '把 R5 和 R6 按补码相加，结果放进 R0', ref: 0x5056, source: '课本程序示例' },
  { kind: 'decode', word: 0xa403, options: [0x2403, 0xa403, 0x1403, 0x3403], source: '循环移位' },
  { kind: 'decode', word: 0x8312, options: [0x7312, 0x5312, 0x9312, 0x8312], source: '逻辑运算' },
];

export interface V01State {
  /** Typed hex for encode items ('' when untouched). */
  readonly answers: readonly string[];
  /** Chosen option index for decode items (-1 = none). */
  readonly choices: readonly number[];
  readonly selected: number;
  /** Machine showing the selected item's instruction executed once on the probe. */
  readonly preview: V8State | null;
  readonly tick: number;
}

export type V01Action =
  | { readonly type: 'select'; readonly index: number }
  | { readonly type: 'type'; readonly index: number; readonly text: string }
  /** One thumbwheel of the encoding desk; `place` 0 is the leftmost digit. */
  | { readonly type: 'digit'; readonly index: number; readonly place: number; readonly value: number }
  | { readonly type: 'choose'; readonly index: number; readonly option: number }
  | { readonly type: 'try' };

export const PROBE_PC = 0x40;

/** Three probe machines with distinct register / memory contents; probe 2 has RB = R0 so jumps are taken. */
export function probeMachine(word: number, probe = 0): V8State {
  const memory: Record<number, number> = {};
  for (let a = 0; a < 256; a += 1) memory[a] = (a * (7 + probe * 4) + 3 + probe * 11) & 0xff;
  memory[PROBE_PC] = word >> 8;
  memory[PROBE_PC + 1] = word & 0xff;
  memory[PROBE_PC + 2] = 0xc0;
  memory[PROBE_PC + 3] = 0x00;
  const regs: Record<number, number> = {};
  for (let r = 0; r < 16; r += 1) regs[r] = (r * (29 + probe * 6) + 17 + probe * 5) & 0xff;
  if (probe === 2) regs[0xb] = regs[0];
  return createV8({ memory, regs, pc: PROBE_PC });
}

/** Parses exactly four hex digits. */
export function parseWord(text: string): number | null {
  const t = text.replace(/\s+/g, '');
  return /^[0-9a-f]{4}$/i.test(t) ? parseInt(t, 16) : null;
}

function sameState(a: V8State, b: V8State): boolean {
  return a.pc === b.pc && a.halted === b.halted && a.regs.every((v, i) => v === b.regs[i]) && a.mem.every((v, i) => v === b.mem[i]);
}

/** True when `word` behaves exactly like `ref` on every probe (and is a valid instruction). */
export function sameEffect(word: number, ref: number): boolean {
  if (!decodeV8(word).valid) return false;
  for (let p = 0; p < 3; p += 1) {
    // Compare everything except the instruction bytes themselves.
    const a = stepV8(probeMachine(word, p));
    const b = stepV8(probeMachine(ref, p));
    const strip = (m: V8State): V8State => ({ ...m, mem: m.mem.map((v, i) => (i === PROBE_PC || i === PROBE_PC + 1 ? 0 : v)) });
    if (a.fault || !sameState(strip(a), strip(b))) return false;
  }
  return true;
}

export function itemWord(s: V01State, i: number): number | null {
  const it = V01_ITEMS[i];
  if (it.kind === 'decode') return it.word;
  return parseWord(s.answers[i]);
}

/** What the four wheels show. Wheels always stand somewhere: an untouched one stands at 0. */
export function wheelText(s: V01State, i: number): string {
  const it = V01_ITEMS[i];
  return it.kind === 'decode' ? hex4(it.word) : s.answers[i].padEnd(4, '0');
}

export function createV01State(draft?: unknown): V01State {
  const base: V01State = { answers: V01_ITEMS.map(() => ''), choices: V01_ITEMS.map(() => -1), selected: 0, preview: null, tick: 0 };
  if (!draft || typeof draft !== 'object') return base;
  const d = draft as { answers?: unknown; choices?: unknown };
  if (!Array.isArray(d.answers) || !Array.isArray(d.choices) || d.answers.length !== V01_ITEMS.length || d.choices.length !== V01_ITEMS.length) return base;
  const answers = d.answers.map((a) => (typeof a === 'string' ? a.slice(0, 4) : ''));
  const choices = d.choices.map((c) => (typeof c === 'number' && Number.isInteger(c) && c >= -1 && c < 4 ? c : -1));
  return { ...base, answers, choices };
}

export function serializeV01(s: V01State) {
  return { answers: s.answers, choices: s.choices };
}

export function reduceV01(s: V01State, a: V01Action): V01State {
  switch (a.type) {
    case 'select':
      if (a.index < 0 || a.index >= V01_ITEMS.length) return s;
      return { ...s, selected: a.index, preview: null };
    case 'type': {
      if (V01_ITEMS[a.index]?.kind !== 'encode') return s;
      const answers = [...s.answers];
      answers[a.index] = a.text.replace(/[^0-9a-f]/gi, '').toUpperCase().slice(0, 4);
      return { ...s, answers, selected: a.index, preview: null };
    }
    case 'digit': {
      if (V01_ITEMS[a.index]?.kind !== 'encode' || a.place < 0 || a.place > 3) return s;
      const text = wheelText(s, a.index);
      const next = text.slice(0, a.place) + (a.value & 0xf).toString(16).toUpperCase() + text.slice(a.place + 1);
      return reduceV01(s, { type: 'type', index: a.index, text: next });
    }
    case 'choose': {
      if (V01_ITEMS[a.index]?.kind !== 'decode' || a.option < 0 || a.option > 3) return s;
      const choices = [...s.choices];
      choices[a.index] = a.option;
      return { ...s, choices, selected: a.index };
    }
    case 'try': {
      const w = itemWord(s, s.selected);
      if (w === null) return s;
      return { ...s, preview: stepV8(probeMachine(w, 0)), tick: s.tick + 1 };
    }
    default:
      return s;
  }
}

export function gradeV01(s: V01State): GradeResult {
  const checks = V01_ITEMS.map((it, i) => {
    if (it.kind === 'encode') {
      const w = parseWord(s.answers[i]);
      if (w === null) return { label: `第 ${i + 1} 题`, passed: false, detail: `“${it.prompt}”还没写成 4 位十六进制` };
      const ok = sameEffect(w, it.ref);
      return {
        label: `第 ${i + 1} 题`,
        passed: ok,
        detail: ok ? `${hex4(w)}：${describeV8(decodeV8(w))}` : `${hex4(w)} 的意思是“${describeV8(decodeV8(w))}”，不是“${it.prompt}”`,
      };
    }
    const c = s.choices[i];
    if (c < 0) return { label: `第 ${i + 1} 题`, passed: false, detail: `还没选 ${hex4(it.word)} 的意思` };
    const chosen = it.options[c];
    const ok = chosen === it.word || sameEffect(chosen, it.word);
    return {
      label: `第 ${i + 1} 题`,
      passed: ok,
      detail: ok ? `${hex4(it.word)}：${describeV8(decodeV8(it.word))}` : `你选的“${describeV8(decodeV8(chosen))}”其实是 ${hex4(chosen)}，操作码是 ${hex2(chosen >> 12).slice(1)}`,
    };
  });
  const passedCount = checks.filter((c) => c.passed).length;
  const firstFail = checks.findIndex((c) => !c.passed);
  return {
    passed: passedCount === checks.length,
    summary: passedCount === checks.length ? `${checks.length} 道编码题全部正确` : `对了 ${passedCount} / ${checks.length} 题`,
    checks,
    focus: firstFail >= 0 ? { item: firstFail } : undefined,
  };
}
