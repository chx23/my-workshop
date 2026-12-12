import type { WorldMeta } from '../../platform/contracts.ts';
import { buildLessons } from '../../platform/lessonHelpers.ts';

export const THEORY_WORLD: WorldMeta = {
  id: 'theory',
  order: 8,
  title: '计算理论',
  pitch: '什么能算、什么不能算、什么算得太慢：图灵机、停机问题与 P 对 NP。',
  chapterRefs: '第 11 章 计算理论',
  accentVar: '--w-theory',
  prerequisiteWorlds: ['algo'],
  mapSlot: [5, 6, 2, 3],
};

export const THEORY_LESSONS = buildLessons(
  'theory',
  ['A04'],
  [
    ['T01', '图灵机', '运行课本里的加一机，再自己设计状态表', 'Ch11 p15–19，作业 9', { flagship: true }],
    ['T02', 'Bare Bones 语言', '用 clear、incr、decr 和 while 写乘法', 'Ch11 p20, 26–29'],
    ['T03', '停机问题', '把程序喂给它自己，矛盾就出现了', 'Ch11 p21–24, 30–43'],
    ['T04', '旅行商与 P 对 NP', '城市每多一个，路线数就爆炸一次', 'Ch11 p44–47'],
    ['T05', 'RSA 公钥加密', '用小素数演示 RSA 加密与解密', '拓展 · Ch11 p53–55', { extension: true }],
  ],
  ['S-THEORY', '图灵机沙盒', '自由设计状态表和纸带']
);
