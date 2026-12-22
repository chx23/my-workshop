import type { LevelModule } from '../../../platform/contracts.ts';
import { AtticScene } from '../scenes/attic/AtticScene.tsx';
import { ATTIC_CAMERAS, ATTIC_CLOSING, ATTIC_KEEPSAKES, ATTIC_SETS, STATIONS } from '../scenes/attic/layout.ts';
import { T03Panel } from '../ui/T03Panel.tsx';
import { autoSolveT03, createT03State, gradeT03, reduceT03, serializeT03, type T03Action, type T03State } from './T03.runtime.ts';
import { tapeRelic } from './relics.ts';

const T03: LevelModule<T03State, T03Action> = {
  id: 'T03',
  layout: 'stage',
  brief: {
    goal: '判官自称能判断任何机器会不会停，课件里叫 halting。把它改成捣蛋机，课件里叫 new_halting；再把捣蛋机的说明书，也就是它自己的编码，送进捣蛋机自己，看判官怎么答错。',
    steps: [
      '给判官几本说明书，看它说得准不准',
      '扳下拉杆，接成捣蛋机：判官说会停，它就一直转；说不停，它就停',
      '先猜判官亮哪盏灯、轮子会怎样，再把捣蛋机自己的说明书送进入口',
      '拆穿三台判官，其中一台要是四本样例都判对的，然后选结论',
    ],
    hints: [
      'new_halting 只做一件事：把判官的回答放进 X，然后 while X not 0 do; end;。X 是 1 就永远转下去，X 是 0 就立刻停。',
      '先按判官的规则算它对 new_halting 的回答（试跑派要先模拟它自己，预算一定不够；分析派证明不了死循环），再看 X 等于几。',
      '每台判官的回答和 new_halting 的实际结果总是相反：答 1 它就不停，答 0 它就停。结论选“不存在能判断所有程序的 halting”。',
    ],
    contrast: {
      course: '课件假设存在 halting(Y)，构造 new_halting 并用它自己的编码初始化 X、Y，说明无论它是不是自终止程序都会矛盾。',
      here: '每台判官都是真实的程序，样例程序真的在 Bare Bones 解释器里运行。你能看到它们在样例上可以全对，却一样输给 new_halting。',
    },
    takeaway: '只要有人声称能判断所有程序会不会停，把他的判官装进 new_halting 再喂给它自己，他就一定答错：停机问题不可计算。',
  },
  createInitialState: createT03State,
  reduce: reduceT03,
  grade: gradeT03,
  autoSolve: autoSolveT03,
  serializeDraft: serializeT03,
  stageKey: 'attic',
  set: ATTIC_SETS[2],
  keepsakes: ATTIC_KEEPSAKES,
  closing: ATTIC_CLOSING,
  relic: tapeRelic,
  Scene: AtticScene,
  Panel: T03Panel,
  camera: ATTIC_CAMERAS[2],
  intro: [
    { position: [STATIONS[2] - 2.8, 4.4, 8.4], target: [STATIONS[2] - 3.6, 2.4, -1.4], durationMs: 2400, caption: '这台判官自称能看出任何一台机器会不会停。它有两盏灯：会停，不停。' },
    { position: [STATIONS[2] + 3.6, 4.2, 8.6], target: [STATIONS[2] + 2.4, 2.2, -1.4], durationMs: 2400, caption: '把它的线反着接到轮子上，就成了一台专门和它唱反调的机器。' },
  ],
};

export default T03;
