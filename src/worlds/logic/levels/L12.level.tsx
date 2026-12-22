import { createCircuitLevel } from './circuitModule.tsx';

export default createCircuitLevel({
  id: 'L12',
  brief: {
    goal: '搭出 CPU 的指挥部：一个 0、1、2 循环的拍计数器，加一个只在第 2 拍（执行拍）对合法指令发出控制信号的控制器。',
    steps: [
      '先搭拍计数器：E=1 时每打一拍数 0、1、2，再回到 0；Stop=1 时停住',
      '认出执行拍：数到 2 时给出一个 1',
      '译码器认出是哪条指令，把它和执行拍、Valid 相与，接到每根控制线',
      '给一条 ADD（0x2000），一拍一拍地打，看执行拍哪些灯亮',
    ],
    hints: [
      '拍计数器是一个 2 位寄存器：下一拍 n0 = 非(q0 或 q1)，n1 = q0 与 非q1；E=1 且 Stop=0 时才前进。',
      '执行拍 = q1 与 非q0。译码器告诉你是哪条指令（Op0 到 Op9），以及写法合不合法（Valid）。',
      '每个控制信号 = 执行拍 与 Valid 与 对应指令；WA 是 MOVI A、ADD、SUB、LOAD 的或，Jump 是 JMP 或 (JZ 与 Z)，Invalid = 非 Valid。',
    ],
    contrast: {
      course: '课本第 2 章讲机器周期：取指、译码、执行反复循环。',
      here: '这里“机器周期”变成一个看得见的 2 位计数器，控制器就是一片与门：拍数对了、指令对了，信号才亮。',
    },
    takeaway: '控制器不会“思考”：它把指令编码和当前拍数接进一片与门，查表一样点亮控制线。',
  },
});
