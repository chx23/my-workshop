import type { IntroShot, LevelModule } from '../../../platform/contracts.ts';
import { StackTowerScene } from '../scenes/StackTowerScene.tsx';
import { RecursionPanel } from '../ui/RecursionPanel.tsx';
import { createRecState, gradeRec, recDemo, reduceRec, serializeRecDraft, type RecAction, type RecState } from './recursionRuntime.ts';

const INTRO: readonly IntroShot[] = [
  { position: [-1.6, 1.6, 6], target: [-1.6, 1, 0], durationMs: 2400, caption: '每调用一次过程，栈上就多压一块：它记着这一层的参数和下一步要做什么。' },
  { position: [2.4, 1.8, 6.5], target: [2.4, 0.6, 0.9], durationMs: 2400, caption: '右边是打印纸带。先打印还是先递归，决定了数字在上楼还是下楼时出现。' },
];

const module: LevelModule<RecState, RecAction> = {
  id: 'A04',
  brief: {
    goal: '先预测 Test1、Test2、MysteryPrint 打印什么、Factorial 的栈有多高，再运行它们看调用栈验证。',
    steps: ['读左边的伪代码，在右边写下你的预测并确认', '点「播放」一步步运行：看栈怎样一层层长高、再一层层缩回', '对比 Test1 和 Test2：同样两句，换个顺序输出就倒过来了'],
    hints: [
      '每次调用都会在栈顶压一层，这一层要等它调用的下一层全部做完，才继续往下执行。',
      '打印写在递归调用之前，数字在“上楼”时出现；写在之后，就得等“下楼”时才出现，最深的那层最先打印。',
      'Test1 打印 1 2 3 4，Test2 打印 4 3 2 1，MysteryPrint(3) 打印 3 1 0 2 4，Factorial(4) 最多 5 层。',
    ],
    contrast: {
      course: '课件第 4 章用阶乘讲递归的基本项与归纳项；课本第 5 章习题 31 比较 Test1 与 Test2 的输出，习题 34 追踪 MysteryPrint。',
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
  Scene: StackTowerScene,
  Panel: RecursionPanel,
  intro: INTRO,
  camera: { position: [1.2, 3.4, 11.5], target: [1.2, 0.5, 0.6] },
};

export default module;
