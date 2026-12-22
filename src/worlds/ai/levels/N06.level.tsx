import type { LevelModule } from '../../../platform/contracts.ts';
import { TowerScene } from '../scenes/tower/TowerScene.tsx';
import { TOWER_CAMERAS, TOWER_KEEPSAKES, TOWER_SETS } from '../scenes/tower/layout.ts';
import { N06Panel } from '../ui/N06Panel.tsx';
import { autoSolveN06, createN06State, gradeN06Level, reduceN06, serializeN06, type N06Action, type N06LevelState } from './N06.runtime.ts';

const N06: LevelModule<N06LevelState, N06Action> = {
  id: 'N06',
  layout: 'stage',
  brief: {
    goal: '一个词单看不够，还得回头看别的词。看看每个词把注意力分给了谁。',
    steps: ['点一个词，看它的线连到谁，越粗分得越多', '扳下挡板，让每个词只能看自己和前面说过的', '换两副眼镜，找出「它」指的是谁，把铜牌挂到那个词下面'],
    hints: [
      '红线是在偷看还没说到的词。写下一个词时后面还是空的，所以要用挡板挡住，这叫因果遮罩。',
      '同一句话有两个头，各看各的：一个找「它」是谁，一个看旁边的动作。',
      '合上挡板，点「它」，第 1 个头最粗的线连到最前面那个词。',
    ],
    contrast: {
      course: '课件没有讲自注意力。这一关是拓展：Q、K、V 是每个词的三串数，用来算该看谁、看多少。',
      here: '线的粗细就是算出来的权重。前面那句话还能捣乱：换两个词的位置，或者盖住一个，看接的词变不变。有的词盖住没关系，有的一盖就换了词。上面那句话的两副眼镜是特意调好的；真的模型里，一个头在看什么，往往没这么分明。',
    },
    takeaway: '每个词按相关程度看别的词，再把看到的合起来。看不到后面，也离不开前面。',
  },
  createInitialState: createN06State,
  reduce: reduceN06,
  grade: gradeN06Level,
  autoSolve: autoSolveN06,
  serializeDraft: serializeN06,
  stageKey: 'ai-tower',
  set: TOWER_SETS[1],
  keepsakes: TOWER_KEEPSAKES,
  Scene: TowerScene,
  Panel: N06Panel,
  camera: TOWER_CAMERAS[1],
  intro: [
    { position: [22.4, 4.4, 9.4], target: [25.2, 1.6, -1.2], durationMs: 2300, caption: '「它」是谁？要回头看前面的词才知道。' },
    { position: [21.4, 4.4, 11.4], target: [23.8, 0.8, 2.9], durationMs: 2300, caption: '我们那句话也在这儿。盖住一个词，看它还接不接得上。' },
  ],
};

export default N06;
