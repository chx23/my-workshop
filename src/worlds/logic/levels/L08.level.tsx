import { createCircuitLevel } from './circuitModule.tsx';

export default createCircuitLevel({
  id: 'L08',
  brief: {
    goal: '把两个 4 位寄存器串起来：同一个时钟沿上，第一级抄 D，第二级抄第一级的旧值。',
    hints: [
      '两级寄存器共用 E 和 R。',
      '第一级的输出既接到 Stage1，也接到第二级的 D。',
      '打几拍看波形：Q 总比 Stage1 晚一拍，因为所有触发器都是先看旧值再一起更新。',
    ],
    contrast: {
      course: '课本讲指令流水线时只说“上一级的结果下一拍交给下一级”。',
      here: '你在波形里亲眼看到数据一拍走一格，这就是流水线的硬件基础。',
    },
    takeaway: '同一个时钟沿上，所有寄存器拿的都是沿前的旧值，数据每一拍往前走一级。',
  },
});
