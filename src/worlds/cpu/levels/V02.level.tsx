import { useMemo } from 'react';
import type { LevelModule, LevelViewProps, TimedAction } from '../../../platform/contracts.ts';
import { sfx } from '../../../platform/audio/sfx.ts';
import type { V3 } from '../../../platform/three/primitives.tsx';
import { decodeV8, describeV8, hex2, hex4, stepV8 } from '../engine/v8.ts';
import { useFollowFocus } from '../scenes/fx.tsx';
import { executedPcs } from '../scenes/sceneMath.ts';
import { DestMarker, ExecutionTrail } from '../scenes/V02Fx.tsx';
import { v8MemPos, V8MachineView } from '../scenes/V8Scene.tsx';
import { V02Panel } from '../ui/V02Panel.tsx';
import {
  bootRound,
  correctPrediction,
  createV02State,
  destLabel,
  gradeV02,
  reduceV02,
  roundProgram,
  serializeV02,
  TRACE_ROUNDS,
  type V02Action,
  type V02State,
} from './v02Runtime.ts';

const HOME_TARGET: V3 = [0, 0, -2.6];

/** Camera target for the PC: a third of the way from the machine's centre toward the next instruction. */
function pcFocus(pc: number): V3 {
  const p = v8MemPos(pc);
  return [HOME_TARGET[0] + (p[0] - HOME_TARGET[0]) * 0.35, 0, HOME_TARGET[2] + (p[2] - HOME_TARGET[2]) * 0.35];
}

function V02Scene({ state, dispatch, quality, phase, autoPlaying, grade }: LevelViewProps<V02State, V02Action>) {
  const prog = roundProgram(state.round);
  const codeAddrs = Object.keys(prog.bytes).map(Number);
  const watch = TRACE_ROUNDS[state.round].asked.flatMap((q) => (q.kind === 'mem' ? [q.addr] : []));
  const m = state.machine;
  const boot = useMemo(() => bootRound(state.round), [state.round]);
  const pcs = useMemo(() => executedPcs(boot, m.steps), [boot, m.steps]);
  const playing = phase === 'play';
  const canPick = playing && !autoPlaying && !m.halted;
  const passed = phase === 'result' && Boolean(grade?.passed);
  useFollowFocus(pcFocus(m.pc), state.tick, playing);
  const pick = (dest: V02State['dest']) => {
    sfx('tick', { gain: 0.5 });
    dispatch({ type: 'setDest', dest });
  };
  return (
    <group>
      <V8MachineView
        machine={m}
        tick={state.tick}
        quality={quality}
        codeAddrs={codeAddrs}
        watchMem={watch}
        onPickReg={canPick ? (index) => pick({ kind: 'reg', index }) : undefined}
        onPickMem={canPick ? (addr) => pick({ kind: 'mem', addr }) : undefined}
        onPickPc={canPick ? () => pick({ kind: 'jump' }) : undefined}
      />
      <ExecutionTrail pcs={pcs} machine={m} passed={passed} />
      <DestMarker dest={state.dest} machine={m} visible={playing && !m.halted} />
    </group>
  );
}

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
      push({ type: 'nextRound' }, 1500, '第 1 题完成：R0 = A6，R1 = A6，R2 = 4C，[A0] = A6。换期末小测那道题。');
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
    steps: ['看 PC 指向的两个字节，第一个十六进制数字是操作码', '选出这条指令会改变的位置，填上新值', '按「执行这一步并核对」，引擎真的执行一步来检查你的预测', '两道题都追到停机后提交'],
    hints: [
      '每条指令最多改一个地方：寄存器、内存或 PC。先查操作码：1、2、4–A 改寄存器，3 改内存，B 可能改 PC，C 停机。',
      '加法 5RST 是补码加法，超过 8 位的进位直接丢掉（A6 + A6 = 14C，只留 4C）。B 号指令比较的是 R 和 R0，相等才跳。',
      '第 1 题答案：R0 = A6、R1 = A6、R2 = 4C、[A0] = A6。第 2 题里 x − y 的符号位是 1，所以会跳到 98，把 y = 94 存进 A2。',
    ],
    contrast: {
      course: '课本第 2 章和作业、考试都考这种题：给一段十六进制机器码，问停机时各寄存器和内存的值。',
      here: '这一关把每一步都拆开：你先猜，引擎再真的执行一次，左边的寄存器柱和内存格子会把变化演给你看。',
    },
    takeaway: '机器只会一条条地取指、译码、执行；看懂操作码和三个操作数，就能逐拍推出机器的状态。',
  },
  layout: 'workspace',
  createInitialState: createV02State,
  reduce: reduceV02,
  grade: gradeV02,
  autoSolve: demo,
  serializeDraft: serializeV02,
  Scene: V02Scene,
  Panel: V02Panel,
  camera: { position: [0, 12.5, 9.5], target: [0, 0, -2.6] },
  intro: [
    { position: [-0.2, 4.2, -1.8], target: [-0.1, 0, -6.6], durationMs: 2600, caption: '这就是课本里的机器：256 个字节的内存，每一格存 2 个十六进制数字。' },
    { position: [-3.8, 3.4, 3.6], target: [-1.2, 0.4, -1.6], durationMs: 2400, caption: 'PC 指向下一条指令；取指时两个字节一起进入 IR，PC 加 2。' },
    { position: [0, 12.5, 9.5], target: [0, 0, -2.6], durationMs: 2000, caption: '前排是 16 个寄存器。每执行一步，先猜猜哪根柱子会变。' },
  ],
};

export default V02;
