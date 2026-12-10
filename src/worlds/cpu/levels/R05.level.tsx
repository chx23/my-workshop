import type { TimedAction } from '../../../platform/contracts.ts';
import { getRiscLevel } from './riscLevels.ts';
import { createRiscLevel } from './riscModule.tsx';
import { lineOf, stepScript, type RiscAction } from './riscRuntime.ts';

const spec = getRiscLevel('R05');
const TODO = '  ; TODO: 若 n <= 0 返回 1；否则递归调用 fact(n - 1)，返回后重读 [FP + 2] 并相乘\n  MOVI R0, 1\n';
const BASE = '  MOVI R2, 1\n  CMP R1, R2\n  JGE fact_rec        ; n ≥ 1 就去递归\n  MOVI R0, 1          ; 基例：fact(0) = 1\n  JMP fact_ret\n';
const REC =
  'fact_rec:\n  SUB R3, R1, R2      ; n − 1\n  PUSH R3             ; 压入实参 n − 1\n  CALL fact           ; R0 = fact(n − 1)\n  MOVI R2, 1\n  ADD SP, SP, R2      ; 收回参数槽\n  LDR R1, [FP + 2]    ; R1 被下一层改过，重新取本层的 n\n  MUL R0, R1, R0      ; R0 = n × fact(n − 1)\nfact_ret:\n';
const WITH_BASE = spec.starterSource.replace(TODO, BASE + 'fact_ret:\n');
const SOLVED = spec.starterSource.replace(TODO, BASE + REC);
const BASE_LINE = lineOf(SOLVED, '基例');

function demo(): TimedAction<RiscAction>[] {
  return [
    { action: { type: 'edit', source: spec.starterSource }, delayMs: 300, caption: '起始代码：main 压入 n、CALL fact；fact 搭好栈帧后只会返回 1。' },
    { action: { type: 'selectInputs', index: 0 }, delayMs: 400, caption: '算 fact(5)。' },
    { action: { type: 'edit', source: WITH_BASE }, delayMs: 1500, caption: '先写基例：n < 1 时返回 1，跳到收尾 fact_ret。' },
    { action: { type: 'edit', source: SOLVED }, delayMs: 1800, caption: '再写递归：压入 n − 1，CALL 自己；回来后从 [FP + 2] 重新取本层的 n，乘上返回值。' },
    { action: { type: 'toggleBreakpoint', line: BASE_LINE }, delayMs: 1200, caption: '在基例那一行打个断点，看递归最深时栈长什么样。' },
    ...stepScript(3, 'main：读入 5，压栈，CALL fact。栈塔长出第一层。', 1200, 800),
    ...stepScript(3, '第 1 层：PUSH FP、MOV FP, SP 搭帧，从 [FP + 2] 取到 n = 5。', 1200, 800),
    { action: { type: 'run' }, delayMs: 1400, caption: '一口气跑到断点：fact(5) → fact(4) → … → fact(0)，每层三格：参数、返回地址、旧 FP。' },
    ...stepScript(1, '最深处：6 层 fact 同时在栈上，各自记着自己的 n。基例返回 1。', 3000),
    ...stepScript(4, '拆掉最深一层：MOV SP, FP、POP FP、RET，栈塔矮了一截。', 1400, 800),
    ...stepScript(4, '回到 fact(1)：收回参数槽，重读自己的 n = 1，乘起来。', 1300, 800),
    { action: { type: 'toggleBreakpoint', line: BASE_LINE }, delayMs: 1000, caption: '取消断点。' },
    { action: { type: 'run' }, delayMs: 900, caption: '剩下的一层层回溯：1 × 2 × 3 × 4 × 5 = 120，SP 和 FP 都回到 0xDFF。' },
  ];
}

export default createRiscLevel({
  id: 'R05',
  brief: {
    goal: '用递归写出 fact(n)，让栈帧一层层压入再弹出，输出 n!。',
    steps: ['写基例：n < 1 时返回 1', '写递归：压入 n − 1、CALL fact，回来后清掉参数', '递归回来后重新从 [FP + 2] 读本层的 n，再相乘'],
    hints: [
      '每一层 fact 都有自己的栈帧，[FP + 2] 是这一层的参数 n。递归调用会把 R1、R2 改掉，但改不掉栈帧里的 n。',
      '结构是：比较 n 和 1，小于就 MOVI R0, 1 然后跳到收尾；否则 SUB R3, R1, R2 / PUSH R3 / CALL fact / 收回参数槽 / LDR R1, [FP + 2] / MUL R0, R1, R0。',
      '收尾标号 fact_ret 放在 MOV SP, FP 前面；基例用 JGE fact_rec 跳过，fact_rec 里最后一条是 MUL R0, R1, R0。',
    ],
    contrast: {
      course: '课本第 5 章讲活动记录：每次调用都要有一块地方存参数、返回地址和局部变量。',
      here: '这里能亲眼看到这些活动记录：栈塔上每种颜色的一段就是一层 fact 的栈帧，最深时有 6 层同时存在。',
    },
    takeaway: '递归能工作，是因为每一层的 n 都存在自己的栈帧里，而不是某个共享的寄存器里。',
  },
  autoSolve: demo,
  scene: { stack: 'deep' },
  camera: { position: [8.5, 7.5, 11], target: [1.6, 2.4, -1.5] },
  intro: [
    { position: [9, 3.5, 7], target: [3.6, 2.5, 1.3], durationMs: 2600, caption: '右边这座塔是栈。递归每深入一层，它就长高三格。' },
    { position: [-5.5, 4.2, 6.5], target: [-2.4, 0.5, 0], durationMs: 2200, caption: '寄存器只有 8 个，装不下 6 层的 n；每层的 n 都得存在自己的栈帧里。' },
  ],
});
