import type { LevelModule } from '../../../platform/contracts.ts';
import { FlatScene } from '../scenes/flat/FlatScene.tsx';
import { FLAT_CAMERAS, FLAT_CLOSING, FLAT_KEEPSAKES, FLAT_SETS } from '../scenes/flat/layout.ts';
import { mutexRelic } from '../scenes/flat/relic.ts';
import { O07Panel } from '../ui/O07Panel.tsx';
import { autoSolveO07, createO07State, gradeO07, reduceO07, serializeO07, type O07Action, type O07State } from './O07.runtime.ts';

const O07: LevelModule<O07State, O07Action> = {
  id: 'O07',
  layout: 'stage',
  brief: {
    goal: '五个人五把叉子，每人要两把才能吃。先让他们全都卡住，再换一条怎么走都不会卡住的规矩。',
    steps: ['推一推谁，谁就做下一步。让五个人都卡住', '看红箭头连成一圈：每个人都在等下一个人', '换一条规矩，自己再试着把他们卡住'],
    hints: [
      '课件第 62 页说，死锁要三个条件同时成立：资源不能共用，分几次申请，拿到的不能强行收回。这时大家互相等成一圈，叫循环等待。这里最容易打破的就是这一圈。',
      '如果每人都先拿左手的，五个人各拿一把就围成了一圈。让至少一个人的顺序和别人反过来，圈就合不上。',
      '第一题依次推 0、1、2、3、4 号；第二题选“按编号拿”或“服务员限座”。“各拿右手边”只是把圈反了个方向。',
    ],
    contrast: {
      course: '课件 p61–62 讲什么是死锁和它的三个条件，p76 给出哲学家就餐问题，没有给解法。',
      here: '死锁发生时，等待首尾相接成一圈，桌边的红箭头画的就是谁在等谁。换了规矩以后安不安全，由引擎把所有可能的先后都走一遍来判定。',
    },
    takeaway: '每人拿着一把、等着下一把，等成一圈就是死锁。给资源编号、按顺序申请，或限制同时来拿的人数，这一圈就合不上。',
  },
  createInitialState: createO07State,
  reduce: reduceO07,
  grade: gradeO07,
  autoSolve: autoSolveO07,
  serializeDraft: serializeO07,
  stageKey: 'shared-flat',
  set: FLAT_SETS[2],
  keepsakes: FLAT_KEEPSAKES,
  Scene: FlatScene,
  Panel: O07Panel,
  camera: FLAT_CAMERAS[2],
  closing: FLAT_CLOSING,
  relic: mutexRelic,
  intro: [
    { position: [27.6, 7.4, 8.4], target: [27.6, 1.2, 0.2], durationMs: 2600, caption: '饭到了。五个人围着圆桌，每两人之间只有一把叉子。' },
    { position: [30.4, 4.6, 6.4], target: [27.6, 1.3, 0.2], durationMs: 2400, caption: '拿齐左右两把才能吃，吃完才放下。谁先伸手，由你定。' },
  ],
};

export default O07;
