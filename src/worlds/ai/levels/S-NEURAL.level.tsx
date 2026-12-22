import type { LevelModule } from '../../../platform/contracts.ts';
import { SandboxNeuralScene } from '../scenes/SandboxNeuralScene.tsx';
import { SandboxNeuralPanel } from '../ui/SandboxNeuralPanel.tsx';
import { createSandboxState, gradeSandbox, reduceSandbox, sandboxDemo, serializeSandbox, type SandboxAction, type SandboxState } from './S-NEURAL.runtime.ts';

const module: LevelModule<SandboxState, SandboxAction> = {
  id: 'S-NEURAL',
  layout: 'stage',
  brief: {
    goal: '自己调网络的结构和学习率训练一个小网络，或者换提示词和采样参数让迷你 GPT 写几个词。',
    steps: ['选数据、隐藏层神经元个数和激活函数（课件叫激励函数）', '调学习率，一段一段地训练，看曲面怎样弯过去', '切到迷你 GPT，换提示词和温度，多生成几次'],
    hints: [
      '异或用 2 个隐藏神经元有时会卡住，换一组初始权重或多加几个神经元试试。',
      '内外两圈要在中间鼓起一个包，神经元少了就围不起来。',
      '沙盒没有标准答案：训练一次网络，或者生成一个词，就算完成。',
    ],
    contrast: {
      course: '课件讲了神经元、激励函数和多层网络，没有让你亲手调参数。梯度下降和续写句子是拓展。',
      here: '这里的网络和迷你 GPT 都是真实计算的：曲面就是网络对每个位置的输出，柱子就是下一个词的概率。',
    },
    takeaway: '网络能学会什么，取决于结构够不够用、学习率合不合适，以及从哪组初始权重出发。',
  },
  createInitialState: createSandboxState,
  reduce: reduceSandbox,
  grade: gradeSandbox,
  autoSolve: sandboxDemo,
  serializeDraft: serializeSandbox,
  Scene: SandboxNeuralScene,
  Panel: SandboxNeuralPanel,
  camera: { position: [-3.4, 6, 20.6], target: [-3.2, 0.5, 0] },
};

export default module;
