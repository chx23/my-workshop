import { createCircuitLevel } from './circuitModule.tsx';

export default createCircuitLevel({
  id: 'L02',
  brief: {
    goal: '只用与非门和非门，同时搭出 AND、OR、XOR 三个输出。',
    steps: [
      '先搭 AND：与非门的结果再反一次',
      '再搭 OR：想想先把 A、B 各自取反会怎样',
      '最后搭 XOR：第一步那个与非门还能接着用',
      '把 A、B 的四种组合都拨一遍，看三盏灯',
    ],
    hints: [
      'AND 和 NAND 正好相反。',
      'OR 用德摩根律：A 或 B = 非(非A 与 非B)，也就是 NAND(¬A, ¬B)。',
      'XOR：先算 t = NAND(A, B)，再算 NAND(NAND(A, t), NAND(B, t))。',
    ],
    contrast: {
      course: '课本给出 AND、OR、XOR 的真值表和符号。',
      here: '这一关让你亲手证明：有了 NAND，这些门都不必单独存在。',
    },
    takeaway: '任何布尔函数都能只用与非门搭出来，这叫“功能完备”。',
  },
});
