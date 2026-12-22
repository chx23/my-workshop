import { createRiscLevel } from './riscModule.tsx';

/** Free CS-RISC-16 sandbox: the full datapath, no goal and no demo. */
export default createRiscLevel({
  id: 'S-RISC',
  brief: {
    goal: '随便写一段 CS-RISC-16 汇编，单步看数据在处理器里怎么走。',
    steps: ['示例程序会打印字符、输出斐波那契数并在屏幕上画一圈彩框', '改改颜色和循环，或者从头写自己的程序', '用断点和「走一拍」观察取指、译码、执行'],
    hints: [
      '内存分区：代码 0x000–0x5FF，数据 0x600–0x9FF，栈 0xA00–0xDFF，I/O 从 0xE00 开始。',
      'OUT Rs 输出数字，ST Rs, [0xE01] 输出一个字符，LD Rd, [0xE02] 读一个输入（这里只有一个 8，再读就是 0），0xF00 起是 16×16 显存。',
      '想画点：STR 颜色寄存器, [地址寄存器 + 0]，地址 = 0xF00 + y × 16 + x，颜色 0–15。',
    ],
    contrast: {
      course: '课本附录 C 的机器：8 位数据、256 字节内存、12 条指令，没有栈、标志位和显存。',
      here: 'CS-RISC-16：16 位数据、4096 字内存，每条指令 32 位、占一个地址，还有硬件栈、四个标志位和内存映射的屏幕，足够跑编译器生成的代码。',
    },
    takeaway: '再复杂的程序，在 CPU 里也只是一条条取指、译码、执行。',
  },
  autoSolve: () => [],
  scene: { follow: true },
});
