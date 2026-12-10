import { createCircuitLevel } from './circuitModule.tsx';

export default createCircuitLevel({
  id: 'L03',
  brief: {
    goal: '搭一个选择器：S=0 时输出 A 那一路，S=1 时输出 B 那一路，1 位和 4 位各做一个。',
    hints: [
      '选择器就是“与门当阀门，或门汇总”：哪一路的阀门打开，哪一路就能过。',
      '1 位：Y1 = (A1 与 非S) 或 (B1 与 S)。4 位可以把 S 复制成 4 位，再用 4 位宽的门。',
      '用拼位把 S 接 4 次得到 4 位的 S，再做 AND(A4, ¬S4)、AND(B4, S4)，最后 OR 起来。',
    ],
    contrast: {
      course: '课本把选择器当成一个现成的方框，画在 CPU 数据通路里。',
      here: '你在这里拆开这个方框，看到里面只是几个与门和或门。',
    },
    takeaway: '选择器用一个控制信号决定“谁说了算”，CPU 里每一处“二选一”都是它。',
  },
});
