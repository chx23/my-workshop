import type { LevelModule } from '../../../platform/contracts.ts';
import { FlatScene } from '../scenes/flat/FlatScene.tsx';
import { FLAT_CAMERAS, FLAT_KEEPSAKES, FLAT_SETS } from '../scenes/flat/layout.ts';
import { O05Panel } from '../ui/O05Panel.tsx';
import { autoSolveO05, createO05State, gradeO05, reduceO05, serializeO05, type O05Action, type O05State } from './O05.runtime.ts';

const O05: LevelModule<O05State, O05Action> = {
  id: 'O05',
  layout: 'stage',
  brief: {
    goal: '你决定小明和小红谁走下一步。先让他们买重，再找一个怎么走都不会买重的方案。',
    steps: ['推一推小明或小红，他就做下一步。没有约定时看看会买几份', '约好留便签以后，再找一种买重的次序', '换个方案，自己推一遍，看它挡不挡得住'],
    hints: [
      '问题出在“看”和“贴便签”之间：一个人看完还没来得及贴，另一个人也去看了。',
      '让小明看完冰箱和便签就停下，再让小红也看这两样，然后各自走完。新方案要让“看”和“买”之间插不进别人。',
      '小明两步、小红两步、小明三步、小红三步，就会买重。换方案时选方案五（锁）；方案四也对，但更复杂。',
    ],
    contrast: {
      course: '课件 p63–71 的家庭采购问题：方案一偶尔买多，方案二、三可能没人买，方案四有效但复杂且忙等，方案五用原子锁 Acquire / Release。',
      here: '每个方案都拆成一步一步，交给引擎把两人所有可能的次序走一遍。买重、没人买，都能找出具体的次序，由小明和小红重演。次序的种数不是概率：真实运行时“看”和“贴”只隔一瞬，很少正好被打断，所以课件说它“偶尔”失败。',
    },
    takeaway: '两人同时做事，出错的往往只是某几种次序。用锁把“看”和“买”包成一段，一次只许一个人进去；课件把这段叫临界区。',
  },
  createInitialState: createO05State,
  reduce: reduceO05,
  grade: gradeO05,
  autoSolve: autoSolveO05,
  serializeDraft: serializeO05,
  stageKey: 'shared-flat',
  set: FLAT_SETS[0],
  keepsakes: FLAT_KEEPSAKES,
  Scene: FlatScene,
  Panel: O05Panel,
  camera: FLAT_CAMERAS[0],
  intro: [
    { position: [0.2, 4.8, 9.6], target: [-0.2, 1.9, -1.8], durationMs: 2600, caption: '傍晚，两位室友回到家。冰箱里没有面包。' },
    { position: [1.4, 5.2, 11.0], target: [1.4, 1.6, 1.0], durationMs: 2600, caption: '他们各自按纸上的步骤做。下一步轮到谁，由你推。' },
  ],
};

export default O05;
