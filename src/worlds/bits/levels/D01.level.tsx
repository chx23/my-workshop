import type { LevelModule } from '../../../platform/contracts.ts';
import { ByteLabScene } from '../scenes/bytelab/ByteLabScene.tsx';
import { BYTE_CAMERAS, BYTE_KEEPSAKES, BYTE_SETS } from '../scenes/bytelab/layout.ts';
import { D01Panel } from '../ui/D01Panel.tsx';
import { autoSolveD01, createD01State, gradeD01, reduceD01, serializeD01, type D01Action, type D01State } from './D01.runtime.ts';

const D01: LevelModule<D01State, D01Action> = {
  id: 'D01',
  layout: 'stage',
  brief: {
    goal: '只用八个开关，依次拼出 6、19、85、200 这四个数，每拼好一个就记下来。',
    steps: ['点开关（舞台上或下方按键）把某一位变成 1', '看后面的小方块：每个开关背后正好有 2 的若干次方块', '对上目标后按「记下这个数」，全部记完再提交', '想弄坏它，就把八个开关全打开，再按「加 1」（不计分）'],
    hints: [
      '每个开关的“分量”不一样：最右边是 1，往左依次翻倍。',
      '从最左边的 128 开始问：放得下就打开，再用剩下的数去问下一位。',
      '6 = 4 + 2，19 = 16 + 2 + 1，85 = 64 + 16 + 4 + 1，200 = 128 + 64 + 8。',
    ],
    contrast: {
      course: '课本用触发器存一个位，用位权展开 Σ bᵢ·2ⁱ 解释二进制数的值。',
      here: '每个开关背后摆着 2ⁱ 个小方块，打开它就是把这堆方块算进总数，位权变成看得见的数量。',
    },
    takeaway: '一个位只有 0 和 1，但位置给了它分量：八个位能表示 0 到 255 共 256 个数。',
  },
  createInitialState: createD01State,
  reduce: reduceD01,
  grade: gradeD01,
  autoSolve: autoSolveD01,
  serializeDraft: serializeD01,
  stageKey: 'byte-lab',
  set: BYTE_SETS[0],
  keepsakes: BYTE_KEEPSAKES,
  Scene: ByteLabScene,
  Panel: D01Panel,
  camera: BYTE_CAMERAS[0],
  intro: [
    { position: [-5.5, 2.6, 9.5], target: [-1.6, 1.1, 3.4], durationMs: 2400, caption: '这是一排开关。每个开关只记一件事：开，或者关。' },
    { position: [5.2, 3.6, 7.6], target: [-0.6, 1.5, -0.6], durationMs: 2600, caption: '每个开关后面码着一堆小方块：1、2、4、8……推上去，这一堆就飞上天平。' },
  ],
};

export default D01;
