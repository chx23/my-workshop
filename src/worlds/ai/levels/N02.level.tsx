import type { LevelModule } from '../../../platform/contracts.ts';
import { MarbleScene } from '../scenes/marble/MarbleScene.tsx';
import { MARBLE_CAMERAS, MARBLE_KEEPSAKES, MARBLE_SETS } from '../scenes/marble/layout.ts';
import { N02Panel } from '../ui/N02Panel.tsx';
import { autoSolveN02, createN02State, gradeN02Level, reduceN02, serializeN02, type N02Action, type N02LevelState } from './N02.runtime.ts';

const N02: LevelModule<N02LevelState, N02Action> = {
  id: 'N02',
  layout: 'stage',
  brief: {
    goal: '一刀切不开，就先把板子折一下。看看折它的四块模板有什么不同。',
    steps: ['点一块模板，把它垫进两层神经元中间，看板子怎么折', '推下面的滑杆，让滚珠滚到任意一头，至少到 4.5', '三张牌各说了一块模板的特点，挂到对的那块上面'],
    hints: [
      '黄线是模板的高低，红线是它的坡。坡是 0 的地方，后面学习时就推不动。',
      '什么都不垫，两层直的叠起来还是直的，四颗球一样高。',
      '0 到 1、慢慢变平的是 Sigmoid；处处没有坡的是阶跃；右边坡总是 1 的是 ReLU。',
    ],
    contrast: {
      course: '课件第 107 页给出 Sigmoid 的公式和曲线，把这类函数叫“激励函数”；教材里的神经元超过门限就输出 1，就是这里的阶跃。Tanh、ReLU 和“坡”（导数）是拓展。',
      here: '激活函数垫在两层中间，板子才会弯。四颗球的高度是两个神经元的答案相加，不垫就全是 3.00。',
    },
    takeaway: '激活函数让多层网络能弯起来。两头慢慢变平的函数，坡会接近 0；ReLU 右边的坡一直是 1。',
  },
  createInitialState: createN02State,
  reduce: reduceN02,
  grade: gradeN02Level,
  autoSolve: autoSolveN02,
  serializeDraft: serializeN02,
  stageKey: 'ai-marble',
  set: MARBLE_SETS[1],
  keepsakes: MARBLE_KEEPSAKES,
  Scene: MarbleScene,
  Panel: N02Panel,
  camera: MARBLE_CAMERAS[1],
  intro: [
    { position: [18.6, 4.6, 8.4], target: [22.9, 1.1, 0.8], durationMs: 2300, caption: '还是那四颗球。板子平着，横着一刀也分不开。' },
    { position: [24.4, 4.2, 6.4], target: [24.2, 2.1, -4], durationMs: 2300, caption: '四块铜模板就是四种激活函数。垫一块进去，板子会折。' },
  ],
};

export default N02;
