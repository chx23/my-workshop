import type { WorldMeta } from '../../platform/contracts.ts';
import { buildLessons } from '../../platform/lessonHelpers.ts';

export const BITS_WORLD: WorldMeta = {
  id: 'bits',
  order: 1,
  title: '比特之源',
  pitch: '一切从 0 和 1 开始：看清整数、小数、文字和图像在机器里长什么样。',
  chapterRefs: '第 1 章 数据存储',
  accentVar: '--w-bits',
  prerequisiteWorlds: [],
  mapSlot: [9, 0, 3, 6],
};

export const BITS_LESSONS = buildLessons(
  'bits',
  [],
  [
    ['D01', '比特与开关', '用一排开关拼出二进制数，感受位权', 'Ch1 p5, 40', { flagship: true }],
    ['D02', '补码之环', '原码、反码、补码、移码在同一个圆环上比较，溢出就是跨过接缝', 'Ch1 p41–46，作业 1 题 2–3', { flagship: true }],
    ['D03', '浮点标尺', '8 位浮点 S1E3M4 能表示哪些数？截断误差从哪里来', 'Ch1 p47–53', { flagship: true }],
    ['D04', '文字与像素', 'ASCII、Unicode 与 RGB 像素都是比特', 'Ch1 p33–37'],
    ['D05', '哈夫曼森林', '合并频率最小的两棵树，缩短平均码长', 'Ch1 p55–58', { flagship: true }],
    ['D06', '存储层次塔', '寄存器、缓存、内存、固态盘、磁盘：越快越小越贵', 'Ch1 p26–30，Ch2 p42'],
  ],
  ['S-BITS', '编码实验台', '任意数值在各种编码之间来回转换']
);
