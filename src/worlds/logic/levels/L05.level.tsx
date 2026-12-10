import { createCircuitLevel } from './circuitModule.tsx';

export default createCircuitLevel({
  id: 'L05',
  brief: {
    goal: '搭一个 4 位减法器：Diff = A − B，同时给出进位 Carry 和有符号溢出 V。',
    hints: [
      '不用专门做减法器，用加法器：A − B = A + (B 取反) + 1。',
      '4 位非门把 B 取反，“+1”从加法器的 Cin 进去。加法器的最高进位就是 Carry。',
      '溢出看符号位（第 3 位）：A3 和 ¬B3 相同、Diff3 却和 A3 不同时，V = 1。用同或、异或、与门各一个。',
    ],
    contrast: {
      course: '课本第 1 章讲补码：负数等于取反加一，加法和减法可以共用一个加法器。',
      here: '这一关把 C 和 V 分开：同一个结果，当无符号数看可能没错，当有符号数看却溢出了。',
    },
    takeaway: '减法 = 取反加一再相加；进位 C 管无符号数，溢出 V 管有符号数，两件事互不相干。',
  },
});
