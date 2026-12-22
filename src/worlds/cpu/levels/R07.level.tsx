import type { LevelModule, TimedAction } from '../../../platform/contracts.ts';
import { R07Panel } from '../ui/R07Panel.tsx';
import { createR07State, gradeR07, R07_BUDGET, R07_IDENTITY, reduceR07, serializeR07, type R07Action, type R07State } from './r07Runtime.ts';
import { drawRoom } from './rooms.ts';

function demo(): TimedAction<R07Action>[] {
  const s: TimedAction<R07Action>[] = [];
  const add = (action: R07Action, delayMs: number, caption: string) => s.push({ action, delayMs, caption });
  add({ type: 'cycle', n: 0 }, 300, '五个台子一条线：每条指令依次经过取指、译码、运算、访存、写回，每拍往右走一格。');
  add({ type: 'clock' }, 900, '第 1 拍：MOVI 进入取指。');
  add({ type: 'clock' }, 650, '第 2 拍：MOVI 译码，下一条 LDR 已经在取指了。');
  add({ type: 'clock' }, 650, '第 3 拍：三条指令同时在流水线里。');
  add({ type: 'clock' }, 900, 'LDR R1 要用 R6，可 MOVI 第 5 拍才写回：没有转发，只能在译码台干等。');
  add({ type: 'cycle', n: 9 }, 1600, '红点是停顿，运算台空出来的那一格是“气泡”。不转发一共要 24 拍。');
  add({ type: 'forwarding', on: true }, 1800, '插上转发线：运算台刚算出的结果直接送回运算台入口，不必等写回。金色的线就是它走的路。');
  add({ type: 'cycle', n: 7 }, 1700, '降到 16 拍，可还剩 2 拍停顿：LDR 的数据要到访存台才拿得到，紧跟着用它的 ADD 必须等一拍。');
  add({ type: 'move', from: 7, to: 6 }, 1800, '能不能乱调顺序？把 MUL 挪到 SUB 前面试试……');
  add({ type: 'move', from: 6, to: 7 }, 2000, '状态屏变红：MUL 读到了还没算好的 R3，结果错了。挪回去。');
  add({ type: 'move', from: 3, to: 4 }, 1600, '正确的做法：ADD 不依赖后两条 LDR，把它往下挪，让 LDR 的结果有时间回来。');
  add({ type: 'move', from: 4, to: 5 }, 1200, 'ADD 挪到两条 LDR 后面。');
  add({ type: 'cycle', n: 0 }, 1300, `停顿全部消失：${R07_BUDGET} 拍，平均每条 1.4 拍（CPI），输出仍然是 60。从头看一遍。`);
  for (let c = 1; c <= R07_BUDGET; c += 1) add({ type: 'clock' }, c === 1 ? 900 : 380, c <= R07_IDENTITY.length ? `前 ${R07_IDENTITY.length} 拍，每拍都有一条新指令进来，中间一次没停。` : c < R07_BUDGET ? '指令都进来了，剩下几拍等最后一条走完五个台子。' : '编译器调度 + 硬件转发，一起把停顿消灭了。');
  return s;
}

const R07: LevelModule<R07State, R07Action> = {
  id: 'R07',
  brief: {
    goal: `给指令托盘换个次序，决定要不要插转发线，让这段程序在 ${R07_BUDGET} 拍内跑完，输出不变。`,
    steps: ['先走几拍，看哪条指令停在译码台、在等谁', '先猜插上转发线还会不会停，再插上去看', '在传送带上拖动不相关的指令托盘，垫在“取数”和“用数”之间', `总拍数不超过 ${R07_BUDGET}，真机输出不变，就可以提交`],
    hints: [
      '没有转发时，后一条指令要等前一条写回才能读到寄存器；转发让运算台的结果直接送给下一条。',
      '转发也救不了“LDR 后面紧跟着用它的结果”：数据到访存台才出来。要在中间塞一条不相关的指令。',
      '打开转发，把 ADD R1, R1, R2 挪到 LDR R4 后面（往下挪两格）。',
    ],
    contrast: {
      course: '教材 2.6 节说，流水线让机器周期的几步重叠：这条还在执行，下一条已经在取。遇到 JUMP，先取来的就白取了。课件没有讲流水线。',
      here: '这里的拍数是引擎按每条指令的读写寄存器一拍一拍排出来的；挪动顺序后还会在真机上跑 3 组数据，结果变了就不算。',
    },
    takeaway: '流水线让多条指令重叠执行；后一条要等前一条的结果时就得停顿，转发和换次序能把停顿省掉。',
  },
  layout: 'stage',
  createInitialState: createR07State,
  reduce: reduceR07,
  grade: gradeR07,
  autoSolve: demo,
  serializeDraft: serializeR07,
  Panel: R07Panel,
  ...drawRoom(1),
  intro: [
    { position: [20.6, 8.4, 9.6], target: [20.6, 7.4, 1], durationMs: 2600, caption: '五个台子排成一条线：取指、译码、运算、访存、写回。一条指令走完一个，下一条就进来。' },
  ],
};

export default R07;
