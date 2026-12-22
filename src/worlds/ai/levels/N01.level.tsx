import type { LevelModule } from '../../../platform/contracts.ts';
import { MarbleScene } from '../scenes/marble/MarbleScene.tsx';
import { MARBLE_CAMERAS, MARBLE_KEEPSAKES, MARBLE_SETS } from '../scenes/marble/layout.ts';
import { N01Panel } from '../ui/N01Panel.tsx';
import { autoSolveN01, createN01State, gradeN01Level, reduceN01, serializeN01, type N01Action, type N01LevelState } from './N01.runtime.ts';

const N01: LevelModule<N01LevelState, N01Action> = {
  id: 'N01',
  layout: 'stage',
  brief: {
    goal: '用一块玻璃把金球和蓝球分开。与、或、与非都做得到，异或试试看。',
    steps: ['挑一张牌，推玻璃平移，拽红球转向，让金球都在亮的一侧', '看每颗球前的 z：大于 0 就答 1，灯圈变红说明答错了', '到异或那张牌，先猜最多能分对几颗，再让机器把所有摆法试一遍'],
    hints: [
      '三个旋钮和玻璃是一回事：w₁、w₂ 定朝向，偏置 b 定前后。',
      '与要两个都亮才答 1，玻璃靠近右上角那颗球；或只要一个亮，玻璃退到左下角。',
      '与：1、1、−1.5。或：1、1、−0.5。与非：−1、−1、1.5。异或的两颗金球在对角上，猜 3。',
    ],
    contrast: {
      course: '课件用 M-P 神经元的加权求和与阈值实现逻辑门，并指出单个神经元表示不了异或。',
      here: '一个神经元就是一块直的玻璃：权重是它的朝向，偏置是它的位置。异或分不开，因为直的玻璃绕不过对角。“总和超过阈值”和“总和加上偏置大于 0”是一回事，偏置就是阈值取负。',
    },
    takeaway: '一个神经元只会切一刀，而且是直的。异或的四颗球，一刀切不开。',
  },
  createInitialState: createN01State,
  reduce: reduceN01,
  grade: gradeN01Level,
  autoSolve: autoSolveN01,
  serializeDraft: serializeN01,
  stageKey: 'ai-marble',
  set: MARBLE_SETS[0],
  keepsakes: MARBLE_KEEPSAKES,
  Scene: MarbleScene,
  Panel: N01Panel,
  camera: MARBLE_CAMERAS[0],
  intro: [
    { position: [-5.4, 3.3, 4.4], target: [-7.0, 1.75, -3.5], durationMs: 2300, caption: '上一关的搜索树，规则全是人写好的。这一关换个办法：给它几个数，拧到答对为止。' },
    { position: [-3.4, 3.4, 8.2], target: [-0.4, 0.7, 0.6], durationMs: 2300, caption: '四颗球是两个开关的四种开法。金球该答 1，蓝球该答 0。' },
    { position: [3.6, 5.6, 9.6], target: [0.2, 0.7, 0.4], durationMs: 2300, caption: '一个神经元就是一块玻璃：亮的那侧都答 1。抓住它试试。' },
  ],
};

export default N01;
