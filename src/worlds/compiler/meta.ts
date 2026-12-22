import type { WorldMeta } from '../../platform/contracts.ts';
import { buildLessons } from '../../platform/lessonHelpers.ts';

export const COMPILER_WORLD: WorldMeta = {
  id: 'compiler',
  order: 4,
  title: '编译器',
  pitch: '看一行 C 代码如何被切成单词、长成语法树，再变成 CPU 能执行的指令。',
  chapterRefs: '第 5 章 程序设计语言',
  accentVar: '--w-compiler',
  prerequisiteWorlds: ['cpu'],
};

export const COMPILER_LESSONS = buildLessons(
  'compiler',
  ['R04'],
  [
    ['C01', '表达式与语法树', '括号和优先级如何决定树的形状', 'Ch5 p62, 65–72', { flagship: true }],
    ['C02', '分支与循环', '用 if 和 while 写最大公约数，对照生成的跳转', 'Ch5 p36–40，作业 5 题 3'],
    ['C03', '数组与插入排序', '编译课件里的插入排序，看间接访存', 'Ch4 p68–72，Ch7 p10–13'],
    ['C04', '传值与传引用', '修好一个交换失败的函数', 'Ch5 p51–60'],
    ['C05', '递归与调用栈', '递归函数每调用一次，栈上就多一个帧', 'Ch4 p76–79，Ch5 p49–52'],
    ['C06', '像素画', '从 C 代码一路编译到屏幕上的图案', 'Ch5 p62，Ch2 p65'],
    ['C07', '文法与语法图', '用 BNF 规则推导出一棵语法树', 'Ch5 p66–72, 75', { after: ['C01'] }],
  ],
  ['S-COMPILER', '编译沙盒', '写任意 Mini-C 程序，观察每个编译阶段']
);
