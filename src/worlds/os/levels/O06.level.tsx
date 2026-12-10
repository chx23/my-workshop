import type { LevelModule } from '../../../platform/contracts.ts';
import { RingBufferScene } from '../scenes/RingBufferScene.tsx';
import { O06Panel } from '../ui/O06Panel.tsx';
import { autoSolveO06, createO06State, gradeO06, reduceO06, serializeO06, type O06Action, type O06State } from './O06.runtime.ts';

const O06: LevelModule<O06State, O06Action> = {
  id: 'O06',
  layout: 'stage',
  brief: {
    goal: '看信号量怎样挡住放满时的生产者，再配出在任何交错下都不出错、不死锁的初值和次序。',
    steps: ['只让生产者走，直到它被 P(empty) 挡住', '在第二小题设定 empty、full、mutex 和 P 的先后', '检查所有交错，直到全部正常'],
    hints: [
      'empty 数的是空位，full 数的是存货，mutex 是一把只有一个名额的锁。',
      '如果生产者先拿 mutex 再等空位，缓冲区满时它握着锁睡着了，消费者进不去腾位置。',
      '第一题一直点“生产者走一步”；第二题 empty = 3、full = 0、mutex = 1，先 P(empty) 再 P(mutex)。',
    ],
    contrast: {
      course: '课件 p72–75 用信号量 P / V 解决有限缓冲区的生产者–消费者问题。',
      here: '这里的生产者、消费者是可单步执行的小程序，count 的读写是分开的两步；初值或次序配错时，引擎会给出溢出、取空、丢更新或死锁的具体交错。',
    },
    takeaway: '信号量的初值就是资源的个数；先等资源再上锁，否则可能握着锁睡着，造成死锁。',
  },
  createInitialState: createO06State,
  reduce: reduceO06,
  grade: gradeO06,
  autoSolve: autoSolveO06,
  serializeDraft: serializeO06,
  Scene: RingBufferScene,
  Panel: O06Panel,
  camera: { position: [1.8, 15.5, 13], target: [1.8, -3.2, -1.8] },
  intro: [
    { position: [0, 5, 4], target: [0, 0.2, -0.6], durationMs: 2400, caption: '中间是 3 格的环形缓冲区，左边生产、右边消费。' },
    { position: [0, 4, -0.5], target: [0, 1.2, -4.4], durationMs: 2400, caption: '后面三根灯柱是信号量：亮几盏，值就是几。' },
  ],
};

export default O06;
