import type { LevelModule } from '../../../platform/contracts.ts';
import { AtticScene } from '../scenes/attic/AtticScene.tsx';
import { ATTIC_CAMERAS, ATTIC_KEEPSAKES, ATTIC_SETS } from '../scenes/attic/layout.ts';
import { T01Panel } from '../ui/T01Panel.tsx';
import { autoSolveT01, createT01State, gradeT01, reduceT01, serializeT01, type T01Action, type T01State } from './T01.runtime.ts';

const T01: LevelModule<T01State, T01Action> = {
  id: 'T01',
  layout: 'stage',
  brief: {
    goal: '先预测教材里的加一机在两条纸带上的结果，再自己写一张状态表，让机器把每一位取反后回到右端的 *。',
    steps: [
      '加一机：给 *101* 和 *111* 各写一个预测，单步运行，看每一步用了哪条规则',
      '取反机：添加状态，在表格里给每个“状态 + 读到的符号”填上写什么、往哪走、进入哪个状态',
      '三条试跑纸带都亮绿点后提交，判题还会用几条你没见过的纸带再跑一遍',
    ],
    hints: [
      '机器每一步只看两样东西：自己处在哪个状态，读写头下面是什么符号。',
      '取反分两段：一个状态一路往左翻转每一位，碰到左端的 * 再换一个状态一路往右走回去，就像教材里的 RETURN。',
      'START 读 *：写 *，左移，进 FLIP；FLIP 读 0 写 1、读 1 写 0，都左移；FLIP 读 * 右移进 BACK；BACK 读 0、1 原样右移；BACK 读 * 不动进 HALT。',
    ],
    contrast: {
      course: '教材第 11 版图 12.3 用 START、ADD、CARRY、OVERFLOW、RETURN、HALT 六个状态给纸带上的二进制数加一，课件 p17 也有这张表。只有 OVERFLOW 一行不同：教材写“不管读到什么”，课件和作业 9 写读到 *。',
      here: '一条纸带铺在桌上，两头都没有尽头。先由你当机器，从架上挑出下一条规则；再由你写规则牌，判题拿隐藏纸带真的运行它。OVERFLOW 照教材写：* 左边是空白格，只认 * 的话，机器会卡在那里。',
    },
    takeaway: '图灵机只有有限个状态和一条纸带，每一步“看一格、写一格、挪一格、换状态”，却足以表达任何机械计算。',
  },
  createInitialState: createT01State,
  reduce: reduceT01,
  grade: gradeT01,
  autoSolve: autoSolveT01,
  serializeDraft: serializeT01,
  stageKey: 'attic',
  set: ATTIC_SETS[0],
  keepsakes: ATTIC_KEEPSAKES,
  Scene: AtticScene,
  Panel: T01Panel,
  camera: ATTIC_CAMERAS[0],
  intro: [
    { position: [4.6, 3.0, 7.4], target: [3.4, 1.6, -0.6], durationMs: 2400, caption: '一条纸带从桌上一直铺到月亮上，每格写一个符号。读写头一次只看一格。' },
    { position: [-2.4, 4.6, 8.6], target: [-3.4, 3.4, -3], durationMs: 2400, caption: '架上每张牌是一条规则：在哪个状态、读到什么，就写什么、往哪走、变成什么状态。' },
  ],
};

export default T01;
