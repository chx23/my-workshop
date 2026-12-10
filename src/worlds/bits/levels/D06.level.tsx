import type { LevelModule } from '../../../platform/contracts.ts';
import { StorageTowerScene } from '../scenes/StorageTowerScene.tsx';
import { D06Panel } from '../ui/D06Panel.tsx';
import { autoSolveD06, createD06State, gradeD06, reduceD06, serializeD06, type D06Action, type D06State } from './D06.runtime.ts';

const D06: LevelModule<D06State, D06Action> = {
  id: 'D06',
  layout: 'stage',
  brief: {
    goal: '把寄存器、缓存、内存、固态盘、机械硬盘排成存储层次塔，再算出缓存至少要多高的命中率才够快。',
    steps: ['交换相邻两层，把最快的放到最上面', '拖动命中率，找到平均访问时间不超过 8 ns 的最低值'],
    hints: [
      '越靠近 CPU 越快、越小、越贵。看延迟一列：从上到下应该一直变大。',
      '平均时间 = h × 4 + (1 − h) × 80。让它 ≤ 8，解出 h 的下限，再取整到百分数。',
      '塔从上到下：寄存器、高速缓存、主存、固态盘、机械硬盘。80 − 76h ≤ 8，h ≥ 72 / 76 ≈ 94.7%，所以是 95%。',
    ],
    contrast: {
      course: '课本用金字塔图说明存储层次，并介绍缓存利用局部性把常用数据放在更快的存储里。',
      here: '这一关把塔立起来：宽度表示容量、横条表示延迟（都用对数刻度），右边 100 次访问按命中和没命中分到两层。',
    },
    takeaway: '没有一种存储又快又大又便宜，所以计算机分层存储；缓存只有命中率很高时，才能让整体接近缓存的速度。',
  },
  createInitialState: createD06State,
  reduce: reduceD06,
  grade: gradeD06,
  autoSolve: autoSolveD06,
  serializeDraft: serializeD06,
  Scene: StorageTowerScene,
  Panel: D06Panel,
  camera: { position: [3.2, 7, 17.5], target: [3.2, 1.1, -0.4] },
  intro: [
    { position: [-6, 4, 6], target: [-4.2, 2.6, 0], durationMs: 2400, caption: '左边是存储塔：越宽表示越大，旁边的横条越长表示越慢。' },
    { position: [5, 5, 6], target: [3.4, 2, -0.6], durationMs: 2400, caption: '右边是 100 次访问：命中的停在缓存层，没命中的掉到内存层。' },
  ],
};

export default D06;
