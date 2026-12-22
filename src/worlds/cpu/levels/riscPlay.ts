import { toI16, toU16 } from '../engine/isa.ts';
import { stepInstruction, type MachineState } from '../engine/machine.ts';
import type { AssembleResult } from '../engine/assembler.ts';
import { getRiscLevel } from './riscLevels.ts';

/**
 * What the program rack in the hall offers for each lesson: instruction cards to put on it, one
 * plate worth taking out to see what breaks, and a question to answer before the program runs.
 * Cards only edit the source text, so the rack and the code editor can never disagree.
 */

export interface CodeCard {
  readonly code: readonly string[];
  readonly note: string;
}
export interface PlayAsk {
  readonly question: string;
  readonly options: readonly string[];
  /** Index of the true option, read from a machine that has finished with the right result; −1 when none of them is. */
  readonly answer: (done: MachineState, start: MachineState, program: AssembleResult) => number;
}
export interface WatchReg {
  readonly reg: number;
  readonly role: string;
  readonly as: 'hex' | 'dec' | 'addr';
}
export interface RiscPlay {
  readonly cards: readonly CodeCard[];
  /** New cards go under the last line that reads like this until the player points elsewhere. */
  readonly anchor: string;
  readonly omit: { readonly code: string; readonly label: string };
  readonly ask: PlayAsk;
  readonly watch: readonly WatchReg[];
}

/** Said instead of the answer while the program still gives the wrong result. */
export const ASK_WAIT = '这组结果还不对，改对了再揭晓';

const card = (note: string, ...code: string[]): CodeCard => ({ note, code });
const w = (reg: number, role: string, as: WatchReg['as'] = 'dec'): WatchReg => ({ reg, role, as });

export interface Compared {
  /** Left and right side of the subtraction, as the CMP names them. */
  readonly a: number;
  readonly b: number;
  /** The CMP names the second register first. */
  readonly swapped: boolean;
  readonly n: boolean;
  readonly v: boolean;
  readonly at: number;
}
/** Every CMP of the run between these two registers, whichever stands first, in order. */
export function comparesOf(start: MachineState, rs1: number, rs2: number, upTo = 2000): Compared[] {
  const out: Compared[] = [];
  for (let i = 0; i < upTo && !start.halted; i += 1) {
    const [x, y] = [toI16(start.regs[rs1]), toI16(start.regs[rs2])];
    stepInstruction(start);
    const d = start.decodedIr;
    const swapped = d?.rs1 === rs2 && d.rs2 === rs1;
    if (d?.mnemonic !== 'CMP' || !(swapped || (d.rs1 === rs1 && d.rs2 === rs2))) continue;
    out.push({ a: swapped ? y : x, b: swapped ? x : y, swapped, n: start.flags.N, v: start.flags.V, at: start.instructionCount });
  }
  return out;
}

export const RISC_PLAY: Readonly<Record<string, RiscPlay>> = {
  R01: {
    cards: [
      card('装好掩码 000F', 'MOVI R2, 0x000F'),
      card('只留掩码为 1 的位', 'AND R0, R1, R2', 'OUT R0'),
      card('把掩码的 1 全加上', 'OR R0, R1, R2', 'OUT R0'),
      card('右移 2 位，左边补 0', 'SHR R0, R1, 2', 'OUT R0'),
      card('右移 2 位，补符号位', 'SAR R0, R1, 2', 'OUT R0'),
      card('右移 4 位，绕回左边', 'ROR R0, R1, 4', 'OUT R0'),
    ],
    anchor: 'LD R1, [0xE02]',
    omit: { code: 'MOVI R2, 0x000F', label: '抽掉掩码' },
    ask: {
      question: 'x 算术右移 2 位，左边空出的两位补什么？',
      options: ['补 0', '补 1'],
      answer: (_, start) => (toI16(start.inputQueue[0] ?? 0) >> 15) & 1,
    },
    watch: [w(1, 'x', 'hex'), w(2, '掩码', 'hex'), w(0, '结果', 'hex')],
  },
  R02: {
    cards: [
      card('比较 max 和 x', 'CMP R0, R2'),
      card('把 max 减掉 x', 'SUB R0, R0, R2'),
      card('max ≥ x 就跳过', 'JGE skip'),
      card('max < x 就跳过', 'JL skip'),
      card('把 max 换成 x', 'MOV R0, R2'),
      card('跳到这里', 'skip:'),
    ],
    anchor: 'LD R2, [0xE02]',
    omit: { code: 'JGE skip', label: '抽掉跳转' },
    ask: {
      question: '这组数比较时，差会不会越过接缝？',
      options: ['不会', '会'],
      answer: (_, start) => {
        const all = comparesOf(start, 0, 2);
        return all.length ? (all.some((c) => c.v) ? 1 : 0) : -1;
      },
    },
    watch: [w(0, 'max'), w(2, 'x'), w(1, '还剩')],
  },
  R03: {
    cards: [
      card('剩余个数和 0 比', 'MOVI R4, 0', 'CMP R2, R4'),
      card('一个不剩就结束', 'JZ sum_done'),
      card('按指针取一格', 'LDR R5, [R1 + 0]'),
      card('取指针的后一格', 'LDR R5, [R1 + 1]'),
      card('加进总和', 'ADD R0, R0, R5'),
      card('指针往后一格', 'ADD R1, R1, R3'),
      card('剩余个数减 1', 'SUB R2, R2, R3'),
      card('回到循环开头', 'JMP sum_loop'),
    ],
    anchor: 'sum_loop:',
    omit: { code: 'ADD R1, R1, R3', label: '指针不动' },
    ask: {
      question: '跑完以后，指针 R1 停在哪一格？',
      options: ['最后一个数', '最后一个数的后面', '没动过'],
      answer: (done, start) => [start.memory[0x600] + 0x600, start.memory[0x600] + 0x601, 0x601].indexOf(done.regs[1]),
    },
    watch: [w(1, '指针', 'addr'), w(5, '取到'), w(0, '总和'), w(2, '还剩')],
  },
  R04: {
    cards: [
      card('取 FP 往下第 2 格', 'LDR R1, [FP + 2]'),
      card('取 FP 往下第 1 格', 'LDR R1, [FP + 1]'),
      card('取 FP 指的那格', 'LDR R1, [FP + 0]'),
      card('平方，放进 R0', 'MUL R0, R1, R1'),
      card('两倍，放进 R0', 'ADD R0, R1, R1'),
    ],
    anchor: 'MOVI R0, 0',
    omit: { code: 'POP FP', label: '少弹一格' },
    ask: {
      question: 'RET 以后，下一条做的是哪一行？',
      options: ['CALL 那一行', 'CALL 的下一行', '程序第一行'],
      answer: (_, start) => {
        while (!start.halted && start.stats.callCount === 0) stepInstruction(start);
        const call = start.fetchedPc ?? 0;
        const back = start.callStackTrace[0]?.returnAddr;
        return back === call ? 0 : back === call + 1 ? 1 : 2;
      },
    },
    watch: [w(0, '返回值'), w(1, '参数'), w(8, 'SP', 'addr'), w(9, 'FP', 'addr')],
  },
  R05: {
    cards: [
      card('n 和 1 比', 'MOVI R2, 1', 'CMP R1, R2'),
      card('n ≥ 1 就递归', 'JGE fact_rec'),
      card('否则返回 1', 'MOVI R0, 1', 'JMP fact_ret'),
      card('递归：算出 n − 1', 'fact_rec:', 'SUB R3, R1, R2'),
      card('压入它，调用自己', 'PUSH R3', 'CALL fact'),
      card('收回参数那一格', 'MOVI R2, 1', 'ADD SP, SP, R2'),
      card('重新取本层的 n', 'LDR R1, [FP + 2]'),
      card('n 乘上返回值', 'MUL R0, R1, R0'),
      card('收尾从这里开始', 'fact_ret:'),
    ],
    anchor: 'MOVI R0, 1',
    omit: { code: 'JMP fact_ret', label: '不许停下' },
    ask: {
      question: '最深的时候，塔里同时有几层 fact？',
      options: ['n 层', 'n + 1 层', '2n 层'],
      answer: (done, start) => {
        const n = toI16(start.inputQueue[0] ?? 0);
        return [n, n + 1, 2 * n].indexOf(done.stats.maxCallDepth);
      },
    },
    watch: [w(0, '返回值'), w(1, '本层 n'), w(8, 'SP', 'addr'), w(9, 'FP', 'addr')],
  },
  R06: {
    cards: [
      card('第 y 行的行首', 'SHL R6, R2, 4', 'ADD R6, R6, R4'),
      card('行首只移 3 位', 'SHL R6, R2, 3', 'ADD R6, R6, R4'),
      card('点亮第 y 列', 'ADD R0, R6, R2', 'STR R1, [R0 + 0]'),
      card('点亮第 15−y 列', 'SUB R0, R5, R2', 'ADD R0, R6, R0', 'STR R1, [R0 + 0]'),
      card('点亮最右一列', 'ADD R0, R6, R5', 'STR R1, [R0 + 0]'),
    ],
    anchor: 'JGE draw_done',
    omit: { code: 'ADD R2, R2, R7', label: 'y 不再加 1' },
    ask: {
      question: '第 3 行会亮哪几列？行和列都从 0 数起',
      options: ['3 和 12', '3 和 13', '只有 3'],
      answer: (done) => {
        const lit = [...done.framebuffer.slice(48, 64)].flatMap((v, x) => (v ? [x] : [])).join();
        return lit === '3,12' ? 0 : lit === '3,13' ? 1 : lit === '3' ? 2 : -1;
      },
    },
    watch: [w(1, '颜色'), w(2, 'y'), w(6, '行首', 'addr'), w(0, '写到', 'addr')],
  },
};

/* ---------------- cards and source lines ---------------- */

const REMOVED = /^\s*;-\s?/;
/** Code only: no comment, one space, upper case. Empty for blank and comment lines. */
export const codeOf = (line: string) => line.replace(/(;|\/\/).*$/, '').replace(/\s+/g, ' ').trim().toUpperCase();

/** Where a card's lines stand in the source (1-based, inclusive), last place first. Comments may lie between them. */
export function findCard(source: string, code: readonly string[]): { from: number; to: number }[] {
  const lines = source.split('\n').map((l, i) => ({ code: codeOf(l), line: i + 1 })).filter((l) => l.code);
  const want = code.map(codeOf);
  const out: { from: number; to: number }[] = [];
  for (let i = lines.length - want.length; i >= 0; i -= 1) {
    if (want.every((x, k) => lines[i + k].code === x)) out.push({ from: lines[i].line, to: lines[i + want.length - 1].line });
  }
  return out;
}

/** The place where the player's copy of a card stands, or null while it is still in the tray. */
export function placedAt(levelId: string, source: string, card: CodeCard): { from: number; to: number } | null {
  const given = findCard(getRiscLevel(levelId).starterSource, card.code).length;
  const now = findCard(source, card.code);
  return now.length > given ? now[0] : null;
}

/** The line new cards go under: where the player pointed, else the lesson's own opening. */
export function cursorOf(s: { readonly levelId: string; readonly source: string; readonly cursor?: number }): number {
  const lines = s.source.split('\n');
  if (s.cursor !== undefined && s.cursor >= 0 && s.cursor <= lines.length) return s.cursor;
  const anchor = codeOf(RISC_PLAY[s.levelId]?.anchor ?? '');
  for (let i = lines.length - 1; i >= 0; i -= 1) if (codeOf(lines[i]) === anchor) return i + 1;
  return lines.length;
}

export function insertCard(source: string, under: number, card: CodeCard): { source: string; cursor: number } {
  const lines = source.split('\n');
  const text = card.code.map((c, i) => {
    const body = c.endsWith(':') ? c : `  ${c}`;
    return i === 0 ? `${body.padEnd(22)}; ${card.note}` : body;
  });
  lines.splice(under, 0, ...text);
  return { source: lines.join('\n'), cursor: under + text.length };
}

export function removeLines(source: string, from: number, to: number): string {
  const lines = source.split('\n');
  lines.splice(from - 1, to - from + 1);
  return lines.join('\n');
}

/** Lifts one plate out, or puts it back. The line stays in the source as a `;-` comment. */
export function toggleOmitted(source: string, code: string): string {
  const lines = source.split('\n');
  const want = codeOf(code);
  const gone = lines.findIndex((l) => REMOVED.test(l) && codeOf(l.replace(REMOVED, '')) === want);
  if (gone >= 0) {
    lines[gone] = lines[gone].replace(REMOVED, '  ');
    return lines.join('\n');
  }
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    if (codeOf(lines[i]) !== want) continue;
    lines[i] = `;- ${lines[i].trim()}`;
    return lines.join('\n');
  }
  return source;
}
export const isOmitted = (source: string, code: string) => source.split('\n').some((l) => REMOVED.test(l) && codeOf(l.replace(REMOVED, '')) === codeOf(code));

export interface RackRow {
  readonly line: number;
  readonly kind: 'code' | 'label' | 'todo' | 'gone';
  readonly text: string;
  readonly addr: number | null;
  /** Written by the player (not in the lesson's starter). */
  readonly own: boolean;
}

/** Plates of the rack: instructions, labels, the lesson's open places and what was lifted out. */
export function rackRows(levelId: string, source: string, lineToAddr: Readonly<Record<number, number>>): RackRow[] {
  const given = new Map<string, number>();
  for (const l of getRiscLevel(levelId).starterSource.split('\n')) if (codeOf(l)) given.set(codeOf(l), (given.get(codeOf(l)) ?? 0) + 1);
  const out: RackRow[] = [];
  let data = false;
  source.split('\n').forEach((raw, i) => {
    const line = i + 1;
    const code = codeOf(raw);
    if (/^\.(DATA|TEXT)/.test(code)) data = code.startsWith('.DATA');
    if (data || code.startsWith('.')) return;
    if (REMOVED.test(raw)) return void out.push({ line, kind: 'gone', text: raw.replace(REMOVED, '').replace(/;.*$/, '').trim(), addr: null, own: false });
    if (/^\s*;\s*TODO/.test(raw)) return void out.push({ line, kind: 'todo', text: raw.replace(/^\s*;\s*TODO\s*\d*\s*[:：]\s*/, ''), addr: null, own: false });
    if (!code) return;
    const left = given.get(code) ?? 0;
    if (left > 0) given.set(code, left - 1);
    out.push({ line, kind: code.endsWith(':') ? 'label' : 'code', text: raw.replace(/;.*$/, '').replace(/\s+/g, ' ').trim(), addr: lineToAddr[line] ?? null, own: left === 0 });
  });
  // an open place closes once something stands in it; R01 has three, one for each number it prints
  const own = out.filter((r) => r.own);
  let filled = levelId === 'R01' ? own.filter((r) => r.text.startsWith('OUT')).length : Math.min(1, own.length);
  return out.filter((r) => r.kind !== 'todo' || filled-- <= 0);
}

export function regText(value: number, as: WatchReg['as']): string {
  if (as === 'dec') return String(toI16(value));
  return toU16(value).toString(16).toUpperCase().padStart(as === 'hex' ? 4 : 3, '0');
}
