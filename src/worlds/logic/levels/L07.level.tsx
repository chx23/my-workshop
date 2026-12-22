import { createCircuitLevel } from './circuitModule.tsx';

export default createCircuitLevel({
  id: 'L07',
  brief: {
    goal: '同时做一个 8 位寄存器（RegQ）和一个能加能减的 4 位计数器（CntQ），R 让两者一起清零。',
    steps: [
      '8 位寄存器：照上一关的办法做，位宽换成 8',
      '4 位计数器：让寄存器的输出加上步长，再接回寄存器',
      '步长由 Down 挑：是 0 取 1，是 1 取 15',
      '打开 CntE 打几拍，看它往上数、往下数',
    ],
    hints: [
      '8 位寄存器和上一关一样，只是位宽变成 8。',
      '计数器：状态放在 4 位 DFF 里，每拍写回“自己 + 步长”。模 16 下减 1 等于加 15。',
      'Down 选步长（常量 1 或常量 15），加法器算 CntQ + 步长，CntE 决定写回新值还是保持。',
    ],
    contrast: {
      course: '课件第 2 章第 42 页说寄存器用来暂放 CPU 正在用的数，没有讲里面怎么搭。',
      here: '这里你看到计数器就是“寄存器 + 加法器”接成一个圈，时钟每打一拍，圈就转一格。',
    },
    takeaway: '寄存器和加法器接成环就是计数器，CPU 的程序计数器就是这么来的。',
  },
});
