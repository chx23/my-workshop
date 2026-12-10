import { createCircuitLevel } from './circuitModule.tsx';

export default createCircuitLevel({
  id: 'L06',
  brief: {
    goal: '用触发器（DFF）做一个能记住 1 位的寄存器：时钟沿上 R=1 清零，否则 E=1 写入 D，E=0 保持不变。',
    hints: [
      '触发器只在“打一拍”那一瞬间把 d 抄到 q，其余时间 q 都不动。',
      '要做到 E=0 时保持，就让 d 在“自己的旧值 q”和“新的 D”之间二选一。',
      '放一个 1 位 DFF，rst 接 R；放一个 1 位选择器：A 接 DFF.q，B 接 D，S 接 E，输出接回 DFF.d；q 接 Q。',
    ],
    contrast: {
      course: '课本第 1 章用交叉反馈的门（锁存器）讲“电路怎样记住一位”。',
      here: '这里用统一时钟的边沿触发器：所有记忆单元在同一瞬间更新，后面的计数器、存储器和 CPU 都靠这一点才不会乱。',
    },
    takeaway: '记忆 = 把输出接回输入，再用时钟沿决定什么时候“抄一次”。',
  },
});
