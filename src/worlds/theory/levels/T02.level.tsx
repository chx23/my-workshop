import type { LevelModule } from '../../../platform/contracts.ts';
import { AtticScene } from '../scenes/attic/AtticScene.tsx';
import { ATTIC_CAMERAS, ATTIC_KEEPSAKES, ATTIC_SETS, STATIONS } from '../scenes/attic/layout.ts';
import { T02Panel } from '../ui/T02Panel.tsx';
import { autoSolveT02, createT02State, gradeT02, reduceT02, serializeT02, type T02Action, type T02State } from './T02.runtime.ts';

const T02: LevelModule<T02State, T02Action> = {
  id: 'T02',
  layout: 'stage',
  brief: {
    goal: '只用 clear、incr、decr 和 while，写出“复制”和“乘法”两段 Bare Bones 程序。',
    steps: ['复制：让 Y 等于 X，而且 X 结束时不能变', '乘法：让 Z 等于 X × Y', '两组试跑数据都亮绿点后提交，判题还会用更多数据再跑'],
    hints: [
      '没有 Y = X 这种写法。想让 Y 变成 X，只能一边让 X 减 1，一边让 Y 加 1。',
      '搬一次 X 就空了。先把 X 搬进辅助变量 T，再从 T 往回搬，同时给 X 和 Y 各加 1。乘法是“把 Y 加到 Z 上，重复 X 次”。',
      '复制：clear Y; clear T; while X not 0 do; incr T; decr X; end; while T not 0 do; incr X; incr Y; decr T; end;  乘法照教材图 12.4，用 W 在每轮恢复 Y。',
    ],
    contrast: {
      course: '教材第 11 版 12.3 节用 Bare Bones 说明通用语言可以极其简单：clear、incr、decr 是三种赋值语句，while 管循环。图 12.4 用嵌套的 while 算 X × Y，图 12.5 用辅助变量实现 copy。',
      here: '程序真的在解释器里运行，每个变量是一根玻璃管：incr 放一颗、decr 拿一颗，单步时能看到 while 怎样把它们搬来搬去。',
    },
    takeaway: '三种赋值语句（clear、incr、decr）加一种循环，就是一门通用语言：任何可计算的函数都能用 Bare Bones 写出来。',
  },
  createInitialState: createT02State,
  reduce: reduceT02,
  grade: gradeT02,
  autoSolve: autoSolveT02,
  serializeDraft: serializeT02,
  stageKey: 'attic',
  set: ATTIC_SETS[1],
  keepsakes: ATTIC_KEEPSAKES,
  Scene: AtticScene,
  Panel: T02Panel,
  camera: ATTIC_CAMERAS[1],
  intro: [
    { position: [STATIONS[1] + 1.2, 3.6, 8.2], target: [STATIONS[1] + 0.4, 2.4, -1.2], durationMs: 2400, caption: '每个变量是一根玻璃管。这台机器只会三件事：清空一管、放一颗、拿一颗。' },
    { position: [STATIONS[1] - 3.6, 4.6, 8.8], target: [STATIONS[1] - 4.2, 2.6, -1.4], durationMs: 2200, caption: '再加一个 while：只要这一管没空，就重复做。有了它，纸带机会算的它都会算。' },
  ],
};

export default T02;
