import type { IntroShot, LevelModule } from '../../../platform/contracts.ts';
import { VaultScene } from '../scenes/vault/VaultScene.tsx';
import { VAULT_CAMERA, VAULT_KEEPSAKES, VAULT_SET } from '../scenes/vault/layout.ts';
import { ArrayPanel } from '../ui/ArrayPanel.tsx';
import { arrayDemo, createArrayState, gradeArray, reduceArray, serializeArrayDraft, type ArrayAction, type ArrayState } from './arrayRuntime.ts';

const INTRO: readonly IntroShot[] = [
  { position: [2.6, 6.2, 8.4], target: [0.4, 4.0, -3.0], durationMs: 2500, caption: '成绩表有 4 行 5 列：谁是哪一行，哪一门是哪一列，一眼就找得到。' },
  { position: [-2.4, 5.0, 7.0], target: [-1.2, 1.0, 0.2], durationMs: 2500, caption: '内存只有一长条编了号的格子。这张表要一格接一格排进去。' },
];

const module: LevelModule<ArrayState, ArrayAction> = {
  id: 'DS01',
  brief: {
    goal: '把 4 行 5 列的成绩表排进一长条内存。先猜 A[3,4] 会落在哪个地址，再动手排，最后不用找，一次算出地址。',
    steps: ['数一数 A[3,4] 前面排着多少个，猜它的地址，盖章', '把表里的小牌按顺序拖进格子，看出规律后按「排完它」', '扳到「列优先」再来一次，地址变了多少', '反过来想：地址 117 里放的是第几行第几列'],
    hints: [
      '行优先时，第 i 行前面有 i − 1 整行，每行 c 个元素。',
      '行优先：x + c(i − 1) + (j − 1)；列优先把行列互换：x + r(j − 1) + (i − 1)。',
      '113、114，地址 117 是 A[4,3]。',
    ],
    contrast: {
      course: '课件第 7 章：4 × 5 数组按行优先存放，第 i 行第 j 列的地址 = x + (c × (i − 1)) + (j − 1)。',
      here: '同一张表可以一行行排，也可以一列列排。你亲手排一遍，再让右边的机器替你算：找第几个都只算一次。',
    },
    takeaway: '内存是一维的；二维数组靠“前面有几整行（列），再加本行（列）前面几个”换算成地址。',
  },
  layout: 'stage',
  createInitialState: createArrayState,
  reduce: reduceArray,
  grade: gradeArray,
  autoSolve: arrayDemo,
  serializeDraft: serializeArrayDraft,
  stageKey: 'archive-vault',
  set: VAULT_SET,
  keepsakes: VAULT_KEEPSAKES,
  Scene: VaultScene,
  Panel: ArrayPanel,
  intro: INTRO,
  camera: VAULT_CAMERA,
};

export default module;
