import type { LevelModule } from '../../../platform/contracts.ts';
import { GardenScene } from '../scenes/garden/GardenScene.tsx';
import { GARDEN_CAMERA, GARDEN_CLOSING, GARDEN_KEEPSAKES, GARDEN_SET } from '../scenes/garden/layout.ts';
import { treeRelic } from '../scenes/garden/relic.ts';
import { I03Panel } from '../ui/I03Panel.tsx';
import { autoSolveI03, createI03State, gradeI03, reduceI03, serializeI03, type I03Action, type I03State } from './I03.runtime.ts';

const I03: LevelModule<I03State, I03Action> = {
  id: 'I03',
  layout: 'stage',
  brief: {
    goal: '下棋数不完，就抽样：亲手跑三轮，再找出要下多少局，它才会选出唯一不输的那一步。',
    steps: ['选择：从根往外，每次挑牌子上数字最大的那枝', '扩展、模拟、回溯：长一根新枝，随手乱下到底，把输赢记回去', '第二题先猜下 100 局够不够，再让它自己下 10 到 1000 局，看哪根枝变粗'],
    hints: [
      '牌子上的数叫 UCB：赢得多的数字大，试得少的数字也大，所以两种都会轮到。',
      '回溯时，走过的每一节都多记一局；谁赢了，谁走出来的那几节多记一分。',
      '10 局、100 局太少，会选错；300 局以上就会选下中，正好堵住 X。',
    ],
    contrast: {
      course: '课件把蒙特卡洛树搜索分成选择、扩展、模拟、回溯四步，用大量随机对局估计每步棋的好坏。',
      here: '枝的粗细就是下过的局数，颜色是赢的比例。1997 年深蓝以 3.5 比 2.5 胜卡斯帕罗夫，靠的是搜得深，再给局面估分。围棋局面更多，好坏又很难估，才改用抽样。',
    },
    takeaway: '数不完就抽样：常赢的多下几局，没试过的也留机会，局数够多，最粗的那枝就是好棋。',
  },
  createInitialState: createI03State,
  reduce: reduceI03,
  grade: gradeI03,
  autoSolve: autoSolveI03,
  serializeDraft: serializeI03,
  stageKey: 'ai-garden',
  set: GARDEN_SET,
  keepsakes: GARDEN_KEEPSAKES,
  closing: GARDEN_CLOSING,
  relic: treeRelic,
  Scene: GardenScene,
  Panel: I03Panel,
  camera: GARDEN_CAMERA,
  intro: [
    { position: [-1.2, 4.6, 10.6], target: [-1.9, 1.0, 4], durationMs: 2300, caption: '轮到 O。X 在中间一列已经摆了两个。' },
    { position: [-0.6, 5.0, 11.5], target: [-1.9, 4.0, -1], durationMs: 2400, caption: '还是那只铜盘。这次每根枝是一步棋，下得越多，枝越粗。' },
  ],
};

export default I03;
