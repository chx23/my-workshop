/**
 * CS-RISC-16 Frozen ISA Constants, Encoding/Decoding, Formatting & 16-Color MMIO Palette.
 * Strictly conforms to docs/specs/cs-risc-isa.md.
 * Exported for both Wave 1 (src/computing/risc/) and Wave 2 (src/computing/compiler/).
 */

export const MEM_MAP = {
  SIZE: 4096,
  ADDR_MASK: 0xfff,
  CODE_START: 0x000,
  CODE_END: 0x5ff,
  DATA_START: 0x600,
  DATA_END: 0x9ff,
  STACK_START: 0xa00,
  STACK_END: 0xdff,
  STACK_INIT_SP: 0xdff,
  STACK_INIT_FP: 0xdff,
  MMIO_START: 0xe00,
  MMIO_END: 0xfff,
  MMIO_OUT_NUM: 0xe00,
  MMIO_OUT_CHAR: 0xe01,
  MMIO_IN: 0xe02,
  MMIO_RESERVED_START: 0xe03,
  MMIO_RESERVED_END: 0xeff,
  FB_START: 0xf00,
  FB_END: 0xfff,
  FB_WIDTH: 16,
  FB_HEIGHT: 16,
  FB_PIXELS: 256,
} as const;

export const REG = {
  R0: 0,
  R1: 1,
  R2: 2,
  R3: 3,
  R4: 4,
  R5: 5,
  R6: 6,
  R7: 7,
  SP: 8,
  FP: 9,
  PC: 10,
} as const;

export type RegId = (typeof REG)[keyof typeof REG];

export const REG_COUNT = 11;

export const REG_NAMES = [
  'R0',
  'R1',
  'R2',
  'R3',
  'R4',
  'R5',
  'R6',
  'R7',
  'SP',
  'FP',
  'PC',
] as const;

export type RegName = (typeof REG_NAMES)[number];

const REG_LOOKUP: Readonly<Record<string, RegId>> = {
  R0: REG.R0,
  R1: REG.R1,
  R2: REG.R2,
  R3: REG.R3,
  R4: REG.R4,
  R5: REG.R5,
  R6: REG.R6,
  R7: REG.R7,
  SP: REG.SP,
  FP: REG.FP,
  PC: REG.PC,
};

export function parseRegister(token: string): RegId | null {
  const key = token.trim().toUpperCase();
  const reg = REG_LOOKUP[key];
  return reg === undefined ? null : reg;
}

export function isAddressRegister(reg: RegId): boolean {
  return reg === REG.SP || reg === REG.FP || reg === REG.PC;
}

export function isValidRegId(n: number): n is RegId {
  return Number.isInteger(n) && n >= 0 && n < REG_COUNT;
}

export const OPCODES = {
  NOP: 0x00,
  HLT: 0x01,
  MOVI: 0x02,
  MOV: 0x03,
  LD: 0x04,
  ST: 0x05,
  LDR: 0x06,
  STR: 0x07,
  ADD: 0x08,
  SUB: 0x09,
  MUL: 0x0a,
  DIV: 0x0b,
  AND: 0x0c,
  OR: 0x0d,
  XOR: 0x0e,
  NOT: 0x0f,
  SHIFT: 0x10,
  CMP: 0x11,
  JMP: 0x12,
  JCC: 0x13,
  PUSH: 0x14,
  POP: 0x15,
  CALL: 0x16,
  RET: 0x17,
} as const;

export type Opcode = (typeof OPCODES)[keyof typeof OPCODES];

export const MAX_VALID_OPCODE = 0x17;

export const SHIFT_MODES = {
  SHL: 0,
  SHR: 1,
  SAR: 2,
  ROR: 3,
} as const;

export type ShiftMode = (typeof SHIFT_MODES)[keyof typeof SHIFT_MODES];

export const SHIFT_MODE_NAMES = ['SHL', 'SHR', 'SAR', 'ROR'] as const;

export const JCC_MODES = {
  JZ: 0,
  JNZ: 1,
  JL: 2,
  JGE: 3,
} as const;

export type JccMode = (typeof JCC_MODES)[keyof typeof JCC_MODES];

export const JCC_MODE_NAMES = ['JZ', 'JNZ', 'JL', 'JGE'] as const;

export type Mnemonic =
  | 'NOP'
  | 'HLT'
  | 'MOVI'
  | 'MOV'
  | 'LD'
  | 'ST'
  | 'LDR'
  | 'STR'
  | 'ADD'
  | 'SUB'
  | 'MUL'
  | 'DIV'
  | 'AND'
  | 'OR'
  | 'XOR'
  | 'NOT'
  | 'SHL'
  | 'SHR'
  | 'SAR'
  | 'ROR'
  | 'CMP'
  | 'JMP'
  | 'JZ'
  | 'JNZ'
  | 'JL'
  | 'JGE'
  | 'PUSH'
  | 'POP'
  | 'CALL'
  | 'RET'
  | 'OUT';

/**
 * 16-color MMIO framebuffer palette for 0xF00..0xFFF (4-bit color index 0..15).
 * Index 0 is the canvas background color.
 */
export const PALETTE_16 = [
  '#111827', // 0: Canvas Dark / Off
  '#F8FAFC', // 1: White
  '#EF4444', // 2: Crimson Red
  '#10B981', // 3: Emerald Green
  '#3B82F6', // 4: Steel Blue
  '#F59E0B', // 5: Amber Gold
  '#06B6D4', // 6: Cyan
  '#A855F7', // 7: Violet
  '#F97316', // 8: Orange
  '#84CC16', // 9: Lime
  '#38BDF8', // 10: Sky Blue
  '#F43F5E', // 11: Rose Pink
  '#14B8A6', // 12: Teal
  '#6366F1', // 13: Indigo
  '#CBD5E1', // 14: Light Slate
  '#64748B', // 15: Muted Slate
] as const;

export const PALETTE_16_NAMES = [
  '底色',
  '纯白',
  '绯红',
  '翡翠',
  '钢蓝',
  '琥珀',
  '青色',
  '紫罗兰',
  '橙红',
  '青柠',
  '天蓝',
  '玫红',
  '碧绿',
  '靛蓝',
  '浅灰',
  '岩灰',
] as const;

export function toU16(value: number): number {
  return value & 0xffff;
}

export function toI16(value: number): number {
  const u = value & 0xffff;
  return u >= 0x8000 ? u - 0x10000 : u;
}

export function toU12(value: number): number {
  return value & 0xfff;
}

export function toI12(value: number): number {
  const u = value & 0xfff;
  return u >= 0x800 ? u - 0x1000 : u;
}

export function formatHex12(value: number): string {
  return `0x${(value & 0xfff).toString(16).toUpperCase().padStart(3, '0')}`;
}

export function formatHex16(value: number): string {
  return `0x${(value & 0xffff).toString(16).toUpperCase().padStart(4, '0')}`;
}

export function formatHex32(value: number): string {
  return `0x${(value >>> 0).toString(16).toUpperCase().padStart(8, '0')}`;
}

export interface InstructionFields {
  readonly opcode: Opcode;
  readonly rd?: RegId;
  readonly rs1?: RegId;
  readonly rs2?: RegId;
  readonly mode?: number;
  readonly imm12?: number;
  readonly imm16?: number;
}

export interface DecodedInstruction {
  readonly word: number;
  readonly opcode: number;
  readonly mnemonic: Exclude<Mnemonic, 'OUT'> | 'INVALID';
  readonly format: 'A' | 'B';
  readonly rd: number;
  readonly rs1: number;
  readonly rs2: number;
  readonly mode: number;
  readonly imm12: number;
  readonly signedImm12: number;
  readonly imm16: number;
  readonly valid: boolean;
}

/**
 * Encodes an instruction into a 32-bit unsigned CS-RISC-16 machine word.
 * Format B (MOVI): [op:6][rd:4][0:6][imm16:16]
 * Format A (all others): [op:6][rd:4][rs1:4][rs2:4][md:2][imm12:12]
 */
export function encodeInstruction(fields: InstructionFields): number {
  const op = fields.opcode & 0x3f;
  const rd = (fields.rd ?? 0) & 0xf;

  if (op === OPCODES.MOVI) {
    const imm16 = (fields.imm16 ?? fields.imm12 ?? 0) & 0xffff;
    return (((op << 26) | (rd << 22) | imm16) >>> 0);
  }

  const rs1 = (fields.rs1 ?? 0) & 0xf;
  const rs2 = (fields.rs2 ?? 0) & 0xf;
  const mode = (fields.mode ?? 0) & 0x3;
  const imm12 = (fields.imm12 ?? 0) & 0xfff;
  return (((op << 26) | (rd << 22) | (rs1 << 18) | (rs2 << 14) | (mode << 12) | imm12) >>> 0);
}

const OPCODE_MNEMONICS: Readonly<Record<number, Exclude<Mnemonic, 'OUT' | 'SHL' | 'SHR' | 'SAR' | 'ROR' | 'JZ' | 'JNZ' | 'JL' | 'JGE'>>> = {
  [OPCODES.NOP]: 'NOP',
  [OPCODES.HLT]: 'HLT',
  [OPCODES.MOVI]: 'MOVI',
  [OPCODES.MOV]: 'MOV',
  [OPCODES.LD]: 'LD',
  [OPCODES.ST]: 'ST',
  [OPCODES.LDR]: 'LDR',
  [OPCODES.STR]: 'STR',
  [OPCODES.ADD]: 'ADD',
  [OPCODES.SUB]: 'SUB',
  [OPCODES.MUL]: 'MUL',
  [OPCODES.DIV]: 'DIV',
  [OPCODES.AND]: 'AND',
  [OPCODES.OR]: 'OR',
  [OPCODES.XOR]: 'XOR',
  [OPCODES.NOT]: 'NOT',
  [OPCODES.CMP]: 'CMP',
  [OPCODES.JMP]: 'JMP',
  [OPCODES.PUSH]: 'PUSH',
  [OPCODES.POP]: 'POP',
  [OPCODES.CALL]: 'CALL',
  [OPCODES.RET]: 'RET',
};

function registersUsedAreValid(
  opcode: number,
  rd: number,
  rs1: number,
  rs2: number
): boolean {
  switch (opcode) {
    case OPCODES.NOP:
    case OPCODES.HLT:
    case OPCODES.JMP:
    case OPCODES.JCC:
    case OPCODES.CALL:
    case OPCODES.RET:
      return true;
    case OPCODES.MOVI:
    case OPCODES.LD:
    case OPCODES.POP:
      return isValidRegId(rd);
    case OPCODES.ST:
    case OPCODES.PUSH:
      return isValidRegId(rs1);
    case OPCODES.MOV:
    case OPCODES.LDR:
    case OPCODES.NOT:
    case OPCODES.SHIFT:
      return isValidRegId(rd) && isValidRegId(rs1);
    case OPCODES.STR:
    case OPCODES.CMP:
      return isValidRegId(rs1) && isValidRegId(rs2);
    case OPCODES.ADD:
    case OPCODES.SUB:
    case OPCODES.MUL:
    case OPCODES.DIV:
    case OPCODES.AND:
    case OPCODES.OR:
    case OPCODES.XOR:
      return isValidRegId(rd) && isValidRegId(rs1) && isValidRegId(rs2);
    default:
      return false;
  }
}

export function decodeInstruction(word: number): DecodedInstruction {
  const u = word >>> 0;
  const opcode = (u >>> 26) & 0x3f;
  const rd = (u >>> 22) & 0xf;

  if (opcode === OPCODES.MOVI) {
    const imm16 = u & 0xffff;
    const imm12 = u & 0xfff;
    const valid = isValidRegId(rd);
    return {
      word: u,
      opcode,
      mnemonic: valid ? 'MOVI' : 'INVALID',
      format: 'B',
      rd,
      rs1: 0,
      rs2: 0,
      mode: 0,
      imm12,
      signedImm12: toI12(imm12),
      imm16,
      valid,
    };
  }

  const rs1 = (u >>> 18) & 0xf;
  const rs2 = (u >>> 14) & 0xf;
  const mode = (u >>> 12) & 0x3;
  const imm12 = u & 0xfff;
  const signedImm12 = toI12(imm12);

  if (opcode > MAX_VALID_OPCODE || !registersUsedAreValid(opcode, rd, rs1, rs2)) {
    return {
      word: u,
      opcode,
      mnemonic: 'INVALID',
      format: 'A',
      rd,
      rs1,
      rs2,
      mode,
      imm12,
      signedImm12,
      imm16: u & 0xffff,
      valid: false,
    };
  }

  let mnemonic: Exclude<Mnemonic, 'OUT'>;
  if (opcode === OPCODES.SHIFT) {
    mnemonic = SHIFT_MODE_NAMES[mode as ShiftMode];
  } else if (opcode === OPCODES.JCC) {
    mnemonic = JCC_MODE_NAMES[mode as JccMode];
  } else {
    mnemonic = OPCODE_MNEMONICS[opcode];
  }

  return {
    word: u,
    opcode,
    mnemonic,
    format: 'A',
    rd,
    rs1,
    rs2,
    mode,
    imm12,
    signedImm12,
    imm16: imm12,
    valid: true,
  };
}

function regStr(id: number): string {
  return REG_NAMES[id] ?? `R?${id}`;
}

function formatOffsetExpr(baseReg: number, signedOff: number): string {
  const rb = regStr(baseReg);
  if (signedOff === 0) return `[${rb}]`;
  if (signedOff > 0) return `[${rb} + ${signedOff}]`;
  return `[${rb} - ${Math.abs(signedOff)}]`;
}

function formatAddrTarget(addr: number, addrToLabel?: Readonly<Record<number, string>>): string {
  const lbl = addrToLabel?.[addr & 0xfff];
  return lbl ?? formatHex12(addr);
}

/**
 * Formats a decoded instruction or raw 32-bit word into canonical CS-RISC-16 assembly syntax.
 * Output roundtrips cleanly through assemble().
 */
export function formatInstruction(
  input: number | DecodedInstruction,
  addrToLabel?: Readonly<Record<number, string>>
): string {
  const d = typeof input === 'number' ? decodeInstruction(input) : input;
  if (!d.valid) {
    return `INVALID (${formatHex32(d.word)})`;
  }

  switch (d.opcode) {
    case OPCODES.NOP:
      return 'NOP';
    case OPCODES.HLT:
      return 'HLT';
    case OPCODES.MOVI:
      return `MOVI ${regStr(d.rd)}, ${d.imm16 > 0x00ff ? formatHex16(d.imm16) : d.imm16}`;
    case OPCODES.MOV:
      return `MOV ${regStr(d.rd)}, ${regStr(d.rs1)}`;
    case OPCODES.LD:
      return `LD ${regStr(d.rd)}, [${formatAddrTarget(d.imm12, addrToLabel)}]`;
    case OPCODES.ST:
      return `ST ${regStr(d.rs1)}, [${formatAddrTarget(d.imm12, addrToLabel)}]`;
    case OPCODES.LDR:
      return `LDR ${regStr(d.rd)}, ${formatOffsetExpr(d.rs1, d.signedImm12)}`;
    case OPCODES.STR:
      return `STR ${regStr(d.rs2)}, ${formatOffsetExpr(d.rs1, d.signedImm12)}`;
    case OPCODES.ADD:
    case OPCODES.SUB:
    case OPCODES.MUL:
    case OPCODES.DIV:
    case OPCODES.AND:
    case OPCODES.OR:
    case OPCODES.XOR:
      return `${d.mnemonic} ${regStr(d.rd)}, ${regStr(d.rs1)}, ${regStr(d.rs2)}`;
    case OPCODES.NOT:
      return `NOT ${regStr(d.rd)}, ${regStr(d.rs1)}`;
    case OPCODES.SHIFT:
      return `${d.mnemonic} ${regStr(d.rd)}, ${regStr(d.rs1)}, ${d.imm12 & 0xf}`;
    case OPCODES.CMP:
      return `CMP ${regStr(d.rs1)}, ${regStr(d.rs2)}`;
    case OPCODES.JMP:
      return `JMP ${formatAddrTarget(d.imm12, addrToLabel)}`;
    case OPCODES.JCC:
      return `${d.mnemonic} ${formatAddrTarget(d.imm12, addrToLabel)}`;
    case OPCODES.PUSH:
      return `PUSH ${regStr(d.rs1)}`;
    case OPCODES.POP:
      return `POP ${regStr(d.rd)}`;
    case OPCODES.CALL:
      return `CALL ${formatAddrTarget(d.imm12, addrToLabel)}`;
    case OPCODES.RET:
      return 'RET';
    default:
      return `INVALID (${formatHex32(d.word)})`;
  }
}
