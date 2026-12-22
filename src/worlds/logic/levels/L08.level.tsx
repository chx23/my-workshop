import { createCircuitLevel } from './circuitModule.tsx';

export default createCircuitLevel({
  id: 'L08',
  brief: {
    goal: '把两个 4 位寄存器串起来：同一个时钟沿上，第一级抄 D，第二级抄第一级的旧值。',
    steps: [
      '放两个 4 位寄存器，E 和 R 两级共用',
      '第一级抄 D，它的输出接到 Stage1，也接到第二级的 D',
      '第二级的输出接到 Q',
      '每拍换一个 D，看 Stage1 和 Q 各是几',
    ],
    hints: [
      '两级寄存器共用 E 和 R。',
      '第一级的输出既接到 Stage1，也接到第二级的 D。',
      '打几拍看波形：Q 总比 Stage1 晚一拍，因为所有触发器都是先看旧值再一起更新。',
    ],
    contrast: {
      course: '课件没有讲流水线。教材第 2.6 节说，流水线让几条指令的取指、译码、执行重叠进行。',
      here: '你在波形里亲眼看到数据一拍走一格，流水线里的各级就是这样一级交给一级。',
    },
    takeaway: '同一个时钟沿上，所有寄存器拿的都是沿前的旧值，数据每一拍往前走一级。',
  },
});
