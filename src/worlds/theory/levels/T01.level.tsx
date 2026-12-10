import type { LevelModule } from '../../../platform/contracts.ts';
import { T01Scene } from '../scenes/T01Scene.tsx';
import { T01Panel } from '../ui/T01Panel.tsx';
import { autoSolveT01, createT01State, gradeT01, reduceT01, serializeT01, type T01Action, type T01State } from './T01.runtime.ts';

const T01: LevelModule<T01State, T01Action> = {
  id: 'T01',
  layout: 'workspace',
  brief: {
    goal: '先预测课本加一机在两条纸带上的结果，再自己写一张状态表，让机器把每一位取反后回到右端的 *。',
    steps: [
      '加一机：给 *101* 和 *111* 各写一个预测，单步运行，看每一步用了哪条规则',
      '取反机：添加状态，在表格里给每个“状态 + 读到的符号”填上写什么、往哪走、进入哪个状态',
      '三条试跑纸带都亮绿点后提交，判题还会用几条你没见过的纸带再跑一遍',
    ],
    hints: [
      '机器每一步只看两样东西：自己处在哪个状态，读写头下面是什么符号。',
      '取反分两段：一个状态一路往左翻转每一位，碰到左端的 * 再换一个状态一路往右走回去，就像课本里的 RETURN。',
      'START 读 *：写 *，左移，进 FLIP；FLIP 读 0 写 1、读 1 写 0，都左移；FLIP 读 * 右移进 BACK；BACK 读 0、1 原样右移；BACK 读 * 不动进 HALT。',
    ],
    contrast: {
      course: '课本图 12.3 用 START、ADD、CARRY、OVERFLOW、RETURN、HALT 六个状态给纸带上的二进制数加一，并逐格画出机器的格局。',
      here: '纸带和读写头搬进了三维：每走一步，上一格局沉到下面一行，状态灯跟着跳。第二部分换你来写状态表，判题拿隐藏纸带真的运行它。',
    },
    takeaway: '图灵机只有有限个状态和一条纸带，每一步“看一格、写一格、挪一格、换状态”，却足以表达任何机械计算。',
  },
  createInitialState: createT01State,
  reduce: reduceT01,
  grade: gradeT01,
  autoSolve: autoSolveT01,
  serializeDraft: serializeT01,
  Scene: T01Scene,
  Panel: T01Panel,
  camera: { position: [0, 2.6, 17.5], target: [0, -0.4, 0] },
  intro: [
    { position: [5, 1.2, 7], target: [1, 0, 0], durationMs: 2400, caption: '这是一条纸带，每格写一个符号。上面的方块是读写头，它一次只看一格。' },
    { position: [0, 4.5, 11], target: [0, 2.4, -0.6], durationMs: 2400, caption: '上方的灯是机器的状态：机器只记得自己现在亮的是哪一盏。' },
  ],
};

export default T01;
