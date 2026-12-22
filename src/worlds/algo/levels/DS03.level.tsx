import type { IntroShot, LevelModule } from '../../../platform/contracts.ts';
import { WellScene } from '../scenes/well/WellScene.tsx';
import { WELL_CAMERAS, WELL_CLOSING, WELL_KEEPSAKES, WELL_SETS } from '../scenes/well/layout.ts';
import { QueuePanel } from '../ui/QueuePanel.tsx';
import { wellRelic } from './relics.ts';
import { courseQueue } from '../engine/stackQueue.ts';
import { QUEUE_CELLS, createQueueState, gradeQueueLevel, outgrownQueue, queueDemo, queueTarget, reduceQueueLevel, serializeQueueDraft, stackTarget, type QueueLevelAction, type QueueLevelState } from './queueRuntime.ts';

const START = courseQueue();
const END = queueTarget();
const LAST = QUEUE_CELLS - 1;

const INTRO: readonly IntroShot[] = [
  { position: [27.6, 4.6, 9.4], target: [29.6, 1.6, -0.6], durationMs: 2600, caption: `${QUEUE_CELLS} 格首尾相接，围成一个圈：第 ${LAST} 格的下一格就是第 0 格。绿针管出，红针管进。` },
  { position: [23.4, 3.4, 7.6], target: [22.4, 1.8, -0.8], durationMs: 2200, caption: '左边是一口窄井，只有上面开口：最后压进去的，最先拿出来。' },
];

const module: LevelModule<QueueLevelState, QueueLevelAction> = {
  id: 'DS03',
  brief: {
    goal: '账册那种叠法就是栈，课件叫「堆栈」。这里亲手压一次栈，再排一次队：先猜，再把字母块一块块搬过去。',
    steps: ['第 1、2 题：猜头尾两根指针会停在第几格，盖章', '照题目搬：从头指针那格拖出三块，再把 P、Q 拖到尾指针那格', '第 4 题：猜弹出的顺序，再照着往井里压、从井口取', '盖上盖子，把队列装满再搬空，看两根指针各停在哪里。前面做对的已经记下，不会丢'],
    hints: [
      `出队拿走头指针那格，头指针往后走一格；入队放进尾指针那格，尾指针往后走一格；走过第 ${LAST} 格就回到第 0 格。`,
      '尾指针指的是“下一个空格”，不是最后一个元素。栈每次弹出的都是最上面那个。',
      `头 ${END.head}、尾 ${END.tail}、还能放 ${QUEUE_CELLS - END.count} 个；弹出顺序 ${stackTarget().popped.join(' ')}。`,
    ],
    contrast: {
      course: '课件第 7 章：队列用头、尾两个指针，在连续内存里会“爬行”，循环队列把最后一格和第一格连起来；栈是后进先出。',
      here: `同一个 F…O 的例子，也是 ${QUEUE_CELLS} 格，头指针在第 ${START.head} 格，尾指针在第 ${START.tail} 格。你可以一步步出队、入队，看指针走过第 ${LAST} 格回到第 0 格。`,
    },
    takeaway: '循环队列让头尾指针绕圈走，内存不再爬行；栈和队列的区别只在于从哪一头取：后进先出还是先进先出。',
  },
  layout: 'stage',
  createInitialState: createQueueState,
  reduce: reduceQueueLevel,
  grade: gradeQueueLevel,
  autoSolve: queueDemo,
  serializeDraft: serializeQueueDraft,
  outgrown: outgrownQueue,
  stageKey: 'archive-stairwell',
  set: WELL_SETS[1],
  keepsakes: WELL_KEEPSAKES,
  relic: wellRelic,
  closing: WELL_CLOSING,
  Scene: WellScene,
  Panel: QueuePanel,
  intro: INTRO,
  camera: WELL_CAMERAS[1],
};

export default module;
