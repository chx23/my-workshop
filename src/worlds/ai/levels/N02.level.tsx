import type { LevelModule } from '../../../platform/contracts.ts';
import { N02Scene } from '../scenes/N02Scene.tsx';
import { N02Panel } from '../ui/N02Panel.tsx';
import type { N02State } from './neuralLevels.ts';
import { autoSolveN02, createN02State, gradeN02Level, reduceN02, serializeN02, type N02Action } from './N02.runtime.ts';

const N02: LevelModule<N02State, N02Action> = {
  id: 'N02',
  layout: 'stage',
  brief: {
    goal: '拖动探针比较四种激活函数和它们的导数，找出会饱和的、导数为 0 的、正半轴不饱和的。',
    steps: ['拖动探针，读每条带子上的数值和导数', '把探针拖到 |x| ≥ 4.5 的饱和区', '回答三个问题'],
    hints: [
      '每条粗带是函数值，旁边的红色细带是导数：导数贴着地面，梯度就传不过去。',
      '阶跃只有两级台阶，除了原点导数都是 0；Sigmoid 在两头变平，导数趋近 0。',
      '会饱和的是 Sigmoid，导数处处为 0 的是阶跃，正半轴导数恒为 1 的是 ReLU。',
    ],
    contrast: {
      course: '课本列出阶跃、Sigmoid 等激活函数的图像，说明它们给神经元引入非线性。',
      here: '四条函数并排立在空中，导数作为第二条带子紧贴着它们；探针扫过时能看到饱和区里导数几乎为 0。',
    },
    takeaway: '激活函数给网络非线性；训练靠导数传梯度，所以导数接近 0 的饱和区会让学习变慢，ReLU 在正半轴没有这个问题。',
  },
  createInitialState: createN02State,
  reduce: reduceN02,
  grade: gradeN02Level,
  autoSolve: autoSolveN02,
  serializeDraft: serializeN02,
  Scene: N02Scene,
  Panel: N02Panel,
  camera: { position: [-9.5, 5.5, 16], target: [-2.4, 0.6, 0] },
  intro: [
    { position: [-7, 2.5, 7], target: [-5.4, 3.8, 0], durationMs: 2200, caption: '四块板上是四种激活函数：输入 x 从左到右，高度是输出。' },
    { position: [-3, 3.5, 10], target: [-2.8, 1.6, 0], durationMs: 2200, caption: '每条旁边的红色细带是导数，训练时梯度就沿它传回去。' },
  ],
};

export default N02;
