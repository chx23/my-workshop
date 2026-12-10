/**
 * V8: the Brookshear textbook machine (课本 Appendix C), exactly as used in the course.
 * 16 one-byte registers R0..RF, 256 one-byte memory cells, 2-byte instructions, op-codes 1..C.
 * Pure TS, immutable state (every step returns a new object). Spec: docs/specs/v8-machine.md.
 */

export const V8_MEM_SIZE = 256;
export const V8_REG_COUNT = 16;
export const V8_RUN_LIMIT = 1000;

export type V8Op = 'LOAD' | 'LOADI' | 'STORE' | 'MOVE' | 'ADD' | 'ADDF' | 'OR' | 'AND' | 'XOR' | 'ROT' | 'JUMP' | 'HALT' | 'INVALID';

/** Op-code nibble of each operation (INVALID covers 0, D, E, F). */
export const V8_OPCODE: Readonly<Record<Exclude<V8Op, 'INVALID'>, number>> = {
  LOAD: 0x1,
  LOADI: 0x2,
  STORE: 0x3,
  MOVE: 0x4,
  ADD: 0x5,
  ADDF: 0x6,
  OR: 0x7,
  AND: 0x8,
  XOR: 0x9,
  ROT: 0xa,
  JUMP: 0xb,
  HALT: 0xc,
};

const OP_BY_NIBBLE: readonly V8Op[] = ['INVALID', 'LOAD', 'LOADI', 'STORE', 'MOVE', 'ADD', 'ADDF', 'OR', 'AND', 'XOR', 'ROT', 'JUMP', 'HALT', 'INVALID', 'INVALID', 'INVALID'];

export interface V8Instruction {
  readonly word: number;
  readonly opcode: number;
  readonly op: V8Op;
  /** The three operand nibbles (second, third, fourth hex digit). */
  readonly r: number;
  readonly s: number;
  readonly t: number;
  /** Last byte (XY), used by LOAD / LOADI / STORE / JUMP. */
  readonly xy: number;
  /** False for op-codes 0/D/E/F and for a non-zero padding nibble in 0RS, R0X, 000. */
  readonly valid: boolean;
}

export const hex2 = (n: number): string => (n & 0xff).toString(16).toUpperCase().padStart(2, '0');
export const hex4 = (n: number): string => (n & 0xffff).toString(16).toUpperCase().padStart(4, '0');
const nib = (n: number): string => (n & 0xf).toString(16).toUpperCase();

export function decodeV8(word: number): V8Instruction {
  const w = word & 0xffff;
  const opcode = (w >> 12) & 0xf;
  const r = (w >> 8) & 0xf;
  const s = (w >> 4) & 0xf;
  const t = w & 0xf;
  const op = OP_BY_NIBBLE[opcode];
  let valid = op !== 'INVALID';
  if (op === 'MOVE' && r !== 0) valid = false;
  if (op === 'ROT' && s !== 0) valid = false;
  if (op === 'HALT' && (w & 0xfff) !== 0) valid = false;
  return { word: w, opcode, op, r, s, t, xy: w & 0xff, valid };
}

export interface V8Fields {
  readonly op: Exclude<V8Op, 'INVALID'>;
  readonly r?: number;
  readonly s?: number;
  readonly t?: number;
  readonly xy?: number;
}

/** Encodes operands into a 16-bit word. MOVE takes r = source, s = destination (课本 40RS). ROT takes t = X. */
export function encodeV8(f: V8Fields): number {
  const opc = V8_OPCODE[f.op];
  const r = (f.r ?? 0) & 0xf;
  const s = (f.s ?? 0) & 0xf;
  const t = (f.t ?? 0) & 0xf;
  const xy = (f.xy ?? 0) & 0xff;
  switch (f.op) {
    case 'LOAD':
    case 'LOADI':
    case 'STORE':
    case 'JUMP':
      return (opc << 12) | (r << 8) | xy;
    case 'MOVE':
      return (opc << 12) | (r << 4) | s;
    case 'ROT':
      return (opc << 12) | (r << 8) | t;
    case 'HALT':
      return 0xc000;
    default:
      return (opc << 12) | (r << 8) | (s << 4) | t;
  }
}

/** Mnemonic text accepted back by assembleV8 (e.g. `LOAD R5, [6C]`). */
export function formatV8(ins: V8Instruction): string {
  const R = (n: number) => `R${nib(n)}`;
  switch (ins.op) {
    case 'LOAD':
      return `LOAD ${R(ins.r)}, [${hex2(ins.xy)}]`;
    case 'LOADI':
      return `LOAD ${R(ins.r)}, ${hex2(ins.xy)}`;
    case 'STORE':
      return `STORE ${R(ins.r)}, [${hex2(ins.xy)}]`;
    case 'MOVE':
      return `MOVE ${R(ins.s)}, ${R(ins.t)}`;
    case 'ADD':
    case 'ADDF':
    case 'OR':
    case 'AND':
    case 'XOR':
      return `${ins.op} ${R(ins.r)}, ${R(ins.s)}, ${R(ins.t)}`;
    case 'ROT':
      return `ROT ${R(ins.r)}, ${nib(ins.t)}`;
    case 'JUMP':
      return ins.r === 0 ? `JUMP ${hex2(ins.xy)}` : `JUMP ${R(ins.r)}, ${hex2(ins.xy)}`;
    case 'HALT':
      return 'HALT';
    default:
      return `?? ${hex4(ins.word)}`;
  }
}

/** One plain Chinese sentence, in the wording of the course table. */
export function describeV8(ins: V8Instruction): string {
  const R = (n: number) => `R${nib(n)}`;
  if (!ins.valid) {
    if (ins.op === 'INVALID') return `操作码 ${nib(ins.opcode)} 不在 1–C 之内，不是合法指令`;
    return `格式不对：${nib(ins.opcode)} 号指令的占位数字必须是 0`;
  }
  switch (ins.op) {
    case 'LOAD':
      return `把地址 ${hex2(ins.xy)} 里的内容装入 ${R(ins.r)}`;
    case 'LOADI':
      return `把数 ${hex2(ins.xy)} 直接装入 ${R(ins.r)}`;
    case 'STORE':
      return `把 ${R(ins.r)} 的内容存到地址 ${hex2(ins.xy)}`;
    case 'MOVE':
      return `把 ${R(ins.s)} 的内容复制到 ${R(ins.t)}`;
    case 'ADD':
      return `${R(ins.r)} ← ${R(ins.s)} + ${R(ins.t)}（补码整数加法）`;
    case 'ADDF':
      return `${R(ins.r)} ← ${R(ins.s)} + ${R(ins.t)}（浮点加法）`;
    case 'OR':
      return `${R(ins.r)} ← ${R(ins.s)} OR ${R(ins.t)}`;
    case 'AND':
      return `${R(ins.r)} ← ${R(ins.s)} AND ${R(ins.t)}`;
    case 'XOR':
      return `${R(ins.r)} ← ${R(ins.s)} XOR ${R(ins.t)}`;
    case 'ROT':
      return `把 ${R(ins.r)} 循环右移 ${ins.t} 位`;
    case 'JUMP':
      return ins.r === 0 ? `无条件跳到地址 ${hex2(ins.xy)}` : `若 ${R(ins.r)} 等于 R0，就跳到地址 ${hex2(ins.xy)}`;
    case 'HALT':
      return '停机';
    default:
      return '';
  }
}

/* ---------------- 8-bit arithmetic helpers ---------------- */

export function rotateRight8(value: number, times: number): number {
  const v = value & 0xff;
  const n = times % 8;
  return ((v >>> n) | (v << (8 - n))) & 0xff;
}

/** Decodes the course's 8-bit float: sign | 3-bit excess-4 exponent | 4-bit mantissa (0.mmmm × 2^(e−4)). */
export function decodeV8Float(byte: number): number {
  const b = byte & 0xff;
  const sign = b & 0x80 ? -1 : 1;
  const exp = ((b >> 4) & 0x7) - 4;
  const mant = (b & 0xf) / 16;
  return sign * mant * 2 ** exp;
}

/** Encodes a real number into the 8-bit float, normalising and truncating extra mantissa bits (课本的截断误差). */
export function encodeV8Float(value: number): number {
  if (value === 0 || !Number.isFinite(value)) return 0;
  const sign = value < 0 ? 0x80 : 0;
  let mag = Math.abs(value);
  let exp = 0;
  while (mag >= 1) {
    mag /= 2;
    exp += 1;
  }
  while (mag < 0.5) {
    mag *= 2;
    exp -= 1;
  }
  if (exp > 3) return sign | 0x7f; // overflow: clamp to the largest magnitude (7.5)
  if (exp < -4) return 0; // underflow
  const mant = Math.floor(mag * 16) & 0xf;
  return sign | ((exp + 4) << 4) | mant;
}

/* ---------------- machine ---------------- */

export type V8Phase = 'FETCH' | 'DECODE' | 'EXECUTE';

/** What one executed instruction changed (the answer to the classic “predict each step” question). */
export type V8Effect =
  | { readonly kind: 'reg'; readonly index: number; readonly value: number }
  | { readonly kind: 'mem'; readonly addr: number; readonly value: number }
  | { readonly kind: 'jump'; readonly taken: boolean; readonly target: number }
  | { readonly kind: 'halt' };

export interface V8Trace {
  readonly phase: V8Phase | 'IDLE';
  readonly readRegs: readonly number[];
  readonly writeReg: number | null;
  /** Memory cells touched by this phase (two for a fetch). */
  readonly memAddrs: readonly number[];
  readonly memKind: 'read' | 'write' | null;
  readonly summary: string;
}

export interface V8Fault {
  readonly code: 'INVALID_INSTRUCTION' | 'STEP_LIMIT';
  readonly message: string;
  readonly pc: number;
}

export interface V8State {
  readonly regs: readonly number[];
  readonly mem: readonly number[];
  readonly pc: number;
  readonly ir: number;
  /** Address the instruction in IR was fetched from. */
  readonly irAddr: number | null;
  /** Next phase stepV8Phase will perform. */
  readonly phase: V8Phase;
  readonly decoded: V8Instruction | null;
  readonly halted: boolean;
  readonly fault: V8Fault | null;
  readonly steps: number;
  readonly cycles: number;
  readonly trace: V8Trace;
  readonly lastEffect: V8Effect | null;
}

export interface CreateV8Options {
  readonly memory?: Readonly<Record<number, number>> | readonly number[];
  readonly regs?: Readonly<Record<number, number>>;
  readonly pc?: number;
}

const IDLE_TRACE: V8Trace = { phase: 'IDLE', readRegs: [], writeReg: null, memAddrs: [], memKind: null, summary: '尚未开始' };

export function createV8(opts: CreateV8Options = {}): V8State {
  const mem = new Array<number>(V8_MEM_SIZE).fill(0);
  if (Array.isArray(opts.memory)) {
    (opts.memory as readonly number[]).forEach((v, i) => {
      if (i < V8_MEM_SIZE) mem[i] = v & 0xff;
    });
  } else if (opts.memory) {
    for (const [k, v] of Object.entries(opts.memory)) {
      const a = Number(k);
      if (Number.isInteger(a) && a >= 0 && a < V8_MEM_SIZE) mem[a] = (v as number) & 0xff;
    }
  }
  const regs = new Array<number>(V8_REG_COUNT).fill(0);
  if (opts.regs) for (const [k, v] of Object.entries(opts.regs)) regs[Number(k) & 0xf] = v & 0xff;
  return {
    regs,
    mem,
    pc: (opts.pc ?? 0) & 0xff,
    ir: 0,
    irAddr: null,
    phase: 'FETCH',
    decoded: null,
    halted: false,
    fault: null,
    steps: 0,
    cycles: 0,
    trace: IDLE_TRACE,
    lastEffect: null,
  };
}

/** Advances one phase of the machine cycle: FETCH (IR ← 2 bytes, PC += 2) → DECODE → EXECUTE. */
export function stepV8Phase(state: V8State): V8State {
  if (state.halted) return state;
  if (state.phase === 'FETCH') {
    const a = state.pc;
    const b = (a + 1) & 0xff;
    const ir = (state.mem[a] << 8) | state.mem[b];
    return {
      ...state,
      ir,
      irAddr: a,
      pc: (a + 2) & 0xff,
      decoded: null,
      phase: 'DECODE',
      cycles: state.cycles + 1,
      trace: { phase: 'FETCH', readRegs: [], writeReg: null, memAddrs: [a, b], memKind: 'read', summary: `取指：IR ← ${hex4(ir)}（地址 ${hex2(a)}、${hex2(b)}），PC ← ${hex2(a + 2)}` },
    };
  }
  if (state.phase === 'DECODE') {
    const d = decodeV8(state.ir);
    if (!d.valid) {
      const fault: V8Fault = { code: 'INVALID_INSTRUCTION', message: `${hex4(state.ir)}：${describeV8(d)}`, pc: state.irAddr ?? state.pc };
      return { ...state, decoded: d, halted: true, fault, cycles: state.cycles + 1, trace: { ...IDLE_TRACE, phase: 'DECODE', summary: `译码失败：${fault.message}` } };
    }
    return { ...state, decoded: d, phase: 'EXECUTE', cycles: state.cycles + 1, trace: { ...IDLE_TRACE, phase: 'DECODE', summary: `译码：${hex4(d.word)} = ${formatV8(d)}，${describeV8(d)}` } };
  }
  return execute(state, state.decoded ?? decodeV8(state.ir));
}

function execute(state: V8State, d: V8Instruction): V8State {
  const regs = [...state.regs];
  let mem = state.mem;
  let pc = state.pc;
  let halted = false;
  let effect: V8Effect;
  let trace: V8Trace;
  const base = { phase: 'EXECUTE' as const, readRegs: [] as number[], writeReg: null as number | null, memAddrs: [] as number[], memKind: null as 'read' | 'write' | null };
  const R = (n: number) => `R${nib(n)}`;
  const setReg = (i: number, v: number) => {
    regs[i] = v & 0xff;
    effect = { kind: 'reg', index: i, value: regs[i] };
  };
  switch (d.op) {
    case 'LOAD':
      setReg(d.r, state.mem[d.xy]);
      trace = { ...base, writeReg: d.r, memAddrs: [d.xy], memKind: 'read', summary: `${R(d.r)} ← 内存[${hex2(d.xy)}] = ${hex2(regs[d.r])}` };
      break;
    case 'LOADI':
      setReg(d.r, d.xy);
      trace = { ...base, writeReg: d.r, summary: `${R(d.r)} ← ${hex2(d.xy)}` };
      break;
    case 'STORE': {
      const next = [...state.mem];
      next[d.xy] = state.regs[d.r];
      mem = next;
      effect = { kind: 'mem', addr: d.xy, value: next[d.xy] };
      trace = { ...base, readRegs: [d.r], memAddrs: [d.xy], memKind: 'write', summary: `内存[${hex2(d.xy)}] ← ${R(d.r)} = ${hex2(next[d.xy])}` };
      break;
    }
    case 'MOVE':
      setReg(d.t, state.regs[d.s]);
      trace = { ...base, readRegs: [d.s], writeReg: d.t, summary: `${R(d.t)} ← ${R(d.s)} = ${hex2(regs[d.t])}` };
      break;
    case 'ADD':
      setReg(d.r, state.regs[d.s] + state.regs[d.t]);
      trace = { ...base, readRegs: [d.s, d.t], writeReg: d.r, summary: `${R(d.r)} ← ${hex2(state.regs[d.s])} + ${hex2(state.regs[d.t])} = ${hex2(regs[d.r])}（只留低 8 位）` };
      break;
    case 'ADDF':
      setReg(d.r, encodeV8Float(decodeV8Float(state.regs[d.s]) + decodeV8Float(state.regs[d.t])));
      trace = { ...base, readRegs: [d.s, d.t], writeReg: d.r, summary: `${R(d.r)} ← 浮点 ${decodeV8Float(state.regs[d.s])} + ${decodeV8Float(state.regs[d.t])} → ${hex2(regs[d.r])}` };
      break;
    case 'OR':
    case 'AND':
    case 'XOR': {
      const a = state.regs[d.s];
      const b = state.regs[d.t];
      setReg(d.r, d.op === 'OR' ? a | b : d.op === 'AND' ? a & b : a ^ b);
      trace = { ...base, readRegs: [d.s, d.t], writeReg: d.r, summary: `${R(d.r)} ← ${hex2(a)} ${d.op} ${hex2(b)} = ${hex2(regs[d.r])}` };
      break;
    }
    case 'ROT':
      setReg(d.r, rotateRight8(state.regs[d.r], d.t));
      trace = { ...base, readRegs: [d.r], writeReg: d.r, summary: `${R(d.r)} 循环右移 ${d.t} 位 = ${hex2(regs[d.r])}` };
      break;
    case 'JUMP': {
      const taken = state.regs[d.r] === state.regs[0];
      if (taken) pc = d.xy;
      effect = { kind: 'jump', taken, target: pc };
      trace = { ...base, readRegs: d.r === 0 ? [0] : [d.r, 0], summary: taken ? `${R(d.r)} = R0，跳到 ${hex2(d.xy)}` : `${R(d.r)} ≠ R0，不跳，继续 ${hex2(pc)}` };
      break;
    }
    case 'HALT':
    default:
      halted = true;
      effect = { kind: 'halt' };
      trace = { ...base, summary: '停机' };
      break;
  }
  return {
    ...state,
    regs,
    mem,
    pc,
    halted,
    phase: 'FETCH',
    steps: state.steps + 1,
    cycles: state.cycles + 1,
    trace: trace!,
    lastEffect: effect!,
  };
}

/** Finishes the current instruction (from whichever phase it is in). */
export function stepV8(state: V8State): V8State {
  let s = state;
  for (let i = 0; i < 3 && !s.halted; i += 1) {
    const wasExecute = s.phase === 'EXECUTE';
    s = stepV8Phase(s);
    if (wasExecute) break;
  }
  return s;
}

/** Runs until HALT, a fault, or `limit` instructions (then faults with STEP_LIMIT). */
export function runV8(state: V8State, limit = V8_RUN_LIMIT): V8State {
  let s = state;
  let n = 0;
  while (!s.halted && n < limit) {
    s = stepV8(s);
    n += 1;
  }
  if (!s.halted) {
    s = { ...s, halted: true, fault: { code: 'STEP_LIMIT', message: `执行了 ${limit} 条指令还没停机，可能是死循环`, pc: s.pc } };
  }
  return s;
}

/** The location an instruction writes to, known before it runs (used to check predictions). */
export function effectTarget(d: V8Instruction): 'reg' | 'mem' | 'jump' | 'halt' | null {
  if (!d.valid) return null;
  if (d.op === 'STORE') return 'mem';
  if (d.op === 'JUMP') return 'jump';
  if (d.op === 'HALT') return 'halt';
  return 'reg';
}

/* ---------------- assembler / loader ---------------- */

export interface V8Diagnostic {
  readonly line: number;
  readonly message: string;
}

export interface V8Program {
  readonly ok: boolean;
  /** Bytes written by the source, keyed by address. */
  readonly bytes: Readonly<Record<number, number>>;
  /** Address of the first byte of the first line that emits code. */
  readonly start: number;
  /** 1-based source line → address of its first byte. */
  readonly lineToAddr: Readonly<Record<number, number>>;
  /** Address → 1-based source line (both bytes of an instruction map to its line). */
  readonly addrToLine: Readonly<Record<number, number>>;
  readonly diagnostics: readonly V8Diagnostic[];
}

const REG_RE = /^R([0-9A-F])$/i;
const HEX_RE = /^(?:0x|#)?([0-9A-F]{1,2})$/i;

function parseReg(tok: string): number | null {
  const m = REG_RE.exec(tok.trim());
  return m ? parseInt(m[1], 16) : null;
}

function parseByte(tok: string): number | null {
  const m = HEX_RE.exec(tok.trim());
  return m ? parseInt(m[1], 16) : null;
}

function parseMnemonic(text: string): { word: number } | { error: string } {
  const m = /^([A-Za-z]+)\s*(.*)$/.exec(text);
  if (!m) return { error: '看不懂这一行' };
  const name = m[1].toUpperCase();
  const args = m[2].trim() === '' ? [] : m[2].split(',').map((a) => a.trim());
  const need = (n: number) => (args.length === n ? null : `${name} 需要 ${n} 个操作数，这里有 ${args.length} 个`);
  const reg = (i: number) => parseReg(args[i]);
  const mem = (i: number) => {
    const mm = /^\[\s*(.+?)\s*\]$/.exec(args[i]);
    return mm ? parseByte(mm[1]) : null;
  };
  switch (name) {
    case 'LOAD': {
      const e = need(2);
      if (e) return { error: e };
      const r = reg(0);
      if (r === null) return { error: `“${args[0]}” 不是寄存器（R0–RF）` };
      const addr = mem(1);
      if (addr !== null) return { word: encodeV8({ op: 'LOAD', r, xy: addr }) };
      const imm = parseByte(args[1]);
      if (imm === null) return { error: `“${args[1]}” 不是 1 字节十六进制数或 [地址]` };
      return { word: encodeV8({ op: 'LOADI', r, xy: imm }) };
    }
    case 'STORE': {
      const e = need(2);
      if (e) return { error: e };
      const r = reg(0);
      const addr = mem(1);
      if (r === null) return { error: `“${args[0]}” 不是寄存器（R0–RF）` };
      if (addr === null) return { error: 'STORE 的第二个操作数要写成 [地址]' };
      return { word: encodeV8({ op: 'STORE', r, xy: addr }) };
    }
    case 'MOVE': {
      const e = need(2);
      if (e) return { error: e };
      const r = reg(0);
      const s = reg(1);
      if (r === null || s === null) return { error: 'MOVE 的两个操作数都要是寄存器' };
      return { word: encodeV8({ op: 'MOVE', r, s }) };
    }
    case 'ADD':
    case 'ADDF':
    case 'OR':
    case 'AND':
    case 'XOR': {
      const e = need(3);
      if (e) return { error: e };
      const [r, s, t] = [reg(0), reg(1), reg(2)];
      if (r === null || s === null || t === null) return { error: `${name} 的三个操作数都要是寄存器` };
      return { word: encodeV8({ op: name, r, s, t }) };
    }
    case 'ROT':
    case 'ROTATE': {
      const e = need(2);
      if (e) return { error: e };
      const r = reg(0);
      const x = parseByte(args[1]);
      if (r === null) return { error: `“${args[0]}” 不是寄存器（R0–RF）` };
      if (x === null || x > 0xf) return { error: '循环移位次数要是 0–F' };
      return { word: encodeV8({ op: 'ROT', r, t: x }) };
    }
    case 'JUMP':
    case 'JMP': {
      if (args.length === 1) {
        const xy = parseByte(args[0]);
        if (xy === null) return { error: `“${args[0]}” 不是地址` };
        return { word: encodeV8({ op: 'JUMP', r: 0, xy }) };
      }
      const e = need(2);
      if (e) return { error: e };
      const r = reg(0);
      const xy = parseByte(args[1]);
      if (r === null || xy === null) return { error: 'JUMP 写成 JUMP Rr, XY 或 JUMP XY' };
      return { word: encodeV8({ op: 'JUMP', r, xy }) };
    }
    case 'HALT':
      return args.length === 0 ? { word: 0xc000 } : { error: 'HALT 不带操作数' };
    default:
      return { error: `不认识的指令 “${m[1]}”` };
  }
}

/**
 * Loads V8 source. Each line may start with `XY:` (address), then either hex (`156C`, `15 6C`, `05`)
 * or a mnemonic (`LOAD R5, [6C]`). `;` or `//` start a comment. `?` marks a blank still to be filled.
 */
export function assembleV8(source: string, defaultStart = 0): V8Program {
  const bytes: Record<number, number> = {};
  const lineToAddr: Record<number, number> = {};
  const addrToLine: Record<number, number> = {};
  const diagnostics: V8Diagnostic[] = [];
  let addr = defaultStart & 0xff;
  let start: number | null = null;
  const lines = source.split('\n');
  lines.forEach((raw, idx) => {
    const lineNo = idx + 1;
    let text = raw.replace(/(;|\/\/).*$/, '').trim();
    if (!text) return;
    const am = /^([0-9A-F]{1,2})\s*:\s*(.*)$/i.exec(text);
    if (am) {
      addr = parseInt(am[1], 16);
      text = am[2].trim();
      if (!text) return;
    }
    if (text.includes('?')) {
      diagnostics.push({ line: lineNo, message: '这里还有 ?? 没有填写' });
      lineToAddr[lineNo] = addr;
      addr = (addr + Math.max(1, Math.ceil(text.replace(/\s+/g, '').length / 2))) & 0xff;
      return;
    }
    let out: number[] = [];
    const compact = text.replace(/\s+/g, '');
    if (/^([0-9A-F]{2})+$/i.test(compact) && (/^[0-9A-F\s]+$/i.test(text))) {
      for (let i = 0; i < compact.length; i += 2) out.push(parseInt(compact.slice(i, i + 2), 16));
    } else {
      const res = parseMnemonic(text);
      if ('error' in res) {
        diagnostics.push({ line: lineNo, message: res.error });
        return;
      }
      out = [res.word >> 8, res.word & 0xff];
    }
    if (start === null) start = addr;
    lineToAddr[lineNo] = addr;
    let clashed = false;
    for (const b of out) {
      if (bytes[addr] !== undefined && !clashed) {
        clashed = true;
        diagnostics.push({ line: lineNo, message: `地址 ${hex2(addr)} 被写了两次` });
      }
      bytes[addr] = b;
      addrToLine[addr] = lineNo;
      addr = (addr + 1) & 0xff;
    }
  });
  return { ok: diagnostics.length === 0, bytes, start: start ?? defaultStart, lineToAddr, addrToLine, diagnostics };
}

/** Boots a machine from a loaded program plus extra memory (e.g. input data) and starting PC. */
export function bootV8(program: V8Program, opts: { pc?: number; memory?: Readonly<Record<number, number>>; regs?: Readonly<Record<number, number>> } = {}): V8State {
  return createV8({ memory: { ...program.bytes, ...(opts.memory ?? {}) }, regs: opts.regs, pc: opts.pc ?? program.start });
}
