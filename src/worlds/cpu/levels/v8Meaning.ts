import { decodeV8, hex2, stepV8, type V8Instruction, type V8Op, type V8State } from '../engine/v8.ts';

/** How the machine reads a word, digit by digit, in the player's language. */

export const OP_NAMES: Readonly<Record<V8Op, string>> = {
  LOAD: '装入内容',
  LOADI: '装入这个数',
  STORE: '存到内存',
  MOVE: '复制',
  ADD: '补码相加',
  ADDF: '浮点相加',
  OR: '按位或',
  AND: '按位与',
  XOR: '按位异或',
  ROT: '循环右移',
  JUMP: '相等就跳',
  HALT: '停机',
  INVALID: '没有这个号',
};

export interface Field {
  /** First and last digit it covers, 0 for the leftmost. */
  readonly from: number;
  readonly to: number;
  readonly text: string;
  readonly tone: 'hot' | 'plain' | 'bad' | 'blank';
}

const R = (n: number) => `R${n.toString(16).toUpperCase()}`;
/** The nameplates over the four digits. A two-digit address takes one wide plate. */
export function fieldsOf(word: number): Field[] {
  const d = decodeV8(word);
  const op: Field = { from: 0, to: 0, text: OP_NAMES[d.op], tone: d.op === 'INVALID' ? 'bad' : 'hot' };
  const at = (from: number, text: string, to = from): Field => ({ from, to, text, tone: 'plain' });
  const zero = (from: number, v: number): Field => ({ from, to: from, text: v === 0 ? '占位 0' : '这里要是 0', tone: v === 0 ? 'blank' : 'bad' });
  switch (d.op) {
    case 'LOAD':
      return [op, at(1, `放进 ${R(d.r)}`), at(2, `地址 ${hex2(d.xy)} 的内容`, 3)];
    case 'LOADI':
      return [op, at(1, `放进 ${R(d.r)}`), at(2, `数 ${hex2(d.xy)}`, 3)];
    case 'STORE':
      return [op, at(1, `取自 ${R(d.r)}`), at(2, `存到地址 ${hex2(d.xy)}`, 3)];
    case 'MOVE':
      return [op, zero(1, d.r), at(2, `从 ${R(d.s)}`), at(3, `到 ${R(d.t)}`)];
    case 'ADD':
    case 'ADDF':
    case 'OR':
    case 'AND':
    case 'XOR':
      return [op, at(1, `结果 ${R(d.r)}`), at(2, `取 ${R(d.s)}`), at(3, `取 ${R(d.t)}`)];
    case 'ROT':
      return [op, at(1, `转动 ${R(d.r)}`), zero(2, d.s), at(3, `${d.t} 位`)];
    case 'JUMP':
      return [op, at(1, d.r === 0 ? '不用比' : `${R(d.r)} 比 R0`), at(2, `跳到地址 ${hex2(d.xy)}`, 3)];
    case 'HALT':
      return [op, zero(1, d.r), zero(2, d.s), zero(3, d.t)];
    default:
      return [op, { from: 1, to: 3, text: '后面三位没人看', tone: 'blank' }];
  }
}

export interface Stop {
  readonly name: string;
  readonly value: number;
}
export interface Flow {
  readonly sources: readonly Stop[];
  /** What happens between the sources and the destination. */
  readonly through: string;
  readonly to: { readonly name: string; readonly before: number; readonly after: number } | null;
}

/** Where the data of the next instruction comes from and where it lands, found by running it. */
export function flowOf(before: V8State): Flow & { readonly ins: V8Instruction; readonly after: V8State } {
  const after = stepV8(before);
  const ins = after.decoded ?? decodeV8((before.mem[before.pc] << 8) | before.mem[(before.pc + 1) & 0xff]);
  const { trace, lastEffect: e } = after;
  const sources: Stop[] = trace.readRegs.map((r) => ({ name: R(r), value: before.regs[r] }));
  if (trace.memKind === 'read') sources.push(...trace.memAddrs.map((a) => ({ name: `内存 ${hex2(a)}`, value: before.mem[a] })));
  if (ins.op === 'LOADI') sources.push({ name: '指令里的数', value: ins.xy });
  const through = !ins.valid ? '停住' : ins.op === 'JUMP' ? (e?.kind === 'jump' && e.taken ? '相等' : '不等') : ins.op === 'ROT' ? `循环右移 ${ins.t} 位` : ({ ADD: '＋', ADDF: '浮点＋', OR: '或', AND: '与', XOR: '异或' } as Partial<Record<V8Op, string>>)[ins.op] ?? '';
  const to =
    e?.kind === 'reg'
      ? { name: R(e.index), before: before.regs[e.index], after: e.value }
      : e?.kind === 'mem'
        ? { name: `内存 ${hex2(e.addr)}`, before: before.mem[e.addr], after: e.value }
        : e?.kind === 'jump'
          ? { name: 'PC', before: (before.pc + 2) & 0xff, after: e.target }
          : null;
  return { ins, sources, through, to, after };
}
