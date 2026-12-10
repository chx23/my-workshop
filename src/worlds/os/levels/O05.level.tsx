import type { LevelModule } from '../../../platform/contracts.ts';
import { BreadScene } from '../scenes/BreadScene.tsx';
import { O05Panel } from '../ui/O05Panel.tsx';
import { autoSolveO05, createO05State, gradeO05, reduceO05, serializeO05, type O05Action, type O05State } from './O05.runtime.ts';

const O05: LevelModule<O05State, O05Action> = {
  id: 'O05',
  layout: 'stage',
  brief: {
    goal: '排出一种让两位室友买回两份面包的交错，再挑一个在任何交错下都只买一份的方案。',
    steps: ['轮流点 A、B 走一步，凑出两份面包', '在第二小题挑一个修正方案', '看引擎穷举所有交错后的结论'],
    hints: [
      '问题出在“看”和“贴便签”之间：一个人看完还没来得及贴，另一个人也去看了。',
      '让 A 走两步（看面包、看便签），再让 B 也走两步，然后各自走完。修正方案要让“检查 + 买”不会被另一个人插进来。',
      'A A B B A A A B B B；第二小题选方案五（锁），方案四也对但更复杂。',
    ],
    contrast: {
      course: '课件 p63–71 的家庭采购问题：方案一偶尔买多，方案二、三可能没人买，方案四有效但复杂且忙等，方案五用原子锁 Acquire / Release。',
      here: '每个方案都被拆成原子步骤交给引擎：它枚举两人所有可能的执行顺序，买多了、没人买都能找出具体的反例并在舞台上重演。',
    },
    takeaway: '并发程序的错误藏在某一种交错里；要让“检查后行动”不被打断，就要用锁把它变成临界区。',
  },
  createInitialState: createO05State,
  reduce: reduceO05,
  grade: gradeO05,
  autoSolve: autoSolveO05,
  serializeDraft: serializeO05,
  Scene: BreadScene,
  Panel: O05Panel,
  camera: { position: [1.8, 14.5, 12.5], target: [1.8, -2.6, -0.2] },
  intro: [
    { position: [-5, 4, 4], target: [-3.6, 0.2, -1], durationMs: 2400, caption: '左右两条轨道是两位室友各自的步骤，小球停在下一步要做的地方。' },
    { position: [0, 4, 4.5], target: [0, 1.2, -1.4], durationMs: 2400, caption: '中间是冰箱。谁先走哪一步，由你说了算。' },
  ],
};

export default O05;
