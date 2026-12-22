import type { LevelModule } from '../../../platform/contracts.ts';
import { HallScene } from '../scenes/hall/HallScene.tsx';
import { HALL_CAMERAS, HALL_KEEPSAKES, HALL_SETS } from '../scenes/hall/layout.ts';
import { SortPanel } from '../ui/SortPanel.tsx';
import { createSortState, gradeSort, reduceSort, serializeSortDraft, sortDemo, type SortAction, type SortState } from './sortRuntime.ts';

const module: LevelModule<SortState, SortAction> = {
  id: 'A03',
  brief: {
    goal: '二分要求先排好。把八张卡片一张张插进左边排好的那段，数一数一共比较几次。',
    steps: ['金色的卡片已经抽出来：拖着它往左走，越过比它大的，松手', '做第 3 趟之前，先在桌上摆出你猜的样子', '排完以后数珠子，答比较了几次，最坏又要几次', '再让机器重发一遍：本来就排好的、完全倒过来的'],
    hints: [
      '每一趟只插一张新牌：左边已经有序，新抽的牌往左找位置。',
      '从右往左比：比它大的都往后挪一格，碰到不比它大的就停下，插在它后面。',
      '第 3 趟抽出的是 7，它比左边三张都小，插到最前面；倒序时比较次数是 1 + 2 + … + 7 = 28。',
    ],
    contrast: {
      course: '课件第 4 章给出插入排序的伪代码：内层循环比较 A[j−1] > A[j] 就交换；最好 n−1 次比较，最坏 n(n−1)/2 次。',
      here: '你直接把牌插到位，引擎在背后按课件伪代码逐次比较和交换，用它的每一趟结果检查你的插入。',
    },
    takeaway: '插入排序每一趟让有序部分多一张牌；离排好越远，比较越多，完全倒过来时最坏，是 n(n−1)/2 次，所以它是 O(n²)。',
  },
  layout: 'stage',
  createInitialState: createSortState,
  reduce: reduceSort,
  grade: gradeSort,
  autoSolve: sortDemo,
  serializeDraft: serializeSortDraft,
  stageKey: 'archive-hall',
  set: HALL_SETS[2],
  keepsakes: HALL_KEEPSAKES,
  Scene: HallScene,
  Panel: SortPanel,
  camera: HALL_CAMERAS[2],
};

export default module;
