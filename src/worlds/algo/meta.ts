import type { WorldMeta } from '../../platform/contracts.ts';
import { buildLessons } from '../../platform/lessonHelpers.ts';

export const ALGO_WORLD: WorldMeta = {
  id: 'algo',
  order: 6,
  title: '算法与数据结构',
  pitch: '查找、排序、递归、链表、树和哈希：让每一步都看得见、数得清。',
  chapterRefs: '第 4、7、8 章 算法、数据结构和文件结构',
  accentVar: '--w-algo',
  prerequisiteWorlds: ['bits'],
};

export const ALGO_LESSONS = buildLessons(
  'algo',
  ['D01'],
  [
    ['A01', '伪代码与流程图', 'while 和 repeat 的区别，画出来就明白', 'Ch4 p44–53, 63–64'],
    ['A02', '顺序查找与二分查找', '每次比较 10 毫秒，查 3 万条有序记录要多久？', 'Ch4 p65–67, 84–90, 94–97', { flagship: true }],
    ['A03', '插入排序', '一张张抽牌插回去', 'Ch4 p68–72, 96–97'],
    ['A04', '递归调用栈', '先打印还是先递归？Test1 与 Test2 的输出为何相反', 'Ch4 p75–83', { flagship: true }],
    ['A05', '复杂度地形', 'n、n log n、n²、2ⁿ 在数据量变大时的差距', 'Ch4 p94–97，Ch11 p44–46', { after: ['A03'] }],
    ['DS01', '二维数组的排布', '行优先与列优先，地址公式怎么来的', 'Ch7 p16–20'],
    ['DS02', '链表与指针', '散落在内存里的节点，用地址串成一条链', 'Ch7 p23, 29–36'],
    ['DS03', '栈与循环队列', '后进先出与先进先出，环形缓冲区的头尾指针', 'Ch7 p39–45, 47–52', { after: ['A04'] }],
    ['DS04', '二叉树', '用数组下标 2i 和 2i+1 存一棵树，再遍历它', 'Ch7 p54–61', { after: ['DS02'] }],
    ['FS01', '顺序文件合并', '两个有序文件，一趟合并成一个', 'Ch8 p26–30'],
    ['FS02', '哈希与冲突', '除余法分桶，冲突的概率比想象中大', 'Ch8 p37–50'],
  ],
  ['S-ALGO', '算法沙盒', '自选数据与算法，逐步回放']
);
