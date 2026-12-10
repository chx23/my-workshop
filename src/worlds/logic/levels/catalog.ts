import { ALL_SANDBOXES, LOGIC_LESSONS } from '../../../platform/catalog.ts';
import type {
  GateType,
  Inputs,
  LogicLevelId,
  Outputs,
  Port,
  SimulationStep,
  TestSequence,
} from '../engine/contracts.ts';
import {
  architecturePrograms,
  byteALU4Flags,
  encodeInstruction,
  instructionControl,
  sequentialOracle,
  subtractor4Oracle,
} from '../engine/architectureSpec.ts';

export type LogicLevelMode = 'combinational' | 'sequential' | 'program' | 'sandbox';

export interface CourseContrastSpec {
  readonly title: string;
  readonly courseRef: string;
  readonly leftTitle: string;
  readonly leftPoints: readonly string[];
  readonly rightTitle: string;
  readonly rightPoints: readonly string[];
  readonly takeaway: string;
}

export interface ProgramCase {
  readonly id: string;
  readonly label: string;
  readonly memory: Record<number, number>;
  readonly expectedOutput: number[];
  readonly maxCycles: number;
  readonly expectedMemory?: Record<number, number>;
}

export interface LogicLevelSpec {
  readonly id: LogicLevelId;
  readonly order: number;
  readonly title: string;
  readonly subtitle: string;
  readonly courseRef: string;
  readonly chapter: string;
  readonly goal: string;
  readonly formula: string;
  readonly mode: LogicLevelMode;
  readonly inputPorts: readonly Port[];
  readonly outputPorts: readonly Port[];
  readonly allowed: readonly GateType[];
  readonly hints: readonly string[];
  readonly rewardName?: string;
  readonly fixedRomId?: string;
  readonly defaultProgram?: readonly number[];
  readonly courseContrast?: CourseContrastSpec;
  readonly expectedOutputs: (inputs: Inputs) => Outputs;
  readonly cases?: () => Inputs[];
  readonly sequences?: () => TestSequence[];
  readonly programCases?: () => ProgramCase[];
}

type PortSpec = readonly [string, number];
const toPorts = (specs: readonly PortSpec[]): Port[] =>
  specs.map(([id, bits]) => ({ id, label: id, bits }));

const COMBINATIONAL_ALL: readonly GateType[] = [
  'NAND',
  'NOT',
  'AND',
  'OR',
  'XOR',
  'XNOR',
  'SPLIT',
  'JOIN',
  'CONST',
];

const SEQUENTIAL_ALL: readonly GateType[] = [...COMBINATIONAL_ALL, 'DFF'];
const FETCH_ALL: readonly GateType[] = [...SEQUENTIAL_ALL, 'ROM'];
const CPU_ALL: readonly GateType[] = [...FETCH_ALL, 'RAM'];

const PLATFORM_META = new Map(
  [...LOGIC_LESSONS, ...ALL_SANDBOXES.filter((s) => s.id === 'S-LOGIC')].map((item) => [
    item.id as LogicLevelId,
    item,
  ])
);

function metaOf(id: LogicLevelId) {
  const found = PLATFORM_META.get(id);
  if (!found) {
    throw new Error(`Missing platform catalog entry for logic level ${id}`);
  }
  return {
    title: found.title,
    subtitle: found.subtitle,
    courseRef: found.courseRef,
  };
}

const CONTRAST_CARRY_VS_V: CourseContrastSpec = {
  title: '无符号进位 Carry (C) vs 有符号补码溢出 V',
  courseRef: 'Ch1 p42–44',
  leftTitle: '无符号进位 / 借位 Carry (C)',
  leftPoints: [
    '仅关心最高位向第 N 位产生的无符号溢出或借位。',
    '8 位无符号 255 + 1 = 0（0xFF + 0x01）：超出 0..255，故 C = 1，但按补码看是 -1 + 1 = 0，故 V = 0！',
    '4 位补码减法 A + ¬B + 1 中：0 - 1 = 15（0000 + 1110 + 1 = 1111）产生无符号借位（Carry = 0），但有符号结果 -1 合法（V = 0）。',
  ],
  rightTitle: '有符号补码溢出 Overflow (V)',
  rightPoints: [
    '同号相加得到异号结果时发生：V = (Amsb = B_eff_msb) ∧ (Ymsb ≠ Amsb)。',
    '8 位补码 127 + 1 = -128（0x7F + 0x01 = 0x80）：超出 [-128, +127]，故 V = 1，但无符号 128 未溢出，故 C = 0！',
    '4 位补码减法 7 - (-1) = +8（0111 + 0000 + 1 = 1000 = -8）：Carry = 0 且 V = 1；(-8) - 1 = -9：Carry = 1 且 V = 1。',
  ],
  takeaway:
    '同一套加法器硬件对无符号数与补码数执行完全相同的二进制加法，但无符号溢出看 C，有符号溢出看 V——二者彼此独立！',
};

const CONTRAST_LATCH_VS_DFF: CourseContrastSpec = {
  title: '课件 Ch1 p17 反馈锁存器 vs 统一时钟上升沿 DFF',
  courseRef: 'Ch1 p16–17',
  leftTitle: '课件 p17 门级反馈锁存器（Latch）',
  leftPoints: [
    '使用交叉耦合的 NOR/NAND/AND 门形成组合反馈环（Set/Reset 锁存）。',
    '电平触发（透明窗口）：控制电平有效期间输入毛刺会直接穿透到输出，级联时易引发竞争冒险。',
    '本引擎禁止裸组合环路，以防无延迟零时刻振荡导致未知态 X。',
  ],
  rightTitle: '统一全局时钟上升沿触发器（DFF）',
  rightPoints: [
    '所有 DFF 在时钟上升沿（↑）同一瞬间采样各自的 d 与 rst，再统一更新 q。',
    '天然切断组合反馈环路，使“状态寄存 + 组合次态逻辑”构成严格同步有限状态机（FSM）。',
    '支持同步复位 rst 优先清零，为后续计数器、流水线、RAM 与 CPU 打下统一时序基石。',
  ],
  takeaway:
    '理解锁存器能明白“反馈如何产生记忆”；工程上用边沿触发 DFF 将记忆与组合计算解耦，才能安全组装完整 CPU。',
};

const CONTRAST_WORD_VS_BYTE_PC: CourseContrastSpec = {
  title: '字寻址 PC + 1 vs Brookshear Appendix C 字节寻址 PC + 2',
  courseRef: 'Ch2 p50, 56 & Appendix C',
  leftTitle: '本工坊 8 位门级 CPU（字寻址）',
  leftPoints: [
    'ROM 每个地址槽直接存放 1 个完整的 16 位指令字（ROM[addr] 宽 16 bit）。',
    '因此每次顺序取指 PC 只需加 1：PC ← PC + 1。',
    '跳转指令 JMP/JZ 的目标地址直接指向 ROM 指令槽编号（0..255）。',
  ],
  rightTitle: '教材 Brookshear Appendix C（字节寻址）',
  rightPoints: [
    '主存按字节（8 bit）编址，而每条机器指令占 2 个连续字节（16 bit）。',
    '因此取走一条完整指令需读 M[PC] 与 M[PC+1]，并令 PC ← PC + 2。',
    '若跳转目标落到奇数地址或字节边界错位，会拆裂指令编码。',
  ],
  takeaway:
    '本质相同：PC 每次前进“1 条指令所占用的地址单元数”。字寻址为 +1，字节寻址的 2 字节定长指令为 +2（32 位定长则为 +4）。',
};

function aluCases(): Inputs[] {
  const cases: Inputs[] = [];
  // Explicit textbook boundary cases first for immediate visibility
  const explicit: [number, number, number][] = [
    [127, 1, 0], // 127 + 1 -> Y=128 (-128), C=0, V=1, N=1, Z=0
    [255, 1, 0], // 255 + 1 (-1 + 1) -> Y=0, C=1, V=0, N=0, Z=1
    [128, 128, 0], // -128 + -128 -> Y=0, C=1, V=1, N=0, Z=1
    [0, 1, 1], // 0 - 1 -> Y=255 (-1), C=1 (borrow), V=0, N=1, Z=0
    [128, 1, 1], // -128 - 1 -> Y=127, C=0, V=1, N=0, Z=0
    [127, 255, 1], // 127 - (-1) -> Y=128, C=1, V=1, N=1, Z=0
    [0xaa, 0x0f, 2], // AND
    [0xaa, 0xff, 3], // XOR
  ];
  const seen = new Set<string>();
  const push = (A: number, B: number, Op: number) => {
    const key = `${A},${B},${Op}`;
    if (seen.has(key)) return;
    seen.add(key);
    cases.push({ A, B, Op });
  };
  for (const [A, B, Op] of explicit) push(A, B, Op);
  for (let A = 0; A < 256; A += 1) {
    const partners = new Set([0, 1, 127, 128, 254, 255, A, 255 - A, (A * 73) & 255]);
    for (const B of partners) {
      for (let Op = 0; Op < 4; Op += 1) push(A, B, Op);
    }
  }
  return cases;
}

function buildSequentialSequences(id: LogicLevelId, inputPorts: readonly Port[]): TestSequence[] {
  const result: TestSequence[] = [];
  const defaults = Object.fromEntries(inputPorts.map((p) => [p.id, 0]));
  const step = (inputs: Inputs = {}, tick = true): SimulationStep => ({
    inputs: Object.fromEntries(inputPorts.map((p) => [p.id, inputs[p.id] ?? defaults[p.id]])),
    tick,
  });
  const add = (label: string, operations: SimulationStep[], program?: number[]) => {
    const oracle = sequentialOracle(id, program);
    result.push({
      id: `${id}-seq-${result.length + 1}`,
      label,
      ...(program ? { program: [...program] } : {}),
      steps: operations.map(({ inputs, tick }) => ({
        inputs,
        tick,
        expectedOutputs: oracle(inputs, tick),
      })),
    });
  };

  if (id === 'L06') {
    add('上升沿采样、无沿保持与 E=0 锁存', [
      step({}, false),
      step({ D: 1, E: 1 }, false),
      step({ D: 1, E: 1 }, true),
      step({ D: 0, E: 1 }, false),
      step({ D: 0, E: 0 }, true),
      step({ D: 0, E: 1 }, true),
      step({ D: 1, E: 0 }, true),
      step({ D: 1, E: 1 }, true),
    ]);
    add('同步复位 R 优先级高于使能 E 与数据 D', [
      step({ D: 1, E: 1 }, true),
      step({ D: 1, E: 1, R: 1 }, false),
      step({ D: 1, E: 1, R: 1 }, true),
      step({ D: 1, E: 1 }, true),
      step({ D: 1, E: 0, R: 1 }, true),
      step({ D: 0, E: 0 }, false),
    ]);
  } else if (id === 'L07') {
    const regOps: SimulationStep[] = [step({}, false)];
    for (const d of [0, 1, 0x55, 0xaa, 0x7f, 0x80, 0xfe, 0xff]) {
      regOps.push(
        step({ D: d, RegE: 1 }, false),
        step({ D: d, RegE: 1 }, true),
        step({ D: 255 - d, RegE: 0 }, true)
      );
    }
    regOps.push(
      step({ D: 0xff, RegE: 1, R: 1 }, false),
      step({ D: 0xff, RegE: 1, R: 1 }, true),
      step({ D: 0x3c, RegE: 1 }, true),
      step({ D: 0x3c, RegE: 0, R: 1 }, true)
    );
    add('8 位寄存器数据锁存、保持与同步复位', regOps);

    for (const down of [0, 1]) {
      const cntOps: SimulationStep[] = [step({}, false), step({ CntE: 1, Down: down, R: 1 }, true)];
      for (let count = 0; count < 20; count += 1) {
        cntOps.push(
          step({ CntE: 1, Down: down }, true),
          step({ CntE: 1, Down: 1 - down }, false),
          step({ CntE: 0, Down: 1 - down }, true)
        );
      }
      cntOps.push(step({ CntE: 0, R: 1 }, false), step({ CntE: 0, R: 1 }, true));
      add(down ? '4 位计数器递减下溢（0→15）、暂停与复位' : '4 位计数器递增上溢（15→0）、暂停与复位', cntOps);
    }

    const switchOps: SimulationStep[] = [step({ R: 1 }, true)];
    for (let value = 0; value < 16; value += 1) {
      for (let k = 0; k < value; k += 1) switchOps.push(step({ CntE: 1, Down: 0 }, true));
      switchOps.push(
        step({ CntE: 1, Down: 1 }, true),
        step({ CntE: 1, Down: 0 }, true),
        step({ R: 1 }, true)
      );
    }
    add('每个计数状态切换增减方向', switchOps);
  } else if (id === 'L08') {
    const ops: SimulationStep[] = [step({}, false)];
    for (let D = 0; D < 16; D += 1) {
      ops.push(
        step({ D, E: 1 }, false),
        step({ D, E: 1 }, true),
        step({ D: 15 - D, E: 0 }, true),
        step({ D, E: 1 }, true)
      );
    }
    ops.push(
      step({ D: 15, E: 1 }, true),
      step({ D: 7, E: 1, R: 1 }, false),
      step({ D: 7, E: 1, R: 1 }, true),
      step({ D: 3, E: 1 }, true),
      step({ D: 9, E: 1 }, true),
      step({ D: 12, E: 0, R: 1 }, true),
      step({ D: 5, E: 1 }, true),
      step({ D: 6, E: 1 }, true)
    );
    add('同沿旧值传递、暂停保持与同步清零', ops);
  } else if (id === 'L09') {
    for (let Addr = 0; Addr < 4; Addr += 1) {
      const ops: SimulationStep[] = [step({}, false)];
      for (let cell = 0; cell < 4; cell += 1) {
        ops.push(step({ Addr: cell, D: (cell * 3 + 5) & 15, W: 1 }, true));
      }
      const readAll = () => {
        for (let cell = 0; cell < 4; cell += 1) {
          ops.push(step({ Addr: cell, D: 15, W: 0 }, false));
        }
      };
      readAll();
      for (const D of [0, 5, 10, 15]) {
        ops.push(step({ Addr, D, W: 1 }, false), step({ Addr, D, W: 1 }, true));
        readAll();
        ops.push(step({ Addr, D: 15 - D, W: 0 }, true));
        readAll();
      }
      ops.push(step({ Addr, D: 15, W: 1, R: 1 }, false), step({ Addr, D: 15, W: 1, R: 1 }, true));
      readAll();
      ops.push(step({ Addr, D: 9, W: 1 }, true), step({ Addr, W: 0, R: 1 }, true));
      readAll();
      add(`单元 Addr=${Addr} 隔离写入、组合读取与整片清零`, ops);
    }
  } else if (id === 'L11') {
    const ops: SimulationStep[] = [step({}, false), step({ R: 1 }, true)];
    for (let count = 0; count < 260; count += 1) ops.push(step({ E: 1 }, true));
    for (const Target of [0, 1, 5, 64, 127, 128, 254, 255]) {
      ops.push(
        step({ E: 1, Jump: 1, Target }, false),
        step({ E: 1, Jump: 1, Target }, true),
        step({ E: 0, Jump: 1, Target: 255 - Target }, true),
        step({ E: 1 }, true)
      );
    }
    ops.push(
      step({ E: 1, Jump: 1, Target: 255, R: 1 }, false),
      step({ E: 1, Jump: 1, Target: 255, R: 1 }, true),
      step({ E: 1 }, true)
    );
    add('PC 顺序回绕（255→0）、跳转、暂停与复位', ops, architecturePrograms[0].words);
    add(
      'ROM 256 字独立寻址与同沿旧 PC 取指',
      ops,
      Array.from({ length: 256 }, (_, address) => ((address * 251) ^ 0xa55a) & 65535)
    );
  } else if (id === 'L12') {
    // Sequence 1: 3-phase timing state machine + pause + stop + reset
    const timingOps: SimulationStep[] = [step({ Instruction: 0x2000 }, false)];
    for (let cycle = 0; cycle < 12; cycle += 1) {
      timingOps.push(
        step({ Instruction: 0x2000, E: 1 }, false),
        step({ Instruction: 0x2000, E: 1 }, true),
        step({ Instruction: 0x2000, E: 0 }, true),
        step({ Instruction: 0x2000, E: 1, Stop: 1 }, true)
      );
    }
    timingOps.push(
      step({ Instruction: 0x2000, E: 1, Stop: 1, R: 1 }, false),
      step({ Instruction: 0x2000, E: 1, Stop: 1, R: 1 }, true),
      step({ Instruction: 0x2000, E: 1 }, true)
    );
    add('三阶段循环（0→1→2→0）、暂停与复位优先', timingOps);

    // Sequence 2: Every valid & invalid instruction observed in Phase 0, 1, 2
    const testWords: { word: number; zValues: number[] }[] = [
      { word: encodeInstruction(0, 0, 0), zValues: [0] }, // NOP
      { word: encodeInstruction(1, 0, 0x42), zValues: [0] }, // MOVI A
      { word: encodeInstruction(1, 1, 0x99), zValues: [0] }, // MOVI B
      { word: encodeInstruction(2, 0, 0), zValues: [0] }, // ADD
      { word: encodeInstruction(3, 0, 0), zValues: [0] }, // SUB
      { word: encodeInstruction(4, 0, 0xf0), zValues: [0] }, // LOAD
      { word: encodeInstruction(5, 0, 0xf0), zValues: [0] }, // STORE
      { word: encodeInstruction(6, 0, 0x10), zValues: [0] }, // JMP
      { word: encodeInstruction(7, 0, 0x10), zValues: [0, 1] }, // JZ (Z=0 & Z=1)
      { word: encodeInstruction(8, 0, 0), zValues: [0] }, // OUT
      { word: encodeInstruction(9, 0, 0), zValues: [0] }, // HLT
      // Invalid encodings
      { word: 0xa000, zValues: [0] },
      { word: 0xf000, zValues: [0] },
      { word: 0x1200, zValues: [0] },
      { word: 0x2001, zValues: [0] },
      { word: 0x3100, zValues: [0] },
      { word: 0x41ff, zValues: [0] },
      { word: 0x51ff, zValues: [0] },
      { word: 0x61ff, zValues: [0] },
      { word: 0x71ff, zValues: [1] },
      { word: 0x8001, zValues: [0] },
      { word: 0x9001, zValues: [0] },
      { word: 0x0080, zValues: [0] },
    ];
    const decodeOps: SimulationStep[] = [step({ R: 1 }, true)];
    for (let phase = 0; phase < 3; phase += 1) {
      for (const { word, zValues } of testWords) {
        for (const Z of zValues) {
          decodeOps.push(step({ Instruction: word, Z, E: 0 }, false));
        }
      }
      decodeOps.push(step({ Instruction: 0, E: 1 }, true));
    }
    add('全指令集与非法保留位在三阶段下的控制信号译码', decodeOps);
  } else if (id === 'L13') {
    for (const program of architecturePrograms) {
      const ops: SimulationStep[] = [step({}, false), step({ E: 1, R: 1 }, true)];
      const cycles = program.id === 'pc-wrap' ? 30 : (program.words.length + 3) * 3;
      for (let cycle = 0; cycle < cycles; cycle += 1) {
        ops.push(step({ E: 1 }, true));
        if (cycle < 6 || cycle % 9 === 0) {
          ops.push(step({ E: 1 }, false), step({ E: 0 }, true));
        }
      }
      ops.push(
        step({ E: 0, R: 1 }, false),
        step({ E: 0, R: 1 }, true),
        step({ E: 1 }, true),
        step({ E: 0 }, true),
        step({ E: 1 }, true),
        step({ E: 1 }, true)
      );
      add(program.label, ops, program.words);
    }
  }

  return result;
}

export function l14ProgrammingCases(): ProgramCase[] {
  const inputs = [0, 1, 2, 3, 5, 8, 12];
  return inputs.map((n, index) => {
    const countdown = Array.from({ length: n + 1 }, (_, k) => n - k);
    return {
      id: `L14-case-${index + 1}`,
      label: `RAM[240]=${n}（倒数输出 ${n}..0 并备份到 RAM[242]）`,
      memory: { 240: n, 242: (n + 1) & 255 },
      expectedOutput: countdown,
      expectedMemory: { 242: n },
      maxCycles: 36 * (n + 2) + 90,
    };
  });
}

export const L14_REFERENCE_ASSEMBLY = `; 读取 RAM[240] 的初值 n，备份到 RAM[242]
; 然后循环倒数输出 n, n-1, ..., 0 并正常停机
LOAD 240
STORE 242
MOVI B, 1
loop: OUT
JZ done
SUB
JMP loop
done: HLT`;

export const LOGIC_LEVEL_SPECS: readonly LogicLevelSpec[] = [
  {
    id: 'L01',
    order: 1,
    ...metaOf('L01'),
    chapter: '一、布尔完备与组合逻辑',
    goal: '仅使用 NAND（与非门）实现非门 NOT：A=0 时 Y=1，A=1 时 Y=0。',
    formula: 'Y = ¬A = NAND(A, A)',
    mode: 'combinational',
    inputPorts: toPorts([['A', 1]]),
    outputPorts: toPorts([['Y', 1]]),
    allowed: ['NAND'],
    hints: [
      '观察 NAND(a, b) 当两个输入相同时的真值表：NAND(0,0)=1，NAND(1,1)=0。',
      '同一个输出端口可以分叉连接到多个输入端口。',
      '放置一个 NAND，将 A 同时接到它的 a 与 b，输出接到 Y。',
    ],
    rewardName: 'NOT',
    expectedOutputs: ({ A }) => ({ Y: 1 - (A & 1) }),
  },
  {
    id: 'L02',
    order: 2,
    ...metaOf('L02'),
    chapter: '一、布尔完备与组合逻辑',
    goal: '仅用 NAND 与 NOT 同步构造三种基本门：AND = A∧B、OR = A∨B、XOR = A⊕B。',
    formula: 'AND=¬NAND(A,B)；OR=NAND(¬A,¬B)；XOR=NAND(NAND(A,t),NAND(B,t))',
    mode: 'combinational',
    inputPorts: toPorts([
      ['A', 1],
      ['B', 1],
    ]),
    outputPorts: toPorts([
      ['AND', 1],
      ['OR', 1],
      ['XOR', 1],
    ]),
    allowed: ['NAND', 'NOT'],
    hints: [
      'AND 与 NAND 恰好互补：先算 t = NAND(A, B)，再接 NOT 得到 AND。',
      '利用德摩根律 A ∨ B = ¬(¬A ∧ ¬B) = NAND(¬A, ¬B) 构造 OR。',
      '复用 t = NAND(A, B)：NAND(NAND(A, t), NAND(B, t)) 恰好等于 A ⊕ B（4 门经典 XOR）。',
    ],
    rewardName: 'BoolBasis',
    expectedOutputs: ({ A, B }) => ({ AND: A & B, OR: A | B, XOR: A ^ B }),
  },
  {
    id: 'L03',
    order: 3,
    ...metaOf('L03'),
    chapter: '一、布尔完备与组合逻辑',
    goal: '实现 1 位与 4 位多路选择器：S=0 时选择 A1/A4，S=1 时选择 B1/B4。注意 SPLIT/JOIN 的 b0 为最低位（LSB）。',
    formula: 'Y1 = S ? B1 : A1；Y4 = S ? B4 : A4（b0=LSB）',
    mode: 'combinational',
    inputPorts: toPorts([
      ['A1', 1],
      ['B1', 1],
      ['A4', 4],
      ['B4', 4],
      ['S', 1],
    ]),
    outputPorts: toPorts([
      ['Y1', 1],
      ['Y4', 4],
    ]),
    allowed: ['NAND', 'NOT', 'AND', 'OR', 'XOR', 'XNOR', 'SPLIT', 'JOIN'],
    hints: [
      '1 位 MUX 公式为 (A1 ∧ ¬S) ∨ (B1 ∧ S)。',
      '使用 4 位 SPLIT 将 A4、B4 分别拆出 b0 (LSB) 到 b3，逐位复用 1 位 MUX，再用 4 位 JOIN 拼回 Y4。',
      '也可以将 1 位 S 用 JOIN(4) 复制成 4 位掩码，直接用 4 位 AND/OR/NOT 并行选择。',
    ],
    rewardName: 'MUX4',
    expectedOutputs: ({ A1, B1, A4, B4, S }) => ({ Y1: S ? B1 : A1, Y4: S ? B4 : A4 }),
  },
  {
    id: 'L04',
    order: 4,
    ...metaOf('L04'),
    chapter: '二、算术与补码溢出',
    goal: '用门级电路或封装的全加器实现 4 位串行进位加法器：计算 A + B + Cin，输出 4 位 Sum 与最高进位 Cout。',
    formula: 'Sum + 16·Cout = A + B + Cin',
    mode: 'combinational',
    inputPorts: toPorts([
      ['A', 4],
      ['B', 4],
      ['Cin', 1],
    ]),
    outputPorts: toPorts([
      ['Sum', 4],
      ['Cout', 1],
    ]),
    allowed: COMBINATIONAL_ALL,
    hints: [
      '单个全加器：Sum = A ⊕ B ⊕ Cin，Cout = (A∧B) ∨ ((A⊕B)∧Cin)。',
      '将 A、B 通过 4 位 SPLIT 拆开，按 b0→b1→b2→b3 串联 4 级全加器（低位 Cout 接高位 Cin）。',
      '也可直接从左侧教学组件库拖入 4 个全加器并标注别名 FA[0]..FA[3]。',
    ],
    rewardName: 'Adder4',
    expectedOutputs: ({ A, B, Cin }) => {
      const total = A + B + Cin;
      return { Sum: total & 15, Cout: (total >> 4) & 1 };
    },
  },
  {
    id: 'L05',
    order: 5,
    ...metaOf('L05'),
    chapter: '二、算术与补码溢出',
    goal: '实现 4 位补码减法器 A + ¬B + 1：输出低 4 位差值 Diff、加法器最高进位 Carry（无符号不借位 A≥B）与有符号补码溢出 V。',
    formula: 'Diff + 16·Carry = A + ¬B + 1；V = (A3 = ¬B3) ∧ (Diff3 ≠ A3)',
    mode: 'combinational',
    inputPorts: toPorts([
      ['A', 4],
      ['B', 4],
    ]),
    outputPorts: toPorts([
      ['Diff', 4],
      ['Carry', 1],
      ['V', 1],
    ]),
    allowed: COMBINATIONAL_ALL,
    hints: [
      '补码减法将 A - B 转化为 A + (¬B) + 1：先用 4 位 NOT 反转 B，再送入 4 位加法器并把 Cin 接 CONST 1。',
      '加法器的 Cout 直接就是 Carry（无符号不借位，Borrow = ¬Carry）。',
      '拆出 A、¬B 与 Diff 的最高位（b3）：当 A3 与 ¬B3 相同但 Diff3 与 A3 不同时，V = XNOR(A3, ¬B3) ∧ XOR(A3, Diff3) = 1。',
    ],
    rewardName: 'Subtractor4',
    courseContrast: CONTRAST_CARRY_VS_V,
    expectedOutputs: ({ A, B }) => subtractor4Oracle(A, B),
  },
  {
    id: 'L06',
    order: 6,
    ...metaOf('L06'),
    chapter: '三、时序状态与存储',
    goal: '用边沿触发器 DFF 实现带同步复位与使能的 1 位寄存器：时钟上升沿上 R=1 优先清零，否则 E=1 锁存 D，E=0 保持原值。',
    formula: '沿上 Q ← R ? 0 : (E ? D : Q)；无沿保持',
    mode: 'sequential',
    inputPorts: toPorts([
      ['D', 1],
      ['E', 1],
      ['R', 1],
    ]),
    outputPorts: toPorts([['Q', 1]]),
    allowed: SEQUENTIAL_ALL,
    hints: [
      'DFF.rst 为高电平时会在下一个时钟上升沿优先清零 q。',
      '要实现 E=0 时保持旧值，只需用 1 位 MUX 在 DFF.q（E=0）和 D（E=1）之间选择后送入 DFF.d。',
      '试着不按单步直接拨动 D 和 R，观察 Q 为何纹丝不动，再点击“时钟单步”观察上升沿采样。',
    ],
    rewardName: 'Register1',
    courseContrast: CONTRAST_LATCH_VS_DFF,
    expectedOutputs: (inputs) => sequentialOracle('L06')(inputs, true),
    sequences: () => buildSequentialSequences('L06', toPorts([['D', 1], ['E', 1], ['R', 1]])),
  },
  {
    id: 'L07',
    order: 7,
    ...metaOf('L07'),
    chapter: '三、时序状态与存储',
    goal: '并行实现 8 位使能寄存器（RegQ）与 4 位可逆计数器（CntQ）：Down=0 递增、Down=1 递减、模 16 回绕；R 同步清零两者。',
    formula: 'RegQ ← R?0:RegE?D:RegQ；CntQ ← R?0:CntE?(CntQ±1) mod 16:CntQ',
    mode: 'sequential',
    inputPorts: toPorts([
      ['D', 8],
      ['RegE', 1],
      ['CntE', 1],
      ['Down', 1],
      ['R', 1],
    ]),
    outputPorts: toPorts([
      ['RegQ', 8],
      ['CntQ', 4],
    ]),
    allowed: SEQUENTIAL_ALL,
    hints: [
      '8 位寄存器直接用 8 位 DFF + 8 位 MUX（由 RegE 控制），同步复位接 R。',
      '4 位可逆计数器的技巧：模 16 下减 1 等价于加 15（1111₂）！用 Down 在 CONST(1, 4bit) 和 CONST(15, 4bit) 间二选一，与当前 CntQ 做 4 位加法。',
      '加法结果再经 CntE 控制的 4 位 MUX 反馈到 4 位 DFF.d，实现 E=0 保持、R=1 优先清零。',
    ],
    rewardName: 'Reg8AndCounter4',
    expectedOutputs: (inputs) => sequentialOracle('L07')(inputs, true),
    sequences: () =>
      buildSequentialSequences(
        'L07',
        toPorts([
          ['D', 8],
          ['RegE', 1],
          ['CntE', 1],
          ['Down', 1],
          ['R', 1],
        ])
      ),
  },
  {
    id: 'L08',
    order: 8,
    ...metaOf('L08'),
    chapter: '三、时序状态与存储',
    goal: '串联两个 4 位使能寄存器组成两级流水线：同一时钟沿上 Stage1 采样 D，Q 同时采样沿发生前的旧 Stage1。',
    formula: '沿上 Stage1 ← D；Q ← 旧 Stage1（E=1, R=0）',
    mode: 'sequential',
    inputPorts: toPorts([
      ['D', 4],
      ['E', 1],
      ['R', 1],
    ]),
    outputPorts: toPorts([
      ['Stage1', 4],
      ['Q', 4],
    ]),
    allowed: SEQUENTIAL_ALL,
    hints: [
      '两个 4 位使能寄存器共享相同的 E 和 R。',
      '第一级输出既连到 Stage1 输出端口，也连到第二级寄存器的 D 输入。',
      '在下方波形视图中连续单步，可亲眼看到数据延迟一拍流动——证明所有 DFF 先采样旧值再同时更新。',
    ],
    rewardName: 'Pipeline4',
    expectedOutputs: (inputs) => sequentialOracle('L08')(inputs, true),
    sequences: () => buildSequentialSequences('L08', toPorts([['D', 4], ['E', 1], ['R', 1]])),
  },
  {
    id: 'L09',
    order: 9,
    ...metaOf('L09'),
    chapter: '三、时序状态与存储',
    goal: '不用内置 RAM，用 4 个 4 位寄存器与地址译码器搭出 4 格可寻址存储器：沿上仅写选中单元，切换 Addr 立即组合读出 Q，R 清空全部 4 格。',
    formula: 'Q = M[Addr]；沿上 M[Addr] ← D（W=1）；R 清零 4 格',
    mode: 'sequential',
    inputPorts: toPorts([
      ['Addr', 2],
      ['D', 4],
      ['W', 1],
      ['R', 1],
    ]),
    outputPorts: toPorts([['Q', 4]]),
    allowed: SEQUENTIAL_ALL,
    hints: [
      '用 2 位 SPLIT 将 Addr 拆为 a0、a1，生成 4 条独热地址选通线 sel0..sel3。',
      '每格的写使能为 W ∧ sel_i；4 个 4 位寄存器共享数据线 D 和复位线 R（可标注别名 CELL[0]..CELL[3]）。',
      '读取通路用两层 4 位 MUX：先用 a0 选出 (CELL[0]/CELL[1]) 与 (CELL[2]/CELL[3])，再用 a1 选出最终 Q。',
    ],
    rewardName: 'Memory4x4',
    expectedOutputs: (inputs) => sequentialOracle('L09')(inputs, true),
    sequences: () =>
      buildSequentialSequences('L09', toPorts([['Addr', 2], ['D', 4], ['W', 1], ['R', 1]])),
  },
  {
    id: 'L10',
    order: 10,
    ...metaOf('L10'),
    chapter: '四、CPU 微架构与门级计算机',
    goal: '构造 8 位全能 ALU：Op=00(ADD)、01(SUB)、10(AND)、11(XOR)，并同步输出完整四标志位 Z（零）、C（加进位/减借位）、N（负号位 Y7）、V（有符号补码溢出）。',
    formula: 'Y=ALU(A,B,Op)；Z=(Y=0)；N=Y7；C/V 仅算术运算有效',
    mode: 'combinational',
    inputPorts: toPorts([
      ['A', 8],
      ['B', 8],
      ['Op', 2],
    ]),
    outputPorts: toPorts([
      ['Y', 8],
      ['Z', 1],
      ['C', 1],
      ['N', 1],
      ['V', 1],
    ]),
    allowed: COMBINATIONAL_ALL,
    hints: [
      'Op 的低位 op0 控制加/减（Sub）与 AND/XOR 选择，高位 op1 选择算术通路还是逻辑通路。',
      '在 8 位加减器中：C_arith = Cout ⊕ Sub（ADD 输出进位，SUB 输出无符号借位），V_arith = XNOR(A7, Beff7) ∧ XOR(A7, Y7)。',
      '逻辑运算（op1=1）时需用 ¬op1 将 C 和 V 门控为 0；Z 与 N 始终基于最终选出的 Y 计算。',
    ],
    rewardName: 'ALU8',
    courseContrast: CONTRAST_CARRY_VS_V,
    expectedOutputs: ({ A, B, Op }) => byteALU4Flags(A, B, Op),
    cases: aluCases,
  },
  {
    id: 'L11',
    order: 11,
    ...metaOf('L11'),
    chapter: '四、CPU 微架构与门级计算机',
    goal: '组装程序计数器与取指电路：使能沿上 IR 捕获旧 PC 对应的 ROM 指令字，同时 PC 递增（PC+1）或跳转到 Target；R 优先清零 PC 与 IR。',
    formula: '沿上 IR ← ROM[旧PC]；PC ← Jump ? Target : (PC+1) mod 256',
    mode: 'sequential',
    inputPorts: toPorts([
      ['E', 1],
      ['Jump', 1],
      ['Target', 8],
      ['R', 1],
    ]),
    outputPorts: toPorts([
      ['PC', 8],
      ['IR', 16],
    ]),
    allowed: FETCH_ALL,
    fixedRomId: 'program',
    defaultProgram: [...architecturePrograms[0].words],
    hints: [
      '保留固定 ROM 节点 program：将 PC 输出接到 program.addr，program.q 接到 16 位使能寄存器 IR 的 D 端。',
      'PC 与 IR 共享 E 和 R：同一上升沿到来时，IR 读取的是变化前旧 PC 寻址的 ROM 指令。',
      'PC 需支持 255 + 1 回绕到 0，且 Jump=1 时写入 Target。',
    ],
    rewardName: 'InstructionFetch',
    courseContrast: CONTRAST_WORD_VS_BYTE_PC,
    expectedOutputs: (inputs) => sequentialOracle('L11')(inputs, true),
    sequences: () =>
      buildSequentialSequences('L11', toPorts([['E', 1], ['Jump', 1], ['Target', 8], ['R', 1]])),
  },
  {
    id: 'L12',
    order: 12,
    ...metaOf('L12'),
    chapter: '四、CPU 微架构与门级计算机',
    goal: '构造三阶段时序（Fetch 0 → Decode 1 → Execute 2）与指令控制器（CU）：仅合法指令在 Phase=2 时激活对应控制信号；Invalid 不受 Phase 影响。',
    formula: 'Phase ← (Phase+1) mod 3；执行控制 = Valid ∧ (Phase=2) ∧ 译码',
    mode: 'sequential',
    inputPorts: toPorts([
      ['Instruction', 16],
      ['Z', 1],
      ['E', 1],
      ['Stop', 1],
      ['R', 1],
    ]),
    outputPorts: toPorts([
      ['Phase', 2],
      ['Execute', 1],
      ['WA', 1],
      ['WB', 1],
      ['ALUOp', 2],
      ['MemWrite', 1],
      ['MemRead', 1],
      ['Jump', 1],
      ['OutWrite', 1],
      ['Halt', 1],
      ['Invalid', 1],
    ]),
    allowed: SEQUENTIAL_ALL,
    hints: [
      '2 位 DFF 记录 Phase（00→01→10→00）：next0 = ¬(q0 ∨ q1)，next1 = q0 ∧ ¬q1；由 E ∧ ¬Stop 门控。',
      '16 位指令拆分为 Opcode(15..12)、Param(11..8)、Imm(7..0)：合法操作码为 0..9，且保留位必须为 0。',
      'JZ(7) 需同时满足 Z=1 才产生 Jump；ALUOp 仅在合法 SUB(3) 且 Phase=2 时为 01。',
    ],
    rewardName: 'TimingAndCU',
    expectedOutputs: (inputs) => ({
      Phase: 0,
      Execute: 0,
      ...instructionControl({ Instruction: inputs.Instruction, Z: inputs.Z, Phase: 0 }),
    }),
    sequences: () =>
      buildSequentialSequences(
        'L12',
        toPorts([
          ['Instruction', 16],
          ['Z', 1],
          ['E', 1],
          ['Stop', 1],
          ['R', 1],
        ])
      ),
  },
  {
    id: 'L13',
    order: 13,
    ...metaOf('L13'),
    chapter: '四、CPU 微架构与门级计算机',
    goal: '将 PC、ROM、IR、三阶段时序、指令控制器、数据通路与 256 字节 RAM 装配为完整可运行的门级 8 位 CPU！',
    formula: 'Fetch(0) → Decode(1) → Execute(2)；门级网表真实执行全部 10 条指令',
    mode: 'sequential',
    inputPorts: toPorts([
      ['E', 1],
      ['R', 1],
    ]),
    outputPorts: toPorts([
      ['PC', 8],
      ['IR', 16],
      ['Phase', 2],
      ['A', 8],
      ['B', 8],
      ['Z', 1],
      ['Out', 8],
      ['Halt', 1],
      ['Fault', 1],
      ['Memory', 8],
    ]),
    allowed: CPU_ALL,
    fixedRomId: 'program',
    defaultProgram: [...architecturePrograms[0].words],
    hints: [
      'ROM 节点固定 ID 为 program；阶段 0（Phase=0）且未停机时使能 IR 捕获 ROM[PC]。',
      '阶段 2（Execute=1）时驱动数据通路执行，并在非 Halt/Fault 时推进 PC（顺序 +1 或跳转 Target）。',
      'RAM 接收数据通路的 Addr、Store、MemWrite 与全局 R，并将 RAM.q 接回 Data 与顶层输出 Memory。',
    ],
    rewardName: 'Computer8',
    courseContrast: CONTRAST_WORD_VS_BYTE_PC,
    expectedOutputs: (inputs) => sequentialOracle('L13')(inputs, true),
    sequences: () => buildSequentialSequences('L13', toPorts([['E', 1], ['R', 1]])),
  },
  {
    id: 'L14',
    order: 14,
    ...metaOf('L14'),
    chapter: '四、CPU 微架构与门级计算机',
    goal: '在你亲手建成的真门级 8 位 CPU 上编写汇编：从 RAM[240] 读取 n，将其备份到 RAM[242]，再循环倒数输出 n, n−1, …, 0 后执行 HLT 正常停机。',
    formula: 'RAM[242] ← n；OUT 序列 = [n, n−1, …, 0]；HLT 停机',
    mode: 'program',
    inputPorts: toPorts([
      ['E', 1],
      ['R', 1],
    ]),
    outputPorts: toPorts([
      ['PC', 8],
      ['IR', 16],
      ['Phase', 2],
      ['A', 8],
      ['B', 8],
      ['Z', 1],
      ['Out', 8],
      ['Halt', 1],
      ['Fault', 1],
      ['Memory', 8],
    ]),
    allowed: CPU_ALL,
    fixedRomId: 'program',
    defaultProgram: [],
    hints: [
      'LOAD 240 读取初值 n 到 A（同时更新零标志 Z），随后 STORE 242 将其备份到 RAM[242]。',
      'MOVI B, 1 准备递减步长 1（写 B 不会破坏 Z 标志！），然后进入 loop: OUT → JZ done → SUB → JMP loop。',
      '完成后你也可以体会仅 2 个寄存器与直接寻址的局限，直接进入下一阶段 CS-RISC-16！',
    ],
    courseContrast: CONTRAST_WORD_VS_BYTE_PC,
    expectedOutputs: () => ({
      PC: 0,
      IR: 0,
      Phase: 0,
      A: 0,
      B: 0,
      Z: 0,
      Out: 0,
      Halt: 0,
      Fault: 0,
      Memory: 0,
    }),
    programCases: l14ProgrammingCases,
  },
  {
    id: 'S-LOGIC',
    order: 99,
    ...metaOf('S-LOGIC'),
    chapter: '自由沙盒',
    goal: '自由实验区：任意增删输入/输出端口（1/2/4/8/16 位）、逻辑门、DFF、ROM、RAM 与教学复用组件，实时观察波形与诊断。',
    formula: '自由门级实验室（DigitalJS + 编译求值器）',
    mode: 'sandbox',
    inputPorts: toPorts([
      ['A', 1],
      ['B', 1],
      ['BusA', 4],
    ]),
    outputPorts: toPorts([
      ['Y', 1],
      ['BusY', 4],
    ]),
    allowed: CPU_ALL,
    hints: [
      '可使用画布工具栏自由添加任意位宽的 INPUT / OUTPUT 端口与所有 12 种基础元件。',
      '选中多个逻辑门后点击“封装组件”，即可创建自己的可复用子电路模块。',
    ],
    expectedOutputs: () => ({ Y: 0, BusY: 0 }),
  },
];

export const LOGIC_LEVEL_BY_ID: Readonly<Record<LogicLevelId, LogicLevelSpec>> = Object.fromEntries(
  LOGIC_LEVEL_SPECS.map((level) => [level.id, level])
) as Record<LogicLevelId, LogicLevelSpec>;

export function isLogicLevelId(id: string): id is LogicLevelId {
  return Object.hasOwn(LOGIC_LEVEL_BY_ID, id);
}

export function getLogicLevel(id: LogicLevelId): LogicLevelSpec {
  const level = LOGIC_LEVEL_BY_ID[id];
  if (!level) throw new Error(`逻辑关卡不存在：${id}`);
  return level;
}

export function isProgrammingLevel(id: LogicLevelId): boolean {
  return getLogicLevel(id).mode === 'program';
}

export function isSandboxLevel(id: LogicLevelId): boolean {
  return getLogicLevel(id).mode === 'sandbox';
}

export function levelHasFixedRom(id: LogicLevelId): boolean {
  return Boolean(getLogicLevel(id).fixedRomId);
}

export function testInputs(id: LogicLevelId): Inputs[] {
  const level = getLogicLevel(id);
  if (level.mode !== 'combinational') return [];
  if (level.cases) return level.cases();
  const ports = level.inputPorts;
  const totalBits = ports.reduce((total, port) => total + port.bits, 0);
  return Array.from({ length: 2 ** totalBits }, (_, index) => {
    let shift = totalBits;
    return Object.fromEntries(
      ports.map((port) => {
        shift -= port.bits;
        return [port.id, (index >> shift) & ((1 << port.bits) - 1)];
      })
    );
  });
}

export function testSequences(id: LogicLevelId): TestSequence[] {
  return getLogicLevel(id).sequences?.() ?? [];
}

export function programmingCases(id: LogicLevelId): ProgramCase[] {
  return getLogicLevel(id).programCases?.() ?? [];
}
