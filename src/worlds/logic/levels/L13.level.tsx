import { createCircuitLevel } from './circuitModule.tsx';

export default createCircuitLevel({
  id: 'L13',
  brief: {
    goal: '把指令寄存器、拍计数器、控制器、数据通路、PC、ROM 和 RAM 接成一台能跑程序的 8 位计算机。',
    steps: [
      '摆好 IR、三拍时序和数据通路，数据通路只在执行拍工作',
      '接上控制器和停机逻辑，让 HLT 能让时序停下',
      'PC 在执行拍末尾前进或跳转，取指拍把 ROM 的指令抄进 IR',
      '接上 RAM，通电复位，一拍一拍看 ROM 里的程序跑起来',
    ],
    hints: [
      '先想清楚每一拍谁在动：第 0 拍 IR 抄指令，第 2 拍数据通路执行，PC 前进。',
      'IR 的使能 = E 与 (拍数为 0) 与 非Halt；数据通路的 Exec = E 与 Execute；PC 的使能 = Exec 与 非Stop。',
      'RAM 的 addr、d、we 接数据通路的 Addr、Store、MemWrite，rst 接 R；RAM.q 接回数据通路的 Data 和输出 Memory。',
    ],
    contrast: {
      course: '课本第 2 章用一台假想机器讲“存储程序”：程序和数据都放在存储器里，CPU 一条条取来执行。',
      here: '控制器和取指是你前面搭过的样子，数据通路是发给你的。判题时每一拍都在真实的门级电路上跑。',
    },
    takeaway: 'CPU 就是“取指、译码、执行”三拍不停地转：PC 指路，控制器发令，数据通路干活。',
  },
});
