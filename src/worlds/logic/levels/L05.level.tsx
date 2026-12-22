import { createCircuitLevel } from './circuitModule.tsx';

export default createCircuitLevel({
  id: 'L05',
  brief: {
    goal: '搭一个 4 位减法器：Diff = A − B，同时给出进位 Carry 和有符号溢出 V。',
    steps: [
      '用 4 位非门把 B 的每一位取反',
      'A 和取反的 B 送进 4 位加法器，Cin 接常量 1',
      '加法器的和接到 Diff，最高进位接到 Carry',
      '用 A、取反的 B、Diff 三个数的最高位算出 V',
      '先试 5 − 3，再找几组能让 V 亮的数',
    ],
    hints: [
      '不用专门做减法器，用加法器：A − B = A + (B 取反) + 1。',
      '4 位非门把 B 取反，“+1”从加法器的 Cin 进去。加法器的最高进位就是 Carry。',
      '溢出看符号位（第 3 位）：A3 和 ¬B3 相同、Diff3 却和 A3 不同时，V = 1。用同或、异或、与门各一个。',
    ],
    contrast: {
      course: '课本第 1 章讲补码：负数等于取反加一，加法和减法可以共用一个加法器。',
      here: '这一关把 C 和 V 分开：同一个结果，当无符号数看可能没错，当有符号数看却溢出了。算 V 的电路是拓展。',
    },
    takeaway: '减法 = 取反加一再相加；进位 C 管无符号数，溢出 V 管有符号数，两件事互不相干。',
  },
});
