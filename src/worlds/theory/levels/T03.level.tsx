import type { LevelModule } from '../../../platform/contracts.ts';
import { T03Scene } from '../scenes/T03Scene.tsx';
import { T03Panel } from '../ui/T03Panel.tsx';
import { autoSolveT03, createT03State, gradeT03, reduceT03, serializeT03, type T03Action, type T03State } from './T03.runtime.ts';

const T03: LevelModule<T03State, T03Action> = {
  id: 'T03',
  layout: 'stage',
  brief: {
    goal: '挑至少三个自称能判断停机的程序，各造一个 new_halting 喂给它自己，推出它们每一个都会答错。',
    steps: [
      '选一个判定器，看它在样例程序上判断得怎么样',
      '造 new_halting：先问判定器“我自己会停吗”，答 1 就原地打转',
      '推理判定器会怎么回答、new_halting 实际会怎样，再运行验证',
      '拆穿三个（其中一个要是样例全对的）后，选出结论',
    ],
    hints: [
      'new_halting 只做一件事：把判定器的回答放进 X，然后 while X not 0 do; end;。X 是 1 就永远转下去，X 是 0 就立刻停。',
      '先按判定器的规则算它对 new_halting 的回答（试跑派要先模拟它自己，预算一定不够；分析派证明不了死循环），再看 X 等于几。',
      '每个判定器的回答和 new_halting 的实际结果总是相反：答 1 它就不停，答 0 它就停。结论选“不存在能判断所有程序的 halting”。',
    ],
    contrast: {
      course: '课件假设存在 halting(Y)，构造 new_halting 并用它自己的编码初始化 X、Y，说明无论它是不是自终止程序都会矛盾。',
      here: '判定器是真实的程序，样例程序真的在 Bare Bones 解释器里运行。你能看到它们在样例上可以全对，却一样输给 new_halting。',
    },
    takeaway: '只要有人声称能判断所有程序会不会停，把他的判定器装进 new_halting 再喂给它自己，他就一定答错：停机问题不可计算。',
  },
  createInitialState: createT03State,
  reduce: reduceT03,
  grade: gradeT03,
  autoSolve: autoSolveT03,
  serializeDraft: serializeT03,
  Scene: T03Scene,
  Panel: T03Panel,
  camera: { position: [2.0, 6.2, 15.5], target: [2.0, 0.6, -0.8] },
  intro: [
    { position: [-3, 2.4, 6], target: [-3.5, 1, -0.4], durationMs: 2400, caption: '有人说：我的程序能判断任何程序会不会停。' },
    { position: [0.5, 2.6, 5], target: [-0.8, 1.6, -2.4], durationMs: 2400, caption: '那就造一个专门和它唱反调的程序，再让它照镜子：把它自己的代码当输入。' },
  ],
};

export default T03;
