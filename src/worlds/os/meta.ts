import type { WorldMeta } from '../../platform/contracts.ts';
import { buildLessons } from '../../platform/lessonHelpers.ts';

export const OS_WORLD: WorldMeta = {
  id: 'os',
  order: 5,
  title: '操作系统',
  pitch: '当好调度员：让多个进程分享一颗 CPU，避开竞争和死锁。',
  chapterRefs: '第 3 章 操作系统',
  accentVar: '--w-os',
  prerequisiteWorlds: ['cpu'],
  mapSlot: [5, 3, 4, 3],
};

export const OS_LESSONS = buildLessons(
  'os',
  ['V02'],
  [
    ['O01', '开机引导', 'ROM 里的引导程序如何把操作系统搬进内存', 'Ch3 p39–42'],
    ['O02', '进程的一生', '就绪、运行、等待：你来当调度器', 'Ch3 p45–55'],
    ['O03', '时间片与利用率', '时间片、上下文切换和 I/O 如何决定 CPU 利用率', 'Ch3 p50, 59', { flagship: true }],
    ['O04', '调度算法', '先来先服务、轮转、短作业优先，谁的等待最短', 'Ch3 p50'],
    ['O05', '买面包问题', '两个进程交错执行，什么时候会多买一份面包', 'Ch3 p66–71'],
    ['O06', '信号量', '生产者与消费者共用一个有限缓冲区', 'Ch3 p72–76'],
    ['O07', '哲学家就餐', '找出循环等待，打破死锁', 'Ch3 p61–62', { flagship: true }],
  ],
  ['S-OS', '调度沙盒', '自定义进程与调度策略，观察甘特图']
);
