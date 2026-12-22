import type { WorldMeta } from '../../platform/contracts.ts';
import { buildLessons } from '../../platform/lessonHelpers.ts';

export const LOGIC_WORLD: WorldMeta = {
  id: 'logic',
  order: 2,
  title: '门电路工坊',
  pitch: '只用与非门，一路搭出加法器、存储器，直到一台能跑程序的 8 位计算机。',
  chapterRefs: '第 1–2 章 门电路与触发器',
  accentVar: '--w-logic',
  prerequisiteWorlds: ['bits'],
};

export const LOGIC_LESSONS = buildLessons(
  'logic',
  ['D01'],
  [
    ['L01', '万能的与非门', '只用 NAND 搭出 NOT，第一次封装自己的元件', 'Ch1 p13–15'],
    ['L02', '布尔完备', '用 NAND 和 NOT 拼出 AND、OR、XOR', 'Ch1 p10–15'],
    ['L03', '多路选择器', '一个选择信号决定哪路数据通过，1 位到 4 位', '拓展 · Ch1 p13–15', { extension: true }],
    ['L04', '全加器', '半加器 → 全加器 → 4 位加法器', 'Ch1 p14, 40', { flagship: true }],
    ['L05', '补码减法与溢出', 'A + ¬B + 1，分清进位 C 和溢出 V', 'Ch1 p42–44，溢出见教材 1.6 节'],
    ['L06', '触发器', '让电路记住一位：上升沿采样、复位与使能', 'Ch1 p16–21，作业 1 题 1'],
    ['L07', '寄存器与计数器', '8 位寄存器和 4 位可逆计数器', 'Ch1 p16–17，Ch2 p42'],
    ['L08', '两级流水', '同一个时钟沿，先读旧值再一起更新', '拓展 · Ch1 p16–17', { extension: true }],
    ['L09', '4 格存储器', '地址译码、写使能，搭一个最小的 RAM', 'Ch1 p23–25'],
    ['L10', '8 位 ALU', 'ADD / SUB / AND / XOR 与 Z C N V 四个标志', 'Ch2 p34, 41–42，四个标志为拓展', { flagship: true }],
    ['L11', '取指电路', '程序计数器 + ROM + 指令寄存器', 'Ch2 p50, 56'],
    ['L12', '控制器', '取指 → 译码 → 执行 三拍状态机', 'Ch2 p56–59'],
    ['L13', '你的 8 位 CPU', '把所有部件装成一台能运行的计算机', 'Ch2 p32–35, 48, 56', { flagship: true }],
    ['L14', '给 CPU 写程序', '写一个倒数的汇编循环，在门级电路上一拍一拍地跑', 'Ch2 p49, 56，Ch5 p16–18'],
  ],
  ['S-LOGIC', '电路沙盒', '自由摆放门、触发器、存储器和各关的芯片']
);
