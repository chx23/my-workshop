import type { LevelModule } from '../../../platform/contracts.ts';
import { N05Scene } from '../scenes/N05Scene.tsx';
import { N05Panel } from '../ui/N05Panel.tsx';
import { autoSolveN05, createN05State, gradeN05Level, reduceN05, serializeN05, type N05Action, type N05LevelState } from './N05.runtime.ts';

const N05: LevelModule<N05LevelState, N05Action> = {
  id: 'N05',
  layout: 'stage',
  brief: {
    goal: '在词向量星空里找出离「CPU」和「注意力」最近的词，再看位置编码怎样把同一个词的两个位置分开。',
    steps: ['点星星，看金线连向哪几个最近的词', '在两组候选里各选一个最近的', '第二题打开位置编码，比较第 0 位和第 4 位'],
    hints: [
      '余弦相似度看两个向量的方向：越接近 1，意思越相近。',
      '同一类的词（硬件、软件、神经网络）在空间里聚成一团，颜色也一样。',
      '离「CPU」最近的是 ALU，离「注意力」最近的是 Transformer。',
    ],
    contrast: {
      course: '第 10 章第 25 页介绍大语言模型的发展。本关进一步观察模型如何表示词和位置。',
      here: '61 个词向量被压成三维星空：同类的词聚在一起；打开位置编码，同一个词在两个位置变成两颗分开的星。',
    },
    takeaway: '词向量把意思变成方向和距离；位置编码给每个位置加上不同的波，让模型知道词序。',
  },
  createInitialState: createN05State,
  reduce: reduceN05,
  grade: gradeN05Level,
  autoSolve: autoSolveN05,
  serializeDraft: serializeN05,
  Scene: N05Scene,
  Panel: N05Panel,
  camera: { position: [-3.4, 5.5, 15.5], target: [-3.4, 1.6, 0] },
  intro: [
    { position: [-10, 5, 6], target: [-2.6, 3, 0], durationMs: 2400, caption: '每颗星是一个词。它原本是 16 个数，这里压成三维。' },
    { position: [-2.6, 6, 14], target: [-2.6, 2.6, 0], durationMs: 2200, caption: '意思相近的词，方向也相近，于是聚在一起。' },
  ],
};

export default N05;
