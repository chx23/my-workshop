import type { WorldMeta } from '../../platform/contracts.ts';
import { buildLessons } from '../../platform/lessonHelpers.ts';

export const CPU_WORLD: WorldMeta = {
  id: 'cpu',
  order: 3,
  title: '处理器核心',
  pitch: '钻进 CPU 内部，看指令如何被取出、译码、执行，数据如何在总线上奔跑。',
  chapterRefs: '第 2 章 数据操控',
  accentVar: '--w-cpu',
  prerequisiteWorlds: ['logic'],
};

export const CPU_LESSONS = buildLessons(
  'cpu',
  ['L11'],
  [
    ['V01', '课本机器：指令编码', '把 “LOAD R5, [6C]” 翻译成 156C', 'Ch2 p50–54'],
    ['V02', '逐拍追踪', '一步步执行十六进制程序，预测寄存器和内存', 'Ch2 p56–59', { flagship: true }],
    ['V03', '掩码与移位', 'AND / OR / XOR 掩码、循环移位', 'Ch2 p60–61'],
    ['V04', '补全程序', '填上缺失的指令，让程序算出正确答案', 'Ch1 p44，Ch2 p53, 60'],
    ['R01', '16 位机器：位运算', 'CS-RISC-16 上的掩码、算术右移与循环右移', '拓展机器，Ch2 p53, 60'],
    ['R02', '有符号比较', '用 N 和 V 判断有符号大小，找出最大值', '拓展机器，Ch1 p42–44，Ch2 p49'],
    ['R03', '数组遍历', '用基址加偏移寻址，求数组之和', '拓展机器，Ch7 p10–13，Ch2 p49'],
    ['R04', '栈与子程序', 'CALL / RET / PUSH / POP，看栈指针上下移动', '拓展机器，Ch5 p49–53，Ch7 p41–45', { flagship: true }],
    ['R05', '递归与栈帧', '用汇编写递归，看栈帧一层层压入弹出', '拓展机器，Ch4 p78–79，Ch7 p41–45'],
    ['R06', '点亮显存', '往 0xF00 起的地址写数，16×16 屏幕就亮了', 'Ch2 p65 · 内存映射 I/O'],
    ['R07', '五级流水线', '几条指令重叠执行；后一条要等前一条的结果时，就停顿或转发', '拓展 · Ch2 p49, 56', { flagship: true, extension: true }],
    ['R08', '缓存命中', '直接映射缓存：同一程序换一种访存顺序，命中率天差地别', '拓展 · Ch2 p42，Ch7 p16–20', { extension: true }],
  ],
  ['S-RISC', '汇编沙盒', '自由编写 CS-RISC-16 汇编，观察寄存器、栈和显存']
);
