import type { LevelModule } from '../../../platform/contracts.ts';
import { ClockScene } from '../scenes/clock/ClockScene.tsx';
import { CLOCK_CAMERAS, CLOCK_KEEPSAKES, CLOCK_SETS } from '../scenes/clock/layout.ts';
import { O03Panel } from '../ui/O03Panel.tsx';
import { autoSolveO03, createO03State, gradeO03, reduceO03, serializeO03, type O03Action, type O03State } from './O03.runtime.ts';

const O03: LevelModule<O03State, O03Action> = {
  id: 'O03',
  layout: 'stage',
  brief: {
    goal: '一颗 CPU 轮流服务几个进程。算清换人要花多少时间，再把时间片调到两头都够。',
    steps: ['转动数字盘，算出 1 秒能排下几个 50 ms 的时间片', '猜时间片用满时，CPU 有多少时间在干正事', '猜每个进程刚跑 1 µs 就去读盘时又是多少', '拖动钟面外圈，让利用率和最长等待同时达标'],
    hints: [
      '利用率只看两样东西：CPU 真正执行进程的时间，和花在切换上的时间。注意单位：1 ms = 1000 µs。',
      '钟面上一个“格子”= 一次换人 + 一段运行。利用率 = 运行 ÷ (运行 + 切换)。进程提前读盘时，运行段只有读盘前那一点。',
      '约 20 个；50 000 ÷ 50 001 ≈ 99.998%；1 ÷ (1 + 1) = 50%；时间片 45 或 50 ms。',
    ],
    contrast: {
      course: 'Brookshear 3.3 节习题 4、5：50 ms 时间片、1 µs 切换，每秒约服务 20 个进程；用满时间片时效率约为 1，读盘提前结束时降到 1/2。',
      here: '同样的数字交给离散事件调度器真跑一遍：钟面就是 CPU 的时间线，两根管子的读数都来自模拟。最后一题要在利用率和等待之间取舍。',
    },
    takeaway: '利用率 = 有效运行 ÷（有效运行 + 切换开销）：时间片越短或进程越早去等 I/O，切换的占比就越大。',
  },
  createInitialState: createO03State,
  reduce: reduceO03,
  grade: gradeO03,
  autoSolve: autoSolveO03,
  serializeDraft: serializeO03,
  stageKey: 'clock-loft',
  set: CLOCK_SETS[0],
  keepsakes: CLOCK_KEEPSAKES,
  Scene: ClockScene,
  Panel: O03Panel,
  camera: CLOCK_CAMERAS[0],
  intro: [
    { position: [-0.4, 6.2, 8.6], target: [-0.4, 4.6, -2.7], durationMs: 2600, caption: '钟面是 CPU 的时间。彩色的格子里有进程在运行，红色的缝在换人。' },
    { position: [-0.4, 4.6, 9.2], target: [-0.4, 1.3, 2.2], durationMs: 2600, caption: '转盘转到谁，谁就占着 CPU。换人的那一刻，谁也没干活。' },
  ],
};

export default O03;
