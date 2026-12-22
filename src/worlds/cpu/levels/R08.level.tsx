import type { LevelModule, TimedAction } from '../../../platform/contracts.ts';
import { R08Panel } from '../ui/R08Panel.tsx';
import { createR08State, gradeR08, reduceR08, serializeR08, type R08Action, type R08State } from './r08Runtime.ts';
import { drawRoom } from './rooms.ts';

function demo(): TimedAction<R08Action>[] {
  const s: TimedAction<R08Action>[] = [];
  const add = (action: R08Action, delayMs: number, caption: string) => s.push({ action, delayMs, caption });
  const steps = (n: number, caption: string, first = 1000, gap = 420) => {
    for (let k = 0; k < n; k += 1) add({ type: 'step' }, k === 0 ? first : gap, caption);
  };
  add({ type: 'order', order: 'col' }, 300, '同一个 8×8 数组，在内存里一行接一行存放。先看按列求和：顺着数组的一列往下走，每次地址 +8。');
  add({ type: 'config', index: 0 }, 500, '缓存一共放得下 16 个字。先分成 16 个缓存行，每个只装 1 个字。');
  steps(6, '每次读的都是新地址，一个缓存行又只装 1 个字：全部未命中。', 1100, 450);
  add({ type: 'config', index: 3 }, 1500, '换成 2 个缓存行，每个装 8 个字：一次未命中，就把数组的一整行（8 个字）搬进来。');
  steps(6, '可按列走，下一次要的在数组的下一行。刚搬进来的 7 个邻居用不上，几块数据还抢这 2 个缓存行。', 1100, 450);
  add({ type: 'order', order: 'row' }, 1800, '改成按行求和：顺着数组的一行走，地址每次 +1，正好顺着内存走。');
  steps(9, '第一次未命中搬进 8 个字，后面 7 次都命中：这就是空间局部性。', 1100, 380);
  add({ type: 'cursor', n: 64 }, 1500, '64 次读：8 次未命中，命中率 87.5%。');
  add({ type: 'config', index: 2 }, 1800, '对比一下 4 个缓存行，每个 4 个字：每 4 次读未命中一次，命中率 75%。');
  add({ type: 'cursor', n: 64 }, 900, '一次搬进来的字越多，顺着内存读就越划算。');
  add({ type: 'config', index: 3 }, 1600, '选回 2 个缓存行、每个 8 个字，按行遍历，可以提交了。');
  add({ type: 'cursor', n: 64 }, 900, '命中率 87.5%，求和结果仍然是 1296。');
  return s;
}

const R08: LevelModule<R08State, R08Action> = {
  id: 'R08',
  brief: {
    goal: '给 8×8 数组求和：选好读数组的次序和缓存的分法，让命中率达到 85%。命中就是要的数已经在缓存里。',
    steps: ['先猜下一次会不会命中，再按「读一次」看', '把 64 次读完，看总的命中率', '换缓存的分法：总共 16 个字，分成几个缓存行、每个缓存行装几个字', '换读数组的次序：按行，或者按列。命中率到 85% 就可以提交'],
    hints: [
      '未命中时，缓存会把这个地址所在的一整块搬进来，放满一个缓存行。接下来用得到这一块里的其他字，搬运才划算。',
      '数组的一行接一行放在内存里：a[i][j] 的地址是 600 + 8i + j。按列走每次跳 8 个字，按行走每次只挪 1 个字。',
      '选「按行」和「2 个缓存行，每行 8 字」：每 8 次读只有第 1 次未命中，87.5%。',
    ],
    contrast: {
      course: '课件说缓存是 CPU 里的一小块高速存储，保存主存当前要用那部分的副本，没有讲数据是按块搬的。',
      here: '这里让真机程序的 64 次读内存逐次经过缓存。每块数据只能放进一个固定的缓存行，这叫直接映射：地址中间几位说是哪个缓存行，最后几位说是第几个字，前面的标记用来认是不是要的那块。',
    },
    takeaway: '缓存一次搬一整块：顺着内存地址读，能用上一起搬来的邻居；跳着读就白搬了。',
  },
  layout: 'stage',
  createInitialState: createR08State,
  reduce: reduceR08,
  grade: gradeR08,
  autoSolve: demo,
  serializeDraft: serializeR08,
  Panel: R08Panel,
  ...drawRoom(2),
  intro: [
    { position: [40.4, 7.4, 11], target: [40.4, 6.1, 1], durationMs: 2400, caption: '左边是内存里的 64 个数，一行接一行放着。' },
    { position: [47.2, 7.8, 11.5], target: [47.2, 6.4, 1], durationMs: 2400, caption: '右边是两份同样的小缓存，都只放得下 16 个字。一份按行读，一份按列读。' },
  ],
};

export default R08;
