import type { LevelModule } from '../../../platform/contracts.ts';
import { T04Scene } from '../scenes/T04Scene.tsx';
import { T04Panel } from '../ui/T04Panel.tsx';
import { autoSolveT04, createT04State, gradeT04, reduceT04, serializeT04, type T04Action, type T04State } from './T04.runtime.ts';

const T04: LevelModule<T04State, T04Action> = {
  id: 'T04',
  layout: 'stage',
  brief: {
    goal: '在两张地图上找出最短的环游路线，再估算城市变多时穷举要检查多少条路线、花多长时间。',
    steps: ['课件的 4 座城市：从 A 出发走遍 B、C、D 再回到 A', '6 座城市：同样找最短路线', '路线爆炸：拖动城市数，看对数塔怎样长高，回答两道估算题'],
    hints: [
      '4 座城市只有 3 条不同的路线，挨个量一遍就行。',
      '6 座城市有 60 条路线。先沿着外圈走，再想想中间那座城市插在哪两座之间最省路。',
      '课件地图最短是 A→B→C→D→A，长 13。15 座城市约 4.4×10^10 条路线；20 座城市约 6×10^16 条，每秒 10 亿条也要两年左右。',
    ],
    contrast: {
      course: '课件用 4 座城市的图说明路线数是 (N−1)!，69! 约 1.71×10^98，并指出“猜一条再验证”只要多项式时间，这就是 NP。',
      here: '你先亲手比较几条路线，再看对数塔：每多一座城市，塔就要再长一截。这里按“倒着走算同一条”计数，是 (n−1)!/2。',
    },
    takeaway: '穷举的路线数按阶乘增长，城市稍多就算不完；但验证一条给定路线够不够短很快。能否快速“找到”而不只是“验证”，就是 P 对 NP。',
  },
  createInitialState: createT04State,
  reduce: reduceT04,
  grade: gradeT04,
  autoSolve: autoSolveT04,
  serializeDraft: serializeT04,
  Scene: T04Scene,
  Panel: T04Panel,
  camera: { position: [2.2, 7.8, 11.5], target: [2.2, -0.6, -0.8] },
  intro: [
    { position: [-3, 5, 6], target: [-2.6, 0, 0], durationMs: 2400, caption: '旅行商要从 A 出发，走遍每座城市一次再回家，路越短越好。' },
    { position: [3, 4.5, 3], target: [0.4, 2.5, -4.6], durationMs: 2400, caption: '后面这排塔，每一层表示路线数再乘 10。' },
  ],
};

export default T04;
