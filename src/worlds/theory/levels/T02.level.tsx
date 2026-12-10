import type { LevelModule } from '../../../platform/contracts.ts';
import { T02Scene } from '../scenes/T02Scene.tsx';
import { T02Panel } from '../ui/T02Panel.tsx';
import { autoSolveT02, createT02State, gradeT02, reduceT02, serializeT02, type T02Action, type T02State } from './T02.runtime.ts';

const T02: LevelModule<T02State, T02Action> = {
  id: 'T02',
  layout: 'workspace',
  brief: {
    goal: '只用 clear、incr、decr 和 while，写出“复制”和“乘法”两段 Bare Bones 程序。',
    steps: ['复制：让 Y 等于 X，而且 X 结束时不能变', '乘法：让 Z 等于 X × Y', '两组试跑数据都亮绿点后提交，判题还会用更多数据再跑'],
    hints: [
      '没有 Y = X 这种赋值。想让 Y 变成 X，只能一边让 X 减 1，一边让 Y 加 1。',
      '搬一次 X 就空了。先把 X 搬进辅助变量 T，再从 T 往回搬，同时给 X 和 Y 各加 1。乘法是“把 Y 加到 Z 上，重复 X 次”。',
      '复制：clear Y; clear T; while X not 0 do; incr T; decr X; end; while T not 0 do; incr X; incr Y; decr T; end;  乘法照课本图 12.4，用 W 在每轮恢复 Y。',
    ],
    contrast: {
      course: '课本用 Bare Bones 说明通用语言可以极其简单：图 12.4 用嵌套的 while 算 X × Y，图 12.5 用辅助变量实现 copy。',
      here: '程序真的在解释器里运行，每个变量是一摞计数器：incr 放一枚、decr 拿一枚，单步时能看到 while 怎样把它们搬来搬去。',
    },
    takeaway: '三种赋值加一种循环就是一门通用语言：任何可计算的函数都能用 Bare Bones 写出来。',
  },
  createInitialState: createT02State,
  reduce: reduceT02,
  grade: gradeT02,
  autoSolve: autoSolveT02,
  serializeDraft: serializeT02,
  Scene: T02Scene,
  Panel: T02Panel,
  camera: { position: [0, 4.2, 13], target: [0, 2.1, 0] },
  intro: [
    { position: [4, 3, 8], target: [0, 1, 0], durationMs: 2400, caption: '每个变量是一摞计数器。Bare Bones 只会三件事：清空一摞、放一枚、拿一枚。' },
    { position: [0, 6, 14], target: [0, 2.4, 0], durationMs: 2200, caption: '再加一个 while：只要这一摞没空，就重复做。这就够了。' },
  ],
};

export default T02;
