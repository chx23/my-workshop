import type { LevelModule } from '../../../platform/contracts.ts';
import { TerrainScene } from '../scenes/TerrainScene.tsx';
import { GrowthPanel } from '../ui/GrowthPanel.tsx';
import { createGrowthState, gradeGrowth, growthDemo, reduceGrowth, serializeGrowthDraft, type GrowthAction, type GrowthState } from './growthRuntime.ts';

const module: LevelModule<GrowthState, GrowthAction> = {
  id: 'A05',
  brief: {
    goal: '拖动 n 横扫复杂度地形，算出 n log n、n²、2ⁿ 的增长，以及 1 秒内 n² 算法能处理的最大数据量。',
    steps: ['拖滑块，看五条山脊怎样随 n 升高', '在右边算出 n = 16 时的两个步数', '再算 2ⁿ 从 16 到 32 涨了多少倍，以及 n² 算法 1 秒的极限'],
    hints: [
      'log 都以 2 为底：log₂16 = 4，log₂32 = 5。',
      'n log₂n = n × log₂n；2ⁿ 每多 1 个数据就翻一倍，多 16 个就是乘 2¹⁶。',
      '64、256、65536、1000。',
    ],
    contrast: {
      course: '课件第 4 章：插入排序 O(n²)、顺序查找 O(n)、折半查找 O(lg n)，3 万条记录时差距就是几分钟和零点几秒。',
      here: '地形高度是真实步数而不是对数刻度：平原、缓坡、陡坡和直冲天花板的墙，n 一变大差距一目了然。',
    },
    takeaway: '数据量变大时，增长阶决定一切：n² 还能等，2ⁿ 只要几十个数据就永远算不完。',
  },
  layout: 'stage',
  createInitialState: createGrowthState,
  reduce: reduceGrowth,
  grade: gradeGrowth,
  autoSolve: growthDemo,
  serializeDraft: serializeGrowthDraft,
  Scene: TerrainScene,
  Panel: GrowthPanel,
  camera: { position: [-1.5, 7.2, 13.5], target: [1.4, 2.0, 0] },
};

export default module;
