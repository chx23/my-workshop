import type { LevelModule } from '../../../platform/contracts.ts';
import { HallScene } from '../scenes/hall/HallScene.tsx';
import { HALL_CAMERAS, HALL_CLOSING, HALL_KEEPSAKES, HALL_SETS } from '../scenes/hall/layout.ts';
import { GrowthPanel } from '../ui/GrowthPanel.tsx';
import { countsRelic } from './relics.ts';
import { humanTime, steps } from '../engine/growth.ts';
import { STEPS_PER_SECOND, createGrowthState, gradeGrowth, growthDemo, reduceGrowth, serializeGrowthDraft, type GrowthAction, type GrowthState } from './growthRuntime.ts';

const module: LevelModule<GrowthState, GrowthAction> = {
  id: 'A05',
  brief: {
    goal: '前三处的比较次数已经钉在地形上。把数据量推到 40，看几条山脊怎样拉开，再算出四个数。',
    steps: ['拖红球把 n 往右推：先看 2ⁿ 在 n 是几的时候顶到头', '停在 n = 16，把标杆上的旗子拖到该有的高度，盖章', '再拨数字轮：2ⁿ 从 16 到 32 涨几倍，n² 的算法 1 秒最多处理几个数据'],
    hints: [
      'log 都以 2 为底：log₂16 = 4，log₂32 = 5。',
      'n log₂n = n × log₂n；2ⁿ 每多 1 个数据就翻一倍，多 16 个就是乘 2¹⁶。',
      '64、256、65536、1000。',
    ],
    contrast: {
      course: '课件第 4 章：插入排序 O(n²)、顺序查找 O(n)、折半查找 O(lg n)，3 万条记录时差距就是几分钟和零点几秒。第 11 章再画出 n lg n 和 2ⁿ 的曲线（第 44 到 46 页）。第 4 章第 97 页有两处要留意：「15 000 records」是平均比较次数，记录一共 3 万条；O 读作 big-O，big-theta 是另一个记号 Θ。',
      here: '山脊的高度是函数值，按同一把尺子画，没有压缩。比较次数钉在旁边，不会正好等于函数值：大 O 只说数据变多时涨得多快。n 是 8 时五条线挤在一起，n 是 40 时 2ⁿ 早已顶到头，n log₂n 还贴着地面。',
    },
    takeaway: `数据量变大时，增长阶决定一切：每秒 100 万步，n = 50 时 n² 只要 ${humanTime(steps('n2', 50), STEPS_PER_SECOND)}，2ⁿ 要 ${humanTime(steps('exp', 50), STEPS_PER_SECOND)}。`,
  },
  layout: 'stage',
  createInitialState: createGrowthState,
  reduce: reduceGrowth,
  grade: gradeGrowth,
  autoSolve: growthDemo,
  serializeDraft: serializeGrowthDraft,
  stageKey: 'archive-hall',
  set: HALL_SETS[3],
  keepsakes: HALL_KEEPSAKES,
  relic: countsRelic,
  closing: HALL_CLOSING,
  Scene: HallScene,
  Panel: GrowthPanel,
  camera: HALL_CAMERAS[3],
};

export default module;
