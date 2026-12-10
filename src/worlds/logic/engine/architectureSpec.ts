import type { Inputs, LogicLevelId, Outputs } from './contracts.ts';

const instructionNames = ['NOP', 'MOVI', 'ADD', 'SUB', 'LOAD', 'STORE', 'JMP', 'JZ', 'OUT', 'HLT'] as const;

export const instructionSet = [
  { opcode: 0, name: 'NOP', param: '必须为 0', immediate: '必须为 0', effect: '空操作' },
  { opcode: 1, name: 'MOVI', param: '0=A，1=B', immediate: '8 位立即数', effect: '将立即数写入 A 或 B' },
  { opcode: 2, name: 'ADD', param: '必须为 0', immediate: '必须为 0', effect: 'A ← A + B（更新 Z）' },
  { opcode: 3, name: 'SUB', param: '必须为 0', immediate: '必须为 0', effect: 'A ← A − B（更新 Z）' },
  { opcode: 4, name: 'LOAD', param: '必须为 0', immediate: '8 位地址', effect: 'A ← RAM[地址]（更新 Z）' },
  { opcode: 5, name: 'STORE', param: '必须为 0', immediate: '8 位地址', effect: 'RAM[地址] ← A' },
  { opcode: 6, name: 'JMP', param: '必须为 0', immediate: '8 位地址', effect: 'PC ← 地址' },
  { opcode: 7, name: 'JZ', param: '必须为 0', immediate: '8 位地址', effect: 'Z=1 时 PC ← 地址' },
  { opcode: 8, name: 'OUT', param: '必须为 0', immediate: '必须为 0', effect: 'Out ← A' },
  { opcode: 9, name: 'HLT', param: '必须为 0', immediate: '必须为 0', effect: '停机' },
] as const;

export function encodeInstruction(op: number, param = 0, imm = 0): number {
  return ((op & 15) << 12) | ((param & 15) << 8) | (imm & 255);
}

export function decodeInstruction(word: number): {
  opcode: number;
  param: number;
  imm: number;
  valid: boolean;
  name: string;
} {
  const opcode = (word >>> 12) & 15;
  const param = (word >>> 8) & 15;
  const imm = word & 255;
  const valid =
    opcode === 1
      ? param <= 1
      : opcode >= 4 && opcode <= 7
        ? param === 0
        : [0, 2, 3, 8, 9].includes(opcode) && param === 0 && imm === 0;
  return { opcode, param, imm, valid, name: instructionNames[opcode] ?? 'INVALID' };
}

export function instructionLabel(word: number): string {
  const decoded = decodeInstruction(word);
  if (!decoded.valid) return '非法编码';
  if (decoded.opcode === 1) return `MOVI ${decoded.param ? 'B' : 'A'}, ${decoded.imm}`;
  return `${decoded.name}${[4, 5, 6, 7].includes(decoded.opcode) ? ` ${decoded.imm}` : ''}`;
}

/** Programs contain only ROM data: the simulator executes the real gate graph. */
export const architecturePrograms: { id: string; label: string; words: number[] }[] = [
  {
    id: 'demonstration',
    label: '加法、存储、读取与输出',
    words: [0x1007, 0x1105, 0x2000, 0x50f0, 0x1000, 0x40f0, 0x8000, 0x9000],
  },
  {
    id: 'arithmetic',
    label: '加法溢出与减法回绕',
    words: [0x10ff, 0x1101, 0x2000, 0x8000, 0x3000, 0x8000, 0x9000],
  },
  {
    id: 'conditional',
    label: '初始非零标志与条件跳转两条分支',
    words: [0x7005, 0x1000, 0x7005, 0x1063, 0x8000, 0x102a, 0x8000, 0x9000],
  },
  {
    id: 'high-memory',
    label: 'RAM 高地址与单元隔离',
    words: [0x10a5, 0x50ff, 0x105a, 0x5080, 0x1000, 0x40ff, 0x8000, 0x4080, 0x8000, 0x9000],
  },
  {
    id: 'pc-wrap',
    label: 'ROM 255 与 PC 从 255 回绕到 0',
    words: Array.from({ length: 256 }, (_, address) =>
      address === 0 ? 0x60fe : address === 254 ? 0x104d : address === 255 ? 0x8000 : 0
    ),
  },
  {
    id: 'invalid-opcode',
    label: '非法操作码停止且无副作用',
    words: [0x1017, 0xa000, 0x1063, 0x8000],
  },
  {
    id: 'reserved-immediate',
    label: '算术保留位非法',
    words: [0x1017, 0x2001, 0x1063, 0x8000],
  },
  {
    id: 'reserved-register',
    label: '非法寄存器参数',
    words: [0x1017, 0x1200, 0x1063, 0x8000],
  },
  {
    id: 'reserved-address-param',
    label: '访存保留参数非法',
    words: [0x1017, 0x51ff, 0x1063, 0x8000],
  },
  {
    id: 'reset-memory',
    label: '先读零值、停止后复位清空 RAM',
    words: [0x40ff, 0x8000, 0x10a5, 0x50ff, 0x9000],
  },
];

/**
 * Independent mathematical oracle for 4-bit Two's-Complement Subtractor (L05):
 * Computes A + (~B) + 1.
 * - Diff: 4-bit low result (A - B) mod 16
 * - Carry: 4-bit adder Cout of A + (~B) + 1 (1 iff A >= B unsigned; Borrow = NOT(Carry))
 * - V: signed two's-complement overflow = (A3 === ~B3) && (Diff3 !== A3)
 */
export function subtractor4Oracle(A: number, B: number): Outputs {
  const bInv = (~B) & 0x0f;
  const total = A + bInv + 1;
  const Diff = total & 0x0f;
  const Carry = (total >> 4) & 1;
  const a3 = (A >> 3) & 1;
  const bInv3 = (bInv >> 3) & 1;
  const d3 = (Diff >> 3) & 1;
  const V = a3 === bInv3 && d3 !== a3 ? 1 : 0;
  return { Diff, Carry, V };
}

/**
 * Independent mathematical oracle for 8-bit ALU with 4 full flags (L10):
 * Op=0: ADD, Op=1: SUB, Op=2: AND, Op=3: XOR.
 * Flags align with CS-RISC-16 specification:
 * - Z: Y === 0
 * - N: bit 7 of Y (signed negative)
 * - C: ADD unsigned carry (A + B > 255); SUB unsigned borrow (A < B); logic ops 0
 * - V: ADD signed overflow ((~(A^B) & (A^Y)) & 0x80) !== 0;
 *      SUB signed overflow (((A^B) & (A^Y)) & 0x80) !== 0;
 *      logic ops 0
 */
export function byteALU4Flags(A: number, B: number, op: number): Outputs {
  const a = A & 0xff;
  const b = B & 0xff;
  const Y =
    op === 0 ? (a + b) & 0xff : op === 1 ? (a - b) & 0xff : op === 2 ? a & b : a ^ b;
  const Z = Y === 0 ? 1 : 0;
  const N = (Y >> 7) & 1;
  const C = op === 0 ? (a + b > 255 ? 1 : 0) : op === 1 ? (a < b ? 1 : 0) : 0;
  const V =
    op === 0
      ? ((~(a ^ b) & (a ^ Y)) & 0x80) !== 0
        ? 1
        : 0
      : op === 1
        ? (((a ^ b) & (a ^ Y)) & 0x80) !== 0
          ? 1
          : 0
        : 0;
  return { Y, Z, C, N, V };
}

export function instructionControl(i: Inputs): Outputs {
  const decoded = decodeInstruction(i.Instruction);
  const active = decoded.valid && i.Phase === 2;
  const op = decoded.opcode;
  return {
    WA: active && ((op === 1 && decoded.param === 0) || [2, 3, 4].includes(op)) ? 1 : 0,
    WB: active && op === 1 && decoded.param === 1 ? 1 : 0,
    ALUOp: active && op === 3 ? 1 : 0,
    MemWrite: active && op === 5 ? 1 : 0,
    MemRead: active && op === 4 ? 1 : 0,
    Jump: active && (op === 6 || (op === 7 && i.Z === 1)) ? 1 : 0,
    OutWrite: active && op === 8 ? 1 : 0,
    Halt: active && op === 9 ? 1 : 0,
    Invalid: decoded.valid ? 0 : 1,
  };
}

/**
 * Independent mathematical specification for sequential milestones (L06..L09, L11..L13).
 * Never imports circuits, netlists, or any simulator implementation.
 */
export function sequentialOracle(
  levelId: LogicLevelId,
  program = architecturePrograms[0].words
): (inputs: Inputs, tick: boolean) => Outputs {
  let q1 = 0;
  let reg8 = 0;
  let cnt4 = 0;
  let stage1 = 0;
  let stage2 = 0;
  const ram4 = [0, 0, 0, 0];

  // Architecture CPU state (L11, L12, L13)
  let A = 0;
  let B = 0;
  let Z = 0;
  let Out = 0;
  let PC = 0;
  let IR = 0;
  let Phase = 0;
  let Halt = 0;
  let Fault = 0;
  const memory = Array<number>(256).fill(0);

  const executeCpu = (instruction: number, data: number): { jump: boolean; address: number } => {
    const { opcode, param, imm, valid } = decodeInstruction(instruction);
    if (!valid) {
      Halt = 1;
      Fault = 1;
      return { jump: false, address: imm };
    }
    switch (opcode) {
      case 1:
        if (param === 1) {
          B = imm;
        } else {
          A = imm;
          Z = A === 0 ? 1 : 0;
        }
        break;
      case 2:
        A = (A + B) & 255;
        Z = A === 0 ? 1 : 0;
        break;
      case 3:
        A = (A - B) & 255;
        Z = A === 0 ? 1 : 0;
        break;
      case 4:
        A = data;
        Z = A === 0 ? 1 : 0;
        break;
      case 8:
        Out = A;
        break;
      case 9:
        Halt = 1;
        break;
      default:
        break;
    }
    return { jump: opcode === 6 || (opcode === 7 && Z === 1), address: imm };
  };

  return (i: Inputs, tick: boolean): Outputs => {
    if (tick) {
      if (i.R === 1) {
        q1 = 0;
        reg8 = 0;
        cnt4 = 0;
        stage1 = 0;
        stage2 = 0;
        ram4.fill(0);
        A = B = Z = Out = PC = IR = Phase = Halt = Fault = 0;
        memory.fill(0);
      } else if (levelId === 'L06') {
        if (i.E) q1 = i.D & 1;
      } else if (levelId === 'L07') {
        if (i.RegE) reg8 = i.D & 255;
        if (i.CntE) cnt4 = (cnt4 + (i.Down ? 15 : 1)) & 15;
      } else if (levelId === 'L08') {
        if (i.E) {
          stage2 = stage1;
          stage1 = i.D & 15;
        }
      } else if (levelId === 'L09') {
        if (i.W) ram4[i.Addr & 3] = i.D & 15;
      } else if (levelId === 'L11') {
        if (i.E) {
          IR = program[PC] ?? 0;
          PC = i.Jump ? i.Target & 255 : (PC + 1) & 255;
        }
      } else if (levelId === 'L12') {
        if (i.E && !i.Stop) {
          Phase = (Phase + 1) % 3;
        }
      } else if (levelId === 'L13') {
        if (i.E && !Halt) {
          if (Phase === 0) {
            IR = program[PC] ?? 0;
            Phase = 1;
          } else if (Phase === 1) {
            Phase = 2;
          } else {
            const decoded = decodeInstruction(IR);
            const oldA = A;
            const branch = executeCpu(IR, memory[decoded.imm]);
            if (!Halt) {
              if (decoded.opcode === 5) memory[decoded.imm] = oldA;
              PC = branch.jump ? branch.address : (PC + 1) & 255;
              Phase = 0;
            }
          }
        }
      }
    }

    if (levelId === 'L06') return { Q: q1 };
    if (levelId === 'L07') return { RegQ: reg8, CntQ: cnt4 };
    if (levelId === 'L08') return { Stage1: stage1, Q: stage2 };
    if (levelId === 'L09') return { Q: ram4[i.Addr & 3] };
    if (levelId === 'L11') return { PC, IR };
    if (levelId === 'L12') {
      return {
        Phase,
        Execute: Phase === 2 ? 1 : 0,
        ...instructionControl({ Instruction: i.Instruction, Z: i.Z, Phase }),
      };
    }
    return { PC, IR, Phase, A, B, Z, Out, Halt, Fault, Memory: memory[IR & 255] };
  };
}
