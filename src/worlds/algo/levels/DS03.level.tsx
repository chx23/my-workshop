import type { IntroShot, LevelModule } from '../../../platform/contracts.ts';
import { RingScene } from '../scenes/RingScene.tsx';
import { QueuePanel } from '../ui/QueuePanel.tsx';
import { createQueueState, gradeQueueLevel, queueDemo, reduceQueueLevel, serializeQueueDraft, type QueueLevelAction, type QueueLevelState } from './queueRuntime.ts';

const INTRO: readonly IntroShot[] = [
  { position: [-1.6, 7, 3.5], target: [-1.6, 0, 0], durationMs: 2400, caption: '一块 12 格的内存，首尾相接成一个环：最后一格的下一格就是第 0 格。' },
  { position: [3.6, 2.4, 5], target: [3.6, 1, 0], durationMs: 2000, caption: '右边是栈：只能在顶上放，也只能从顶上拿。' },
];

const module: LevelModule<QueueLevelState, QueueLevelAction> = {
  id: 'DS03',
  brief: {
    goal: '预测循环队列的头尾指针和栈的弹出顺序，再亲手执行这些操作来验证。',
    steps: ['读题：课件的队列 F…O，头在第 4 格，尾在第 2 格', '预测出队 3 次、入队 P、Q 之后头尾指针的位置，确认后照着做', '预测栈的弹出顺序，确认后照着做'],
    hints: [
      '出队拿走头指针那格，头指针往后走一格；入队放进尾指针那格，尾指针往后走一格；走过第 11 格就回到第 0 格。',
      '尾指针指的是“下一个空格”，不是最后一个元素。栈每次弹出的都是最上面那个。',
      '头 7、尾 4、还能放 3 个；弹出顺序 C D B。',
    ],
    contrast: {
      course: '课件第 7 章：队列用头、尾两个指针，在连续内存里会“爬行”，循环队列把最后一格和第一格连起来；栈是后进先出。',
      here: '同一个 F…O 的例子，但你可以一步步出队、入队，看指针绕过第 11 格回到开头。',
    },
    takeaway: '循环队列让头尾指针绕圈走，内存不再爬行；栈和队列的区别只在于从哪一头取：后进先出还是先进先出。',
  },
  layout: 'stage',
  createInitialState: createQueueState,
  reduce: reduceQueueLevel,
  grade: gradeQueueLevel,
  autoSolve: queueDemo,
  serializeDraft: serializeQueueDraft,
  Scene: RingScene,
  Panel: QueuePanel,
  intro: INTRO,
  camera: { position: [1.0, 10.2, 10.6], target: [1.0, -0.4, 2.3] },
};

export default module;
