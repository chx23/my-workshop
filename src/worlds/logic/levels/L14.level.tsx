import { createProgramLevel } from './programModule.tsx';

export default createProgramLevel({
  goal: '为固定的 8 位参考机写一段汇编。读出 RAM[240] 里的 n，备份到 RAM[242]，然后依次输出 n, n−1, …, 0 再停机。',
  steps: [
    'LOAD 240 读出 n，STORE 242 备份',
    '准备好步长 1，进入循环：输出、判断是否为 0、减一、跳回',
    '换不同的 n 单步运行，看 A、PC 和 RAM 在门级电路里怎么变',
  ],
  hints: [
    '只有 A、B 两个寄存器。SUB 是 A ← A − B，所以先把 1 放进 B。',
    '循环的顺序很重要：先 OUT 再判断，这样 0 也会被输出。JZ 看的是 A 最近一次被写入时的结果，写 B 不影响它。',
    'LOAD 240，STORE 242，MOVI B, 1，loop: OUT，JZ done，SUB，JMP loop，done: HLT。',
  ],
  contrast: {
    course: '课本第 2 章用机器语言讲程序：每条指令就是一串二进制。',
    here: '汇编器将程序转成 16 位指令写入 ROM。固定的 8 位门级参考机逐拍执行，L13 的自建电路单独保存在上一关。',
  },
  takeaway: '本关的指令存放在 ROM 里，CPU 逐条取出执行，靠跳转形成循环。',
});
