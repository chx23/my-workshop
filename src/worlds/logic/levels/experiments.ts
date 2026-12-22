import type { Inputs, LogicLevelId, Signal } from '../engine/contracts.ts';
import { encodeInstruction } from '../engine/architectureSpec.ts';
import { createProbe, type CircuitProbe } from '../engine/probe.ts';
import { getLogicLevel } from './catalog.ts';
import { referenceCircuit, teachingLibrary } from './referenceCircuits.ts';

/*
 * One question per lesson, answered by running the player's own board. The right answer is never
 * written down here: the same steps are run on the reference circuit and read the same way.
 */

export interface ExperimentStep {
  readonly inputs: Inputs;
  readonly ticks?: number;
}
type Seen = Readonly<Record<string, Signal>>;

export interface Experiment {
  readonly question: string;
  readonly options: readonly string[];
  readonly steps: readonly ExperimentStep[];
  /** Which option the lamps show, given the outputs after every step. −1 while some lamp is undriven. */
  readonly read: (seen: readonly Seen[]) => number;
  readonly why: string;
  /** Something to break by hand afterwards. */
  readonly next: string;
}

const num = (...v: (Signal | undefined)[]): number[] | null => (v.every((x) => typeof x === 'number') ? (v as number[]) : null);
const ones = (n: number) => n.toString(2).replaceAll('0', '').length;
const STORE = encodeInstruction(5, 0, 240);

export const EXPERIMENTS: Partial<Record<LogicLevelId, Experiment>> = {
  L01: {
    question: '把 A 从 0 拨到 1，Y 灯会怎样？',
    options: ['亮起来', '灭掉', '没反应'],
    steps: [{ inputs: { A: 0 } }, { inputs: { A: 1 } }],
    read: ([a, b]) => {
      const v = num(a.Y, b.Y);
      return !v ? -1 : v[0] === v[1] ? 2 : v[1] ? 0 : 1;
    },
    why: '两个输入接在一起，与非门就只剩“取反”。',
    next: '拔掉一根输入线再拨 A：没人驱动的脚读不出数，灯也说不清。',
  },
  L02: {
    question: 'A 和 B 都拨到 1，哪盏灯是灭的？',
    options: ['AND', 'OR', 'XOR'],
    steps: [{ inputs: { A: 1, B: 1 } }],
    read: ([s]) => {
      const v = num(s.AND, s.OR, s.XOR);
      return v ? v.indexOf(0) : -1;
    },
    why: '异或只认“不一样”。两边都是 1，它就灭了，进位的活留给 AND。',
    next: '拔掉通向 XOR 的一根线，看看另外两盏灯受不受影响。',
  },
  L03: {
    question: 'S 是 0。这时拨动 B1，Y1 会跟着变吗？',
    options: ['会', '不会'],
    steps: [{ inputs: { S: 0, A1: 0, B1: 0 } }, { inputs: { S: 0, A1: 0, B1: 1 } }],
    read: ([a, b]) => {
      const v = num(a.Y1, b.Y1);
      return !v ? -1 : v[0] === v[1] ? 1 : 0;
    },
    why: 'S=0 把 B 那一路的与门关上了，B 怎么动都过不去。',
    next: '把 S 和 ¬S 两根线对调，两路就反过来了。',
  },
  L04: {
    question: '15 + 1，四位 Sum 里会剩几盏灯亮着？',
    options: ['0 盏', '1 盏', '4 盏'],
    steps: [{ inputs: { A: 15, B: 0, Cin: 0 } }, { inputs: { A: 15, B: 1, Cin: 0 } }],
    read: ([, s]) => {
      const v = num(s.Sum, s.Cout);
      return v ? [0, 1, 4].indexOf(ones(v[0])) : -1;
    },
    why: '每一列都满二进一，进位一路推到 Cout。16 要五位才写得下。',
    next: '拔掉中间一根进位线再试 15 + 1，看它断在哪一列。',
  },
  L05: {
    question: '7 − (−1) 应该是 8。四位补码读出来是多少？',
    options: ['8', '−8', '6'],
    steps: [{ inputs: { A: 7, B: 0 } }, { inputs: { A: 7, B: 15 } }],
    read: ([, s]) => {
      const v = num(s.Diff, s.V);
      return v ? [8, -8, 6].indexOf(v[0] > 7 ? v[0] - 16 : v[0]) : -1;
    },
    why: '四位补码最大是 7。结果顶翻了符号位，V 灯就是来报这件事的。',
    next: '打开「电路图」，把常量 1 改成 0，再算 5 − 3：得 1，少了“加一”就少 1。',
  },
  L06: {
    question: 'E 开着，D 是 1，打一拍。再把 D 拨回 0，先不打拍。Q 是几？',
    options: ['0', '1'],
    steps: [{ inputs: { D: 1, E: 1, R: 0 }, ticks: 1 }, { inputs: { D: 0, E: 1, R: 0 } }],
    read: ([, s]) => {
      const v = num(s.Q);
      return v ? v[0] : -1;
    },
    why: 'Q 只在打拍的那一瞬间抄 D，抄完就不看了。现在再打一拍，它才变成 0。',
    next: '拔掉从 q 绕回来的那根线：E=0 时它就忘了自己是谁。',
  },
  L07: {
    question: '计数器已经是 15，再往上数一拍会怎样？',
    options: ['变成 16', '回到 0', '停在 15'],
    steps: [
      { inputs: { R: 1, CntE: 0, Down: 0, RegE: 0, D: 0 }, ticks: 1 },
      { inputs: { R: 0, CntE: 1, Down: 1 }, ticks: 1 },
      { inputs: { R: 0, CntE: 1, Down: 0 }, ticks: 1 },
    ],
    read: (s) => {
      const v = num(s[1].CntQ, s[2].CntQ);
      return v ? [16, 0, 15].indexOf(v[1]) : -1;
    },
    why: '四位装不下 16，进位丢掉，正好回到 0。',
    next: '拔掉步长那根线再打几拍，圈断了就数不下去。',
  },
  L08: {
    question: '两级都是 0。D 送 9，打一拍；再送 3，打一拍。Q 是几？',
    options: ['0', '3', '9'],
    steps: [{ inputs: { D: 9, E: 1, R: 0 }, ticks: 1 }, { inputs: { D: 3, E: 1, R: 0 }, ticks: 1 }],
    read: ([, s]) => {
      const v = num(s.Q);
      return v ? [0, 3, 9].indexOf(v[0]) : -1;
    },
    why: '第二拍到来时，第一级里还是 9，第二级抄走的就是它。3 才刚进第一级。',
    next: '把第二级的 D 改接到输入 D，两级就同时变了，流水也没了。',
  },
  L09: {
    question: '四格都是 0。W 拨到 1，D 拨成 9，先不打拍。Q 会变成 9 吗？',
    options: ['会', '不会'],
    steps: [{ inputs: { Addr: 1, D: 0, W: 0, R: 0 } }, { inputs: { Addr: 1, D: 9, W: 1, R: 0 } }],
    read: ([, s]) => {
      const v = num(s.Q);
      return !v ? -1 : v[0] === 9 ? 0 : 1;
    },
    why: '写入要等时钟沿。按一下「打一拍」，Q 就是 9。',
    next: '拔掉 1 号格的选通线，换个 D 再打一拍：1 号格读不出数了，没人告诉它该不该抄。',
  },
  L10: {
    question: '算 127 + 1，除了 N，还有哪盏标志灯会亮？',
    options: ['Z 结果是零', 'C 有进位', 'V 溢出'],
    steps: [{ inputs: { A: 127, B: 0, Op: 0 } }, { inputs: { A: 127, B: 1, Op: 0 } }],
    read: ([, s]) => {
      const v = num(s.Z, s.C, s.V);
      return v ? v.indexOf(1) : -1;
    },
    why: '当无符号数看，128 没超出 8 位；当有符号数看，两个正数加出了负数。',
    next: '拔掉加法器 Cin 的线，再算 9 − 4：最低位读不出数，它不知道加不加一。',
  },
  L11: {
    question: '打一拍，PC 加一，IR 也抄下一条指令。抄的是 PC 什么时候指着的？',
    options: ['加一之前', '加一之后'],
    steps: [{ inputs: { E: 0, Jump: 0, Target: 0, R: 1 }, ticks: 1 }, { inputs: { E: 1, Jump: 0, Target: 0, R: 0 }, ticks: 1 }],
    read: ([, s]) => {
      const words = getLogicLevel('L11').defaultProgram ?? [];
      const v = num(s.PC, s.IR);
      return !v ? -1 : v[1] === words[v[0]] ? 1 : v[1] === words[v[0] - 1] ? 0 : -1;
    },
    why: 'PC 和 IR 在同一个沿上动。沿到来之前，ROM 口上放的还是旧地址的那一条。',
    next: '拔掉 PC 通往 ROM 的线，取指就不知道该看哪一格了。',
  },
  L12: {
    question: '给它一条 STORE，走完三拍。WA（写 A 寄存器）会亮吗？',
    options: ['会', '不会'],
    steps: [
      { inputs: { Instruction: STORE, Z: 0, E: 1, Stop: 0, R: 1 }, ticks: 1 },
      { inputs: { R: 0 }, ticks: 1 },
      { inputs: { R: 0 }, ticks: 1 },
    ],
    read: (s) => {
      const v = num(...s.map((x) => x.WA));
      return v ? (v.includes(1) ? 0 : 1) : -1;
    },
    why: 'STORE 只写存储器，执行拍亮的是 MemWrite。A 寄存器没它的事。',
    next: '拔掉译码器 Op2（ADD）那根线：STORE 用不着，WA 却也读不出数。',
  },
  L13: {
    question: '做完一条指令，PC 往前走一格，要打几拍？',
    options: ['1 拍', '3 拍', '4 拍'],
    steps: [{ inputs: { E: 1, R: 1 }, ticks: 1 }, ...Array.from({ length: 4 }, () => ({ inputs: { E: 1, R: 0 }, ticks: 1 }))],
    read: (s) => {
      const v = num(...s.map((x) => x.PC));
      return v ? [1, 3, 4].indexOf(v.findIndex((pc) => pc !== v[0])) : -1;
    },
    why: '取指、译码、执行各占一拍，PC 在执行拍的末尾才动。',
    next: '拔掉 IR 使能的线，再打几拍：IR 先读不出数，接着 PC 也读不出了。',
  },
};

/** Runs the steps from reset and returns the outputs after each. */
export function runExperiment(probe: CircuitProbe, exp: Experiment, base: Inputs): Seen[] {
  let state = null as ReturnType<CircuitProbe['evaluate']>['state'] | null;
  let inputs = { ...base };
  return exp.steps.map((step) => {
    inputs = { ...inputs, ...step.inputs };
    let snap = probe.evaluate(inputs, state);
    for (let i = 0; i < (step.ticks ?? 0); i += 1) snap = probe.evaluate(inputs, snap.state, true);
    state = snap.state;
    return snap.outputs;
  });
}

const answers = new Map<LogicLevelId, number>();
/** The answer the reference circuit gives. */
export function referenceAnswer(levelId: LogicLevelId): number {
  const exp = EXPERIMENTS[levelId];
  if (!exp) return -1;
  let a = answers.get(levelId);
  if (a === undefined) {
    const base = Object.fromEntries(getLogicLevel(levelId).inputPorts.map((p) => [p.id, 0]));
    a = exp.read(runExperiment(createProbe(referenceCircuit(levelId), teachingLibrary()), exp, base));
    answers.set(levelId, a);
  }
  return a;
}
