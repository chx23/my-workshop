import type { WorldMeta } from '../../platform/contracts.ts';
import { buildLessons } from '../../platform/lessonHelpers.ts';

export const AI_WORLD: WorldMeta = {
  id: 'ai',
  order: 7,
  title: '智能计算',
  pitch: '从搜索树到神经元，再到一个真正能生成文字的小型 GPT。',
  chapterRefs: '第 10 章 人工智能',
  accentVar: '--w-ai',
  prerequisiteWorlds: ['algo'],
  mapSlot: [0, 9, 12, 3],
};

export const AI_LESSONS = buildLessons(
  'ai',
  ['A02'],
  [
    ['I01', '八数码与状态空间', '宽度优先和深度优先，搜索树怎样展开', 'Ch10 p78–84，作业 8 题 1', { flagship: true }],
    ['I02', '启发式搜索', '用曼哈顿距离给状态打分，少走冤枉路', 'Ch10 p68–74，作业 8 题 2'],
    ['I03', '博弈树与蒙特卡洛', '井字棋上的选择、扩展、模拟、回传', 'Ch10 p112–113'],
    ['N01', 'M-P 神经元', '调权重和阈值实现与门、或门，再看为什么异或做不到', 'Ch10 p104–106，Ch1 p13'],
    ['N02', '激活函数', '阶跃、Sigmoid、Tanh、ReLU 的形状和导数', 'Ch10 p106–107'],
    ['N03', '多层感知机', '加一层隐藏层，决策边界就能弯曲', 'Ch10 p105, 108'],
    ['N04', '梯度下降', '小球沿损失曲面滚向谷底：学习率决定步子大小', '拓展 · Ch10 p105–106, 111', { flagship: true, extension: true }],
    ['N05', '词向量与位置', '比较词向量的距离，再观察位置编码', '拓展 · Ch10 p25 大模型背景', { extension: true }],
    ['N06', '自注意力', '每个词看向其他词：Q、K、V 与因果遮罩', '拓展 · Ch10 p25 大模型背景', { extension: true }],
    ['N07', 'Transformer 层', '层归一化、多头注意力、前馈网络和残差连接', '拓展 · Ch10 p108 多层网络', { extension: true }],
    ['N08', '迷你 GPT', '运行一个 2 层 Transformer，调温度和 Top-K 生成文字', '拓展 · Ch10 p25 大模型背景', { flagship: true, extension: true }],
  ],
  ['S-NEURAL', '神经网络沙盒', '自由调网络结构、学习率与采样参数']
);
