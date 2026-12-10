import { createCircuitLevel } from './circuitModule.tsx';

export default createCircuitLevel({
  id: 'L09',
  brief: {
    goal: '不用现成的 RAM，用 4 个 4 位寄存器搭一个 4 格存储器：W=1 时只写选中的那格，换地址立刻读出那格的内容。',
    hints: [
      '先做地址译码：2 位地址变成 4 根选通线，同一时刻只有一根是 1。',
      '第 i 格的写使能 = W 与 第 i 根选通线；4 格共用数据线 D 和清零线 R。',
      '读出用两层 4 位选择器：先用地址低位在 0/1 格、2/3 格里各挑一个，再用高位挑出最终的 Q。',
    ],
    contrast: {
      course: '课本第 1 章讲主存：每个单元有一个地址，按地址读写。',
      here: '你在这里看到“地址”在硬件里就是一个译码器，它决定哪一格的写使能被点亮。',
    },
    takeaway: '存储器 = 一排寄存器 + 地址译码（写时选一格）+ 选择器（读时挑一格）。',
  },
});
