import type { IntroShot, LevelModule } from '../../../platform/contracts.ts';
import { WellScene } from '../scenes/well/WellScene.tsx';
import { WELL_CAMERAS, WELL_KEEPSAKES, WELL_SETS } from '../scenes/well/layout.ts';
import { MAX_DEPTH } from '../engine/recursion.ts';
import { RecursionPanel } from '../ui/RecursionPanel.tsx';
import { createRecState, gradeRec, recDemo, reduceRec, serializeRecDraft, type RecAction, type RecState } from './recursionRuntime.ts';

const INTRO: readonly IntroShot[] = [
  { position: [3.4, 3.2, 8.6], target: [0.2, 2.5, -1.1], durationMs: 2600, caption: '每调用一次，就往上压一本账册：它记着这一层的参数，还有自己停在第几行。' },
  { position: [8.4, 3.6, 8.2], target: [5.2, 0.9, 0.8], durationMs: 2400, caption: '打印机在右边。先打印还是先调用，决定了数字在往上压时出来，还是往下拿时出来。' },
];

const module: LevelModule<RecState, RecAction> = {
  id: 'A04',
  brief: {
    goal: '自己叫自己的过程，靠一叠账册记住回到哪里。先猜四个程序的结果，再由你一本本压上去、拿下来。',
    steps: ['读左边板上的过程，在桌上摆出它会打印什么，盖章', '你来当电脑：调用就压一本，打印就按打印机，做完就拿走最上面那本', '比一比 Test1 和 Test2：两句话换个顺序，数字就倒过来出', `最后按下 Test1(6)，看停不下来的调用会怎样。${MAX_DEPTH} 层是这里定的上限，真实电脑的上限要大得多`],
    hints: [
      '每次调用都会在栈顶压一层，这一层要等它调用的下一层全部做完，才继续往下执行。',
      '打印写在递归调用之前，数字在“上楼”时出现；写在之后，就得等“下楼”时才出现，最深的那层最先打印。',
      'Test1 打印 1 2 3 4，Test2 打印 4 3 2 1，MysteryPrint(3) 打印 3 1 0 2 4，Factorial(4) 最多 5 层。',
    ],
    contrast: {
      course: '课件第 4 章用阶乘讲递归的基本项与归纳项（第 79 页的 fun(n-1) 是笔误，应为 factorial(n-1)）；教材第 11 版第 5 章习题 31 比较 Test1 与 Test2 的输出，习题 34 追踪 MysteryPrint。',
      here: '每个程序都由真实的调用帧追踪器执行：你能看到每一层的参数、谁在等谁、每个数字是在哪一层、哪一刻打印出来的。',
    },
    takeaway: '递归调用会把每一层的“剩下的事”压在栈里：语句写在递归调用之前还是之后，决定了它在上楼时还是下楼时执行。',
  },
  layout: 'stage',
  createInitialState: createRecState,
  reduce: reduceRec,
  grade: gradeRec,
  autoSolve: recDemo,
  serializeDraft: serializeRecDraft,
  stageKey: 'archive-stairwell',
  set: WELL_SETS[0],
  keepsakes: WELL_KEEPSAKES,
  Scene: WellScene,
  Panel: RecursionPanel,
  intro: INTRO,
  camera: WELL_CAMERAS[0],
};

export default module;
