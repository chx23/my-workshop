import { createCircuitLevel } from './circuitModule.tsx';

export default createCircuitLevel({
  id: 'L11',
  brief: {
    goal: '搭出取指电路：每打一拍，IR 从 ROM 抄来一条指令，同时 PC 加一（Jump=1 时改成 Target）。',
    steps: [
      '用一个 8 位寄存器当 PC，输出接到 ROM 的地址口',
      '用 +1 器和选择器算出下一个地址：平时加一，Jump=1 时换成 Target',
      '用一个 16 位寄存器当 IR，E=1 时抄下 ROM 送出的指令',
      '打几拍，对照 PC 和 IR',
    ],
    hints: [
      'PC 是一个 8 位寄存器，它的输出接到 ROM 的地址口。',
      '下一条地址：平时 PC + 1，Jump=1 时换成 Target，用 +1 器和选择器来做。',
      'IR 是 16 位寄存器，数据来自 ROM.q，使能接 E。PC 在同一个沿上才变，所以 IR 抄到的正好是旧 PC 那一条。',
    ],
    contrast: {
      course: '教材附录的机器按字节编址，一条指令占 2 个字节，所以取完一条 PC 加 2。',
      here: '我们的 ROM 每格放一整条 16 位指令，所以 PC 每次加 1。道理一样：PC 每次前进“一条指令的长度”。',
    },
    takeaway: '取指就是“按 PC 读 ROM，抄进 IR，PC 往前走”，三件事在同一个时钟沿上完成。',
  },
});
