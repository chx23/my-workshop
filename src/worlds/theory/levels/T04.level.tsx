import type { LevelModule } from '../../../platform/contracts.ts';
import { VaultScene } from '../scenes/vault/VaultScene.tsx';
import { VAULT_CAMERAS, VAULT_KEEPSAKES, VAULT_SETS } from '../scenes/vault/layout.ts';
import { T04Panel } from '../ui/T04Panel.tsx';
import { autoSolveT04, createT04State, gradeT04, reduceT04, serializeT04, type T04Action, type T04State } from './T04.runtime.ts';

const T04: LevelModule<T04State, T04Action> = {
  id: 'T04',
  layout: 'stage',
  brief: {
    goal: '在两张地图上找出最短的环游路线，再估算城市变多时穷举要检查多少条路线、花多长时间。',
    steps: ['课件的 4 座城市：把绳子从 A 拉过 B、C、D，再回到 A', '6 座城市：同样拉出最短的一圈，再让机器全量一遍', '更多的城：先猜，再把拉杆推到头，看门后面堆起多少条路线'],
    hints: [
      '4 座城市只有 3 条不同的路线，挨个量一遍就行。',
      '6 座城市有 60 条路线。先沿着外圈走，再想想中间那座城市插在哪两座之间最省路。',
      '课件地图最短是 A→B→C→D→A，长 13。15 座城市约 4.4×10^10 条路线；20 座城市约 6×10^16 条，每秒 10 亿条也要两年左右。',
    ],
    contrast: {
      course: '课件用 4 座城市的图说明路线数是 (N−1)!，69! 约 1.71×10^98，并指出“猜一条再验证”只要多项式时间，这就是 NP。',
      here: '每条路线占一只 10 厘米的盒子。你推拉杆加城市，盒子从一面墙堆成一座比珠穆朗玛峰还高的山。这里按“倒着走算同一条”计数，是 (n−1)!/2。',
    },
    takeaway: '穷举的路线数按阶乘增长，城市稍多就算不完；但验证一条给定路线够不够短很快。能否快速“找到”而不只是“验证”，就是 P 对 NP。',
  },
  createInitialState: createT04State,
  reduce: reduceT04,
  grade: gradeT04,
  autoSolve: autoSolveT04,
  serializeDraft: serializeT04,
  stageKey: 'vault',
  set: VAULT_SETS[0],
  keepsakes: VAULT_KEEPSAKES,
  Scene: VaultScene,
  Panel: T04Panel,
  camera: VAULT_CAMERAS[0],
  intro: [
    { position: [-3.4, 5.2, 9.4], target: [-3.6, 1.8, 0.6], durationMs: 2400, caption: '旅行商要从 A 出发，每座城去一次再回家，路越短越好。' },
    { position: [2.4, 4.4, 9.8], target: [2.6, 3.4, -6], durationMs: 2400, caption: '墙上每一只盒子装一条可能的路线。城市一多，这面墙就装不下了。' },
  ],
};

export default T04;
