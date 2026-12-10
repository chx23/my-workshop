import type { LevelModule, TimedAction } from '../../../platform/contracts.ts';
import { CacheScene } from '../scenes/CacheScene.tsx';
import { R08Panel } from '../ui/R08Panel.tsx';
import { createR08State, gradeR08, reduceR08, serializeR08, type R08Action, type R08State } from './r08Runtime.ts';

function demo(): TimedAction<R08Action>[] {
  const s: TimedAction<R08Action>[] = [];
  const add = (action: R08Action, delayMs: number, caption: string) => s.push({ action, delayMs, caption });
  const steps = (n: number, caption: string, first = 1000, gap = 420) => {
    for (let k = 0; k < n; k += 1) add({ type: 'step' }, k === 0 ? first : gap, caption);
  };
  add({ type: 'order', order: 'col' }, 300, '同一个 8×8 数组，在内存里一行接一行存放。先看按列求和：每次地址 +8。');
  add({ type: 'config', index: 0 }, 500, 'Cache 一共 16 个字。先排成 16 行、每行 1 个字。');
  steps(6, '每次读的都是新地址，一行只装 1 个字：全部未命中。', 1100, 450);
  add({ type: 'config', index: 3 }, 1500, '换成 2 行 × 每行 8 字：一次未命中就把一整行数组（8 个字）搬进来。');
  steps(6, '可按列走，下一次要的是下一行的数，刚搬进来的 7 个邻居用不上，还互相挤占这 2 行。', 1100, 450);
  add({ type: 'order', order: 'row' }, 1800, '改成按行求和：地址每次 +1，正好顺着内存走。');
  steps(9, '第一次未命中搬进 8 个字，后面 7 次都命中：这就是空间局部性。', 1100, 380);
  add({ type: 'cursor', n: 64 }, 1500, '64 次读：8 次未命中，命中率 87.5%。');
  add({ type: 'config', index: 2 }, 1800, '对比一下 4 行 × 4 字：每 4 个才未命中一次，75%。');
  add({ type: 'cursor', n: 64 }, 900, '块越大，顺序访问越占便宜。');
  add({ type: 'config', index: 3 }, 1600, '选回 2 行 × 8 字，按行遍历，可以提交了。');
  add({ type: 'cursor', n: 64 }, 900, '命中率 87.5%，求和结果仍然是 1296。');
  return s;
}

const R08: LevelModule<R08State, R08Action> = {
  id: 'R08',
  brief: {
    goal: '为 8×8 数组求和选择遍历顺序和 Cache 形状，让数据 Cache 命中率达到 85%。',
    steps: ['先回放几次读内存，看每次是命中还是未命中', '换 Cache 形状（总容量都是 16 字），看命中率怎么变', '换遍历顺序，想想数组在内存里是怎么排的', '命中率 ≥ 85% 且求和结果正确就可以提交'],
    hints: [
      '未命中时，Cache 会把地址所在的一整块搬进来。只有接下来用到这一块里的其他字，搬运才划算。',
      '数组按行存放：a[i][j] 的地址是 600 + 8i + j。按列走每次跳 8 个字，按行走每次只挪 1 个字。',
      '选“按行求和”和“2 行 × 8 字”：每 8 次读只有第 1 次未命中，87.5%。',
    ],
    contrast: {
      course: '课本只说 Cache 是 CPU 旁边一小块高速存储，存放最近用过的数据，没有讲数据是按块搬进来的。',
      here: '这里用直接映射 Cache 回放真机程序的 64 次读内存：地址拆成标记、行号、块内偏移，命中率是逐次模拟出来的。',
    },
    takeaway: 'Cache 以块为单位搬数据：顺着内存地址访问能用上搬进来的邻居，跳着访问就白搬了。',
  },
  layout: 'workspace',
  createInitialState: createR08State,
  reduce: reduceR08,
  grade: gradeR08,
  autoSolve: demo,
  serializeDraft: serializeR08,
  Scene: CacheScene,
  Panel: R08Panel,
  camera: { position: [0, 12.5, 10.5], target: [0, 0, -2.6] },
  intro: [
    { position: [0, 6.5, -1.5], target: [0, 0, -6.6], durationMs: 2400, caption: '后面是内存里的数组：8 行，每行 8 个字，一行接一行存放。' },
    { position: [0, 12.5, 10.5], target: [0, 0, -2.6], durationMs: 2000, caption: '前面是 16 个字的 Cache。每读一次内存，看它命中（绿）还是未命中（红）。' },
  ],
};

export default R08;
