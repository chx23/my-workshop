import type { LevelModule } from '../../../platform/contracts.ts';
import { FlatScene } from '../scenes/flat/FlatScene.tsx';
import { FLAT_CAMERAS, FLAT_KEEPSAKES, FLAT_SETS } from '../scenes/flat/layout.ts';
import { O06Panel } from '../ui/O06Panel.tsx';
import { autoSolveO06, createO06State, gradeO06, reduceO06, serializeO06, type O06Action, type O06State } from './O06.runtime.ts';

const O06: LevelModule<O06State, O06Action> = {
  id: 'O06',
  layout: 'stage',
  brief: {
    goal: '取餐架只有三格。看牌子怎样挡住送得太快的人，再配出一套怎么走都不出错的牌数和先后。',
    steps: ['只推外卖员，直到架子放满、他被 P(empty) 挡住', '第二小题：点挂钩增减牌子和钥匙，按铜钮调换前两步', '按「检查」，看引擎找出的那条路，直到一切正常'],
    hints: [
      'empty 是空位牌的张数，full 是取餐牌的张数，mutex 是钥匙的把数。',
      '外卖员要是先拿钥匙、再等空位牌，架子一满，他就握着钥匙等。阿德拿不到钥匙，也就腾不出空位。',
      '第一题一直推外卖员；第二题 empty = 3、full = 0、mutex = 1，先 P(empty) 再 P(mutex)。',
    ],
    contrast: {
      course: '课件 p72–74 介绍信号量（也译“信标”）：P 减 1，V 加 1。p75 提出有界缓冲区问题，没有写解法。',
      here: '这里的生产者、消费者是可单步执行的小程序，count 的读写是分开的两步；初值或次序配错时，引擎会给出溢出、取空、丢更新或死锁的具体交错。',
    },
    takeaway: '信号量的初值就是资源的个数；先等资源再上锁，否则可能握着锁睡着，造成死锁。',
  },
  createInitialState: createO06State,
  reduce: reduceO06,
  grade: gradeO06,
  autoSolve: autoSolveO06,
  serializeDraft: serializeO06,
  stageKey: 'shared-flat',
  set: FLAT_SETS[1],
  keepsakes: FLAT_KEEPSAKES,
  Scene: FlatScene,
  Panel: O06Panel,
  camera: FLAT_CAMERAS[1],
  intro: [
    { position: [14.0, 5.0, 6.6], target: [14.0, 1.2, -0.6], durationMs: 2600, caption: '晚饭叫了外卖。门口的取餐架只有三格，放满了就没处放。' },
    { position: [14.2, 4.6, 11.2], target: [14.0, 0.8, 4.4], durationMs: 2600, caption: '要放一份，先领一张空位牌；要取一份，先领一张取餐牌。没有牌就等。' },
  ],
};

export default O06;
