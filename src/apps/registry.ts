import type { AppEntry } from '../platform/apps.ts';

/**
 * The applications (应用), in journey order. This file is the only door between the platform and
 * `src/apps/<id>/`. An entry without `load` is announced on the journey map but cannot be opened.
 */
export const APPS: readonly AppEntry[] = [
  {
    id: 'sound',
    order: 1,
    title: '声音变成数字',
    pitch: '把一段声音量成一串数，再把数变回声音。',
    courseRef: 'Ch1 p38–46',
    acts: ['play', 'inspect', 'build'],
    load: () => import('./sound/index.tsx').then((m) => m.default),
  },
  {
    id: 'video',
    order: 2,
    title: '视频只存变化',
    pitch: '一秒几十张画面，只记下变了的地方。',
    courseRef: 'Ch1 p34–37, 55–60',
    acts: ['play', 'inspect', 'build'],
    load: () => import('./video/index.tsx').then((m) => m.default),
  },
  {
    id: 'boot',
    order: 3,
    title: '按下电源之后',
    pitch: '空空的内存怎样被填满，两个程序怎样轮流用一颗 CPU。',
    courseRef: 'Ch2 p28–43, 56–66；Ch3 p36–51',
    acts: ['play', 'inspect', 'build'],
    load: () => import('./boot/index.tsx').then((m) => m.default),
  },
  {
    id: 'disk',
    order: 4,
    title: '在磁盘上找一个人',
    pitch: '拨动磁头，等盘片转过来，看找一条记录要花多久。',
    courseRef: 'Ch1 p26–28；Ch8 p26–50',
    acts: ['play', 'inspect', 'build'],
    load: () => import('./disk/index.tsx').then((m) => m.default),
  },
  {
    id: 'arm',
    order: 5,
    title: '会看会想的机械臂',
    pitch: '你在棋块上写数字，它看清楚、想明白，再动手拼好。',
    courseRef: 'Ch10 p55–57, 61–87, 104–108',
    acts: ['play', 'inspect', 'build'],
    load: () => import('./arm/index.tsx').then((m) => m.default),
  },
  {
    id: 'tree',
    order: 6,
    title: '剪掉棋树',
    pitch: '和它下一盘立体四子棋，看它怎样少看几种走法，还能想得更远。',
    courseRef: 'Ch10 p88–98, 109–115',
    acts: ['play', 'inspect', 'build'],
    load: () => import('./tree/index.tsx').then((m) => m.default),
  },
  {
    id: 'lock',
    order: 7,
    title: '公开的锁',
    pitch: '钥匙挂在门外，任何人都能锁上，只有你能打开。',
    courseRef: 'Ch11 p44–46, 53–55',
    acts: ['play', 'inspect', 'build'],
    load: () => import('./lock/index.tsx').then((m) => m.default),
  },
];
