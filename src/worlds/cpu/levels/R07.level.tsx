import type { LevelModule, TimedAction } from '../../../platform/contracts.ts';
import { PipelineScene } from '../scenes/PipelineScene.tsx';
import { R07Panel } from '../ui/R07Panel.tsx';
import { createR07State, gradeR07, R07_BUDGET, reduceR07, serializeR07, type R07Action, type R07State } from './r07Runtime.ts';

function demo(): TimedAction<R07Action>[] {
  const s: TimedAction<R07Action>[] = [];
  const add = (action: R07Action, delayMs: number, caption: string) => s.push({ action, delayMs, caption });
  add({ type: 'cycle', n: 0 }, 300, '五级流水线：每条指令依次经过取指、译码、执行、访存、写回，每拍往右走一格。');
  add({ type: 'clock' }, 900, '第 1 拍：MOVI 进入取指。');
  add({ type: 'clock' }, 650, '第 2 拍：MOVI 译码，下一条 LDR 已经在取指了。');
  add({ type: 'clock' }, 650, '第 3 拍：三条指令同时在流水线里。');
  add({ type: 'clock' }, 900, 'LDR R1 要用 R6，可 MOVI 第 5 拍才写回：没有转发，只能在译码级干等。');
  add({ type: 'cycle', n: 9 }, 1600, '红色的点就是停顿，执行级空出来的格子是“气泡”。不转发一共要 24 拍。');
  add({ type: 'forwarding', on: true }, 1800, '打开旁路转发：EX 算出的结果直接送给下一条指令的 EX，不必等写回。金色弧线就是转发通路。');
  add({ type: 'cycle', n: 7 }, 1700, '降到 16 拍，可还剩 2 拍停顿：LDR 的数据要到访存级结束才拿得到，紧跟着用它的 ADD 必须等一拍。');
  add({ type: 'move', from: 7, to: 6 }, 1800, '能不能乱调顺序？把 MUL 挪到 SUB 前面试试……');
  add({ type: 'move', from: 6, to: 7 }, 2000, '面板下方变红：MUL 读到了还没算好的 R3，结果错了。挪回去。');
  add({ type: 'move', from: 3, to: 4 }, 1600, '正确的做法：ADD 不依赖后两条 LDR，把它往下挪，让 LDR 的结果有时间回来。');
  add({ type: 'move', from: 4, to: 5 }, 1200, 'ADD 挪到两条 LDR 后面。');
  add({ type: 'cycle', n: 0 }, 1300, `停顿全部消失：${R07_BUDGET} 拍，CPI 1.40，输出仍然是 60。从头看一遍。`);
  for (let c = 1; c <= R07_BUDGET; c += 1) add({ type: 'clock' }, c === 1 ? 900 : 380, c < R07_BUDGET ? '每拍都有一条新指令进来，执行级一直没有空。' : '编译器调度 + 硬件转发，一起把停顿消灭了。');
  return s;
}

const R07: LevelModule<R07State, R07Action> = {
  id: 'R07',
  brief: {
    goal: `调整指令顺序、决定是否打开旁路转发，让这段程序在 ${R07_BUDGET} 个周期内跑完，而且输出不变。`,
    steps: ['先走几拍，看停顿（红点）出现在哪条指令上、在等谁', '打开旁路转发，看哪些停顿消失了、哪些还在', '用 ↑↓ 挪动不相关的指令，填进“装入—使用”之间的空档', `总周期 ≤ ${R07_BUDGET} 且真机输出不变就可以提交`],
    hints: [
      '没有转发时，后一条指令要等前一条写回才能读到寄存器；转发让 EX 的结果直接送给下一条。',
      '转发也救不了“LDR 后面紧跟着用它的结果”：数据在访存级才出来。要在中间塞一条不相关的指令。',
      '打开转发，把 ADD R1, R1, R2 挪到 LDR R4 后面（往下挪两格）。',
    ],
    contrast: {
      course: '课本把流水线讲成“洗衣—烘干—叠衣”的重叠，提到相关会让流水线停顿，但没有算具体停几拍。',
      here: '这里的周期数是引擎按每条指令的读写寄存器一拍一拍排出来的；挪动顺序后还会在真机上跑 3 组数据，结果变了就不算。',
    },
    takeaway: '流水线让多条指令重叠执行；数据相关会插入气泡，转发和重新排序能把气泡挤掉。',
  },
  layout: 'workspace',
  createInitialState: createR07State,
  reduce: reduceR07,
  grade: gradeR07,
  autoSolve: demo,
  serializeDraft: serializeR07,
  Scene: PipelineScene,
  Panel: R07Panel,
  camera: { position: [0, 15.5, 14.5], target: [0, 0, -4.2] },
  intro: [
    { position: [-6, 3, 4], target: [0, 0.3, 0], durationMs: 2400, caption: '五条车道是流水线的五级：取指、译码、执行、访存、写回。' },
    { position: [0, 15.5, 14.5], target: [0, 0, -4.2], durationMs: 2200, caption: '每一行是一个时钟周期。同一种颜色的方块，就是同一条指令一拍一拍往右走。' },
  ],
};

export default R07;
