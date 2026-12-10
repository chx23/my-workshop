import type { LevelModule } from '../../../platform/contracts.ts';
import { RingScene } from '../scenes/RingScene.tsx';
import { D02Panel } from '../ui/D02Panel.tsx';
import { autoSolveD02, createD02State, gradeD02, reduceD02, serializeD02, type D02Action, type D02State } from './D02.runtime.ts';

const D02: LevelModule<D02State, D02Action> = {
  id: 'D02',
  layout: 'stage',
  brief: {
    goal: '先在四种编码里各找到 −5，再预测四道 4 位补码加法停在环上哪一格、有没有溢出。',
    steps: [
      '切换环上的读数方式，看同一个位模式在原码、反码、补码、移码里各是多少',
      '加法题里，从第一个数出发沿环走第二个数那么多格',
      '判断有没有跨过接缝，再按「走一遍看看」验证',
    ],
    hints: [
      '柱子的高度就是它代表的数。补码环是一条往上走的坡，只有一处从 7 摔到 −8：那就是接缝。',
      '−5：原码是符号位加 101；反码把 +5 每位取反；补码再加 1；移码是 −5 + 8 = 3。加法：加正数顺时针走，加负数逆时针走。',
      '−5 依次是 1101、1010、1011、0011。−2 + −6 → 1000 不溢出；5 + 4 → 1001 溢出；6 + −3 → 0011 不溢出；−7 + −3 → 0110 溢出。',
    ],
    contrast: {
      course: '课本用一张表列出 4 位原码、反码、补码、移码，并说明补码相加时丢掉最高位进位，同号相加结果变号就是溢出。',
      here: '同样 16 个位模式摆成一圈，换一种编码，柱子的高度就重新排一遍；溢出不再是一条规则，而是走过了那道接缝。',
    },
    takeaway: '补码把 2ⁿ 个位模式排成一个环：加法就是沿环走，只要不跨过最大正数和最小负数之间的接缝，结果就是对的。',
  },
  createInitialState: createD02State,
  reduce: reduceD02,
  grade: gradeD02,
  autoSolve: autoSolveD02,
  serializeDraft: serializeD02,
  Scene: RingScene,
  Panel: D02Panel,
  camera: { position: [3, 16.5, 16], target: [3, -2.8, 0.6] },
  intro: [
    { position: [0, 2.4, 9], target: [0, 1.2, 3], durationMs: 2400, caption: '4 位只有 16 种位模式。把它们按顺序围成一圈。' },
    { position: [6.5, 5, 4], target: [0, 1, 0], durationMs: 2600, caption: '柱子越高，代表的数越大。补码的坡在 7 和 −8 之间断开，那道红线就是接缝。' },
  ],
};

export default D02;
