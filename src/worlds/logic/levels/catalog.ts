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
  readonly mode: LogicLevelMode;
  readonly inputPorts: readonly Port[];
  readonly outputPorts: readonly Port[];
  readonly allowed: readonly GateType[];
  readonly fixedRomId?: string;
  readonly defaultProgram?: readonly number[];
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
    mode: 'combinational',
    inputPorts: toPorts([['A', 1]]),
    outputPorts: toPorts([['Y', 1]]),
    allowed: ['NAND'],
    expectedOutputs: ({ A }) => ({ Y: 1 - (A & 1) }),
  },
  {
    id: 'L02',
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
    expectedOutputs: ({ A, B }) => ({ AND: A & B, OR: A | B, XOR: A ^ B }),
  },
  {
    id: 'L03',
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
    expectedOutputs: ({ A1, B1, A4, B4, S }) => ({ Y1: S ? B1 : A1, Y4: S ? B4 : A4 }),
  },
  {
    id: 'L04',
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
    expectedOutputs: ({ A, B, Cin }) => {
      const total = A + B + Cin;
      return { Sum: total & 15, Cout: (total >> 4) & 1 };
    },
  },
  {
    id: 'L05',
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
    expectedOutputs: ({ A, B }) => subtractor4Oracle(A, B),
  },
  {
    id: 'L06',
    mode: 'sequential',
    inputPorts: toPorts([
      ['D', 1],
      ['E', 1],
      ['R', 1],
    ]),
    outputPorts: toPorts([['Q', 1]]),
    allowed: SEQUENTIAL_ALL,
    expectedOutputs: (inputs) => sequentialOracle('L06')(inputs, true),
    sequences: () => buildSequentialSequences('L06', toPorts([['D', 1], ['E', 1], ['R', 1]])),
  },
  {
    id: 'L07',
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
    expectedOutputs: (inputs) => sequentialOracle('L08')(inputs, true),
    sequences: () => buildSequentialSequences('L08', toPorts([['D', 4], ['E', 1], ['R', 1]])),
  },
  {
    id: 'L09',
    mode: 'sequential',
    inputPorts: toPorts([
      ['Addr', 2],
      ['D', 4],
      ['W', 1],
      ['R', 1],
    ]),
    outputPorts: toPorts([['Q', 4]]),
    allowed: SEQUENTIAL_ALL,
    expectedOutputs: (inputs) => sequentialOracle('L09')(inputs, true),
    sequences: () =>
      buildSequentialSequences('L09', toPorts([['Addr', 2], ['D', 4], ['W', 1], ['R', 1]])),
  },
  {
    id: 'L10',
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
    expectedOutputs: ({ A, B, Op }) => byteALU4Flags(A, B, Op),
    cases: aluCases,
  },
  {
    id: 'L11',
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
    expectedOutputs: (inputs) => sequentialOracle('L11')(inputs, true),
    sequences: () =>
      buildSequentialSequences('L11', toPorts([['E', 1], ['Jump', 1], ['Target', 8], ['R', 1]])),
  },
  {
    id: 'L12',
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
    expectedOutputs: (inputs) => sequentialOracle('L13')(inputs, true),
    sequences: () => buildSequentialSequences('L13', toPorts([['E', 1], ['R', 1]])),
  },
  {
    id: 'L14',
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
