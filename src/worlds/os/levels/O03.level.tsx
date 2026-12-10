import type { LevelModule } from '../../../platform/contracts.ts';
import { ClockTowerScene } from '../scenes/ClockTowerScene.tsx';
import { O03Panel } from '../ui/O03Panel.tsx';
import { autoSolveO03, createO03State, gradeO03, reduceO03, serializeO03, type O03Action, type O03State } from './O03.runtime.ts';

const O03: LevelModule<O03State, O03Action> = {
  id: 'O03',
  layout: 'stage',
  brief: {
    goal: '算出时间片、切换开销和读盘怎样决定 CPU 利用率，再挑一个两头兼顾的时间片。',
    steps: ['算 1 秒能排下多少个 50 ms 时间片', '预测时间片用满时的利用率', '预测每个进程 1 µs 就读盘时的利用率', '拖动时间片，让利用率和等待时间同时达标'],
    hints: [
      '利用率只看两样东西：CPU 真正执行进程的时间，和花在切换上的时间。注意单位：1 ms = 1000 µs。',
      '一个“格子”= 一次切换 + 一段运行。利用率 = 运行 ÷ (运行 + 切换)。进程提前读盘时，运行段只有读盘前那一点。',
      '约 20 个；50 000 ÷ 50 001 ≈ 99.998%；1 ÷ (1 + 1) = 50%；时间片 45 或 50 ms。',
    ],
    contrast: {
      course: 'Brookshear 3.3 节习题 4、5：50 ms 时间片、1 µs 切换，每秒约服务 20 个进程；用满时间片时效率约为 1，读盘提前结束时降到 1/2。',
      here: '同样的数字交给离散事件调度器真跑一遍：钟面就是 CPU 的时间线，利用率表的读数来自模拟，最后一题还要在利用率和响应之间做取舍。',
    },
    takeaway: '利用率 = 有效运行 ÷（有效运行 + 切换开销）：时间片越短或进程越早去等 I/O，切换的占比就越大。',
  },
  createInitialState: createO03State,
  reduce: reduceO03,
  grade: gradeO03,
  autoSolve: autoSolveO03,
  serializeDraft: serializeO03,
  Scene: ClockTowerScene,
  Panel: O03Panel,
  camera: { position: [2.2, 7.2, 19.5], target: [2.2, 2.6, -1.2] },
  intro: [
    { position: [-1.2, 4.8, 6.5], target: [-1.2, 4.6, -1.5], durationMs: 2600, caption: '钟楼的表盘就是 CPU 的时间线：彩色是进程在运行，珊瑚色细缝是上下文切换。' },
    { position: [5, 4, 6], target: [3.4, 3, -1.5], durationMs: 2400, caption: '旁边的玻璃管是 CPU 利用率，读数由调度器模拟算出。' },
  ],
};

export default O03;
