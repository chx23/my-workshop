import type { LevelModule, TimedAction } from '../../../platform/contracts.ts';
import { decodeV8, describeV8, hex2, hex4, stepV8 } from '../engine/v8.ts';
import { ByteMachineScene } from '../scenes/byte/ByteMachineScene.tsx';
import { BYTE_CAMERAS, BYTE_KEEPSAKES, BYTE_SETS } from '../scenes/byte/layout.ts';
import { V02Panel } from '../ui/V02Panel.tsx';
import {
  correctPrediction,
  createV02State,
  destLabel,
  gradeV02,
  reduceV02,
  serializeV02,
  TRACE_ROUNDS,
  type V02Action,
  type V02State,
} from './v02Runtime.ts';

/** Plays the rest of the trace with correct predictions, narrating how each instruction is read. */
function demo(start: V02State): TimedAction<V02Action>[] {
  const out: TimedAction<V02Action>[] = [];
  let s = start;
  const push = (action: V02Action, delayMs: number, caption: string) => {
    out.push({ action, delayMs, caption });
    s = reduceV02(s, action);
  };
  if (!s.showText) push({ type: 'toggleText' }, 600, '先打开译文，对照课本的指令表看每条指令的意思。');
  let guard = 0;
  let showedMistake = false;
  while (guard < 80) {
    guard += 1;
    if (s.machine.halted) {
      if (s.round >= TRACE_ROUNDS.length - 1) break;
      push({ type: 'nextRound' }, 1500, '第 1 题完成：R0 = A6，R1 = A6，R2 = 4C，[A0] = A6。换 2024 年期中测验第 4 部分那道题。');
      continue;
    }
    const m = s.machine;
    const word = (m.mem[m.pc] << 8) | m.mem[(m.pc + 1) & 0xff];
    const d = decodeV8(word);
    const p = correctPrediction(m)!;
    if (!showedMistake && s.round === 1 && m.steps === 3) {
      // One deliberate slip: forgetting that XOR writes R4, not R2.
      showedMistake = true;
      push({ type: 'predict', dest: { kind: 'reg', index: 2 }, value: p.value }, 1200, `${hex4(word)}：想当然写成 R2？`);
      push({ type: 'commit' }, 900, '不对：引擎说改的不是 R2。9RST 的结果放在第二个数字 R 里，也就是 R4。');
    }
    const valueText = p.dest.kind === 'halt' ? '' : ` = ${hex2(p.value)}`;
    const why =
      d.op === 'ADD' && p.dest.kind === 'reg'
        ? `，${hex2(m.regs[d.s])} + ${hex2(m.regs[d.t])} 只留低 8 位`
        : d.op === 'JUMP'
          ? `：R${d.r.toString(16).toUpperCase()} = ${hex2(m.regs[d.r])}，R0 = ${hex2(m.regs[0])}`
          : '';
    push({ type: 'predict', dest: p.dest, value: p.value }, s.round === 0 ? 1300 : 900, `${hex4(word)}：${describeV8(d)}${why}，所以 ${destLabel(p.dest)}${valueText}。`);
    push({ type: 'commit' }, s.round === 0 ? 900 : 620, stepV8(m).trace.summary);
  }
  return out;
}

const V02: LevelModule<V02State, V02Action> = {
  id: 'V02',
  brief: {
    goal: '在每条指令执行之前，预测它会改变哪个寄存器或内存格子、改成多少，一直追到停机。',
    steps: ['PC 指着哪两个字节，机器就取哪两个，第一位数字说做什么', '点一格会变的地方：寄存器、内存、PC，或者按「停机」', '拨出新的值，按「执行一步」，机器真的走一步来核对', '两道题都追到停机后提交'],
    hints: [
      '每条指令最多改一个地方：寄存器、内存或 PC。先查操作码：1、2、4–A 改寄存器，3 改内存，B 可能改 PC，C 停机。',
      '加法 5RST 是补码加法，超过 8 位的进位直接丢掉（A6 + A6 = 14C，只留 4C）。B 号指令比较的是 R 和 R0，相等才跳。',
      '第 1 题答案：R0 = A6、R1 = A6、R2 = 4C、[A0] = A6。第 2 题里 x − y 的符号位是 1，所以会跳到 98，把 y = 94 存进 A2。',
    ],
    contrast: {
      course: '课本第 2 章和作业、考试都考这种题：给一段十六进制机器码，问停机时各寄存器和内存的值。',
      here: '这一关把每一步都拆开：你先猜，引擎再真的执行一次，数据沿着导线送到磁芯板和寄存器窗口。',
    },
    takeaway: '机器只会一条条地取指、译码、执行；看懂操作码和三个操作数，就能逐拍推出机器的状态。',
  },
  layout: 'stage',
  createInitialState: createV02State,
  reduce: reduceV02,
  grade: gradeV02,
  autoSolve: demo,
  serializeDraft: serializeV02,
  stageKey: 'byte-machine',
  set: BYTE_SETS[1],
  keepsakes: BYTE_KEEPSAKES,
  Scene: ByteMachineScene,
  Panel: V02Panel,
  camera: BYTE_CAMERAS[1],
  intro: [
    { position: [25, 7.2, 10.4], target: [24.9, 6.2, 1], durationMs: 2600, caption: '中间是磁芯存储板：256 格，每格一个字节。真机器里一颗磁环只记一位，一格要八颗，这里只画了示意。' },
    { position: [30.6, 7.2, 10.4], target: [31, 6.2, 1], durationMs: 2200, caption: '右边是 16 个寄存器。机器只能对它们做运算。' },
    { position: [24, 6.6, 9.4], target: [24, 2.6, 2.6], durationMs: 2400, caption: 'PC 记着下一条在哪。取来的指令放进 IR，译完就照做。' },
  ],
};

export default V02;
