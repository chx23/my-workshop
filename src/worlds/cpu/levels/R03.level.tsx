import type { TimedAction } from '../../../platform/contracts.ts';
import { getRiscLevel } from './riscLevels.ts';
import { createRiscLevel } from './riscModule.tsx';
import { arrayRoom } from './rooms.ts';
import { stepScript, type RiscAction } from './riscRuntime.ts';

const spec = getRiscLevel('R03');
const TODO = '  ; TODO: 若 R2 == 0 跳至 sum_done，否则用 LDR 读取 [R1]，累加到 R0，更新指针与计数\n  JMP sum_done\n';
const CHECK = '  MOVI R4, 0\n  CMP R2, R4\n  JZ sum_done         ; 一个都不剩就结束\n';
const WITH_CHECK = spec.starterSource.replace(TODO, CHECK + TODO);
const SOLVED = WITH_CHECK.replace(
  TODO,
  '  LDR R5, [R1 + 0]    ; 按指针 R1 读出 arr[i]\n  ADD R0, R0, R5      ; 累加\n  ADD R1, R1, R3      ; 指针往后挪一格\n  SUB R2, R2, R3      ; 剩余个数减 1\n  JMP sum_loop\n'
);

function demo(): TimedAction<RiscAction>[] {
  return [
    { action: { type: 'edit', source: spec.starterSource }, delayMs: 300, caption: '起始代码已经让 R1 指向 0x601 的第一个元素，R2 是元素个数。' },
    { action: { type: 'selectInputs', index: 0 }, delayMs: 400, caption: '用数组 10, 20, 30, 40, 50 演示。' },
    { action: { type: 'edit', source: WITH_CHECK }, delayMs: 1500, caption: '循环开头先检查：剩余个数 R2 为 0 就跳到 sum_done，空数组也不会出错。' },
    { action: { type: 'edit', source: SOLVED }, delayMs: 1700, caption: '循环体：LDR 按 R1 里的地址取数，加进 R0；指针加 1、个数减 1，跳回开头。' },
    ...stepScript(5, '准备：R1 = 0x600，读出长度 5，再把指针挪到 0x601。', 1200, 600),
    ...stepScript(4, '第一圈：LDR 从 0x601 取出 10，看铜指针停在 601 那一格，数进了 R5。', 1200, 800),
    ...stepScript(4, '加进 R0，指针变成 0x602，剩 4 个，跳回开头。', 1100, 700),
    ...stepScript(4, '第二圈：同一条 LDR，这次读的是 0x602，因为 R1 变了。', 1300, 800),
    { action: { type: 'run' }, delayMs: 1400, caption: '剩下的跑完：总和 150 写进 0x620，同时 OUT。' },
  ];
}

export default createRiscLevel({
  id: 'R03',
  brief: {
    goal: '用指针寄存器遍历 0x601 起的数组，把总和写进 0x620 并输出。',
    steps: ['先判断剩余个数是不是 0', '用 LDR R5, [R1 + 0] 按 R1 里的地址取数并累加', '指针加 1、个数减 1，跳回循环开头'],
    hints: [
      '指令里写死的地址只能访问一个格子；要走遍数组，地址必须放在寄存器里，每圈改一次。',
      'R1 是指针、R2 是剩余个数、R3 是常数 1。循环开头 CMP R2 和 0，为 0 就 JZ sum_done；循环末尾 JMP sum_loop。',
      '把 TODO 和 JMP sum_done 换成：MOVI R4, 0 / CMP R2, R4 / JZ sum_done / LDR R5, [R1 + 0] / ADD R0, R0, R5 / ADD R1, R1, R3 / SUB R2, R2, R3 / JMP sum_loop。',
    ],
    contrast: {
      course: '课本的机器只有“地址写在指令里”的 LOAD / STORE，遍历数组只能靠改写指令本身。',
      here: 'CS-RISC-16 有基址加偏移寻址：地址在寄存器里，指令不用变，同一条 LDR 每圈读不同的格子。',
    },
    takeaway: '数组和指针在硬件里就是“地址放在寄存器里，每次加一”。',
  },
  autoSolve: demo,
  room: {
    ...arrayRoom(2),
    intro: [{ position: [28, 7.4, 11], target: [28, 6, 1], durationMs: 2600, caption: '内存从 600 起放着一串数。R1 里存的是抽屉号，铜指针指着哪一格，就取哪一格。' }],
  },
});
