import type { TimedAction } from '../../../platform/contracts.ts';
import { getRiscLevel } from './riscLevels.ts';
import { createRiscLevel } from './riscModule.tsx';
import { towerRoom } from './rooms.ts';
import type { RiscAction } from './riscRuntime.ts';

const spec = getRiscLevel('R04');
const PLACEHOLDER = '  MOVI R0, 0\n';
const WITH_LOAD = spec.starterSource.replace(PLACEHOLDER, '  LDR R1, [FP + 2]    ; 取出参数 x\n' + PLACEHOLDER);
const SOLVED = WITH_LOAD.replace(PLACEHOLDER, '  MUL R0, R1, R1      ; R0 = x * x\n');

function demo(): TimedAction<RiscAction>[] {
  const steps: TimedAction<RiscAction>[] = [
    { action: { type: 'edit', source: spec.starterSource }, delayMs: 300, caption: '从起始代码开始：主程序已经会 PUSH 参数、CALL square。' },
    { action: { type: 'selectInputs', index: 0 }, delayMs: 300, caption: '用输入 3, 4, 5 来演示。' },
    { action: { type: 'edit', source: WITH_LOAD }, delayMs: 1200, caption: '搭好栈帧后，参数在 [FP + 2]：先把它读进 R1。' },
    { action: { type: 'edit', source: SOLVED }, delayMs: 1200, caption: '把占位的 MOVI R0, 0 换成 MUL R0, R1, R1，平方放进 R0 返回。' },
  ];
  // Walk through the first call so the stack tower visibly grows and shrinks.
  const walk: [number, string][] = [
    [3, '先跑过初始化的 3 条 MOVI。'],
    [5, '判断还剩几个数，读入第一个并 PUSH，栈塔长高一层。'],
    [1, 'CALL：返回地址被压进栈，PC 跳进 square。'],
    [2, 'PUSH FP、MOV FP, SP：搭好栈帧。'],
    [2, 'LDR 从 [FP + 2] 取到参数，MUL 算出平方。'],
    [3, '拆栈帧，RET 弹出返回地址，回到主程序。'],
  ];
  for (const [count, caption] of walk) {
    for (let i = 0; i < count; i += 1) {
      steps.push({ action: { type: 'step', unit: 'instruction' }, delayMs: i === 0 ? 900 : 520, caption });
    }
  }
  steps.push({ action: { type: 'run' }, delayMs: 1600, caption: '剩下两次调用一口气跑完：OUT 应该是 50，SP 回到 0xDFF。' });
  return steps;
}

export default createRiscLevel({
  id: 'R04',
  brief: {
    goal: '补全子程序 square(x)，让主程序调用它三次，输出 a² + b² + c²，停机时栈要回到原位。',
    steps: ['看懂主程序怎样 PUSH 参数、CALL square、再回收参数槽', '在 square 里从 [FP + 2] 读出参数，把 x × x 放进 R0', '单步运行，看栈塔在每次调用时长高又落回'],
    hints: [
      '主程序已经写好了，只有 square 里的 MOVI R0, 0 是占位。参数在栈上，不在寄存器里。',
      '搭好栈帧后，FP 指向旧 FP，FP + 1 是返回地址，FP + 2 才是调用方 PUSH 进来的参数。',
      '把 MOVI R0, 0 换成两行：LDR R1, [FP + 2] 和 MUL R0, R1, R1。',
    ],
    contrast: {
      course: '课本第 2 章的机器没有栈和 CALL / RET。课件第 5 章第 52–53 页用 JUMP R0, 90 跳进子程序，再用 JUMP R0, 88 跳回来：回来的地址写死在指令里，换个地方调用就回错了。',
      here: 'CS-RISC-16 有硬件栈：CALL 自动把返回地址压栈，RET 再弹出来，同一个子程序可以从任意位置反复调用。',
    },
    takeaway: '函数调用就是三件事：参数和返回地址放到栈上，跳过去，用完再原样拆掉。',
  },
  autoSolve: demo,
  room: {
    ...towerRoom(0),
    intro: [
      { position: [2, 7.2, 11], target: [1.9, 5.8, 1], durationMs: 2800, caption: '这座塔就是栈。PUSH 往上放一块，POP 从顶上拿走一块。橙色箭头 SP 总指着最上面那块。塔越高，地址越小。' },
      { position: [-2.4, 7.4, 11], target: [-2.4, 6.2, 1], durationMs: 2400, caption: 'CALL 要跳去别处，先把回来的地址压进塔里。RET 再从塔顶取回它。' },
    ],
  },
});
