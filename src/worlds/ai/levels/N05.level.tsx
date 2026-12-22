import type { LevelModule } from '../../../platform/contracts.ts';
import { TowerScene } from '../scenes/tower/TowerScene.tsx';
import { TOWER_CAMERAS, TOWER_KEEPSAKES, TOWER_SETS } from '../scenes/tower/layout.ts';
import { N05Panel } from '../ui/N05Panel.tsx';
import { autoSolveN05, createN05State, gradeN05Level, reduceN05, serializeN05, type N05Action, type N05LevelState } from './N05.runtime.ts';

const N05: LevelModule<N05LevelState, N05Action> = {
  id: 'N05',
  layout: 'stage',
  brief: {
    goal: '机器不认字，只认数。每个词是一串数，意思近的词，数也像。',
    steps: ['点一颗珠子，转一转底盘，看谁和它挨着', '先猜四个词里谁离「CPU」、「注意力」最近，再看量出来的数', '翻到第二张牌，扳下「加上位置」，比一比同一个词坐两个座位'],
    hints: [
      '每个词有 16 个数，这里压成三个方向才画得出来，所以挨得近只是大致准，量出来的数才算。',
      '同一类词会聚成一团：硬件、软件、神经网络、连接用的词各有颜色。',
      '选「ALU」和「Transformer」；再打开位置，按比一比。',
    ],
    contrast: {
      course: '课件没有讲词向量，第 25 页只列了 DeepSeek 几个版本的发布。这一关是拓展：先把词变成一串数，再加上位置。',
      here: '61 个词的珠子按各自的 16 个数摆放。这些数按词的类别排过，好让你看清；真的大模型是从大量文章里自己学出来的。右边两排针是同一个词坐两个座位时的 16 个数。',
    },
    takeaway: '词变成一串数，像不像就能算出来。加上位置，同一个词坐在不同座位也分得开。',
  },
  createInitialState: createN05State,
  reduce: reduceN05,
  grade: gradeN05Level,
  autoSolve: autoSolveN05,
  serializeDraft: serializeN05,
  stageKey: 'ai-tower',
  set: TOWER_SETS[0],
  keepsakes: TOWER_KEEPSAKES,
  Scene: TowerScene,
  Panel: N05Panel,
  camera: TOWER_CAMERAS[0],
  intro: [
    { position: [1.5, 2.9, 3.8], target: [1.75, 1.55, -3.3], durationMs: 2300, caption: '上一关的网只认得 0 和 1。要让它读句子，得先把词也变成数。' },
    { position: [3.4, 3.2, 12.6], target: [5.0, 0.7, 5.2], durationMs: 2300, caption: '这句话要接着往下写。每个词都换成一串数，才能算。' },
    { position: [-6.6, 4.6, 10.4], target: [-3.2, 2.6, 0.2], durationMs: 2400, caption: '每颗珠子是一个词。意思近的，挂得也近。' },
  ],
};

export default N05;
