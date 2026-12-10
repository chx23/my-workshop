import type { LevelModule } from '../../../platform/contracts.ts';
import { CardsScene } from '../scenes/CardsScene.tsx';
import { SortPanel } from '../ui/SortPanel.tsx';
import { createSortState, gradeSort, reduceSort, serializeSortDraft, sortDemo, type SortAction, type SortState } from './sortRuntime.ts';

const module: LevelModule<SortState, SortAction> = {
  id: 'A03',
  brief: {
    goal: '像理牌一样，把每张牌插进左边已排好的部分，排完 8 个数，并预测比较次数。',
    steps: ['金色的牌被抽了出来：点它该插进去的那个缝', '做第 3 趟之前，先预测第 3 趟结束后的样子', '排完后预测：一共比较几次，最坏情况又要几次'],
    hints: [
      '每一趟只动一张牌：左边已经有序，新抽的牌往左找位置。',
      '从右往左比：比它大的都往后挪一格，碰到不比它大的就停下，插在它后面。',
      '第 3 趟抽出的是 7，它比左边三张都小，插到最前面；倒序时比较次数是 1 + 2 + … + 7 = 28。',
    ],
    contrast: {
      course: '课件第 4 章给出插入排序的伪代码：内层循环比较 A[j−1] > A[j] 就交换；最好 n−1 次比较，最坏 n(n−1)/2 次。',
      here: '你直接把牌插到位，引擎在背后按课件伪代码逐次比较和交换，用它的每一趟结果检查你的插入。',
    },
    takeaway: '插入排序每一趟让有序部分多一张牌；越乱的数据比较越多，最坏是 n(n−1)/2 次，所以它是 O(n²)。',
  },
  layout: 'stage',
  createInitialState: createSortState,
  reduce: reduceSort,
  grade: gradeSort,
  autoSolve: sortDemo,
  serializeDraft: serializeSortDraft,
  Scene: CardsScene,
  Panel: SortPanel,
  camera: { position: [1.6, 3.4, 12.2], target: [1.6, 0.8, 0] },
};

export default module;
