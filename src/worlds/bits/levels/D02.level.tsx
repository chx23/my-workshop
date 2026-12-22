import type { LevelModule } from '../../../platform/contracts.ts';
import { ByteLabScene } from '../scenes/bytelab/ByteLabScene.tsx';
import { BYTE_CAMERAS, BYTE_KEEPSAKES, BYTE_SETS } from '../scenes/bytelab/layout.ts';
import { D02Panel } from '../ui/D02Panel.tsx';
import { autoSolveD02, createD02State, gradeD02, reduceD02, serializeD02, type D02Action, type D02State } from './D02.runtime.ts';

const D02: LevelModule<D02State, D02Action> = {
  id: 'D02',
  layout: 'stage',
  brief: {
    goal: '先在四种编码里各找到 −5，再预测四道 4 位补码加法停在环上哪一格、有没有溢出。',
    steps: [
      '柱顶的数先盖着。按这种编码的规则推出 −5 是哪四位，点那根柱子，再按「揭晓」',
      '揭对了，整圈的数才掀开。看看这种编码的数在哪里断开',
      '加法题里，从第一个数出发沿环走第二个数那么多格，判断有没有跨过接缝',
      '按「走一遍」验证',
    ],
    hints: [
      '柱子的高度就是它代表的数，揭晓以后才看得到。补码环是一条往上走的坡，只有一处从 7 摔到 −8：那就是接缝。',
      '−5：原码是符号位加 101；反码把 +5 每位取反；补码再加 1；移码是 −5 + 8 = 3。加法：加正数顺时针走，加负数逆时针走。',
      '−5 依次是 1101、1010、1011、0011。−2 + −6 → 1000 不溢出；5 + 4 → 1001 溢出；6 + −3 → 0011 不溢出；−7 + −3 → 0110 溢出。',
    ],
    contrast: {
      course: '课件第 41–46 页依次讲原码、反码、补码、移码，并说明补码相加时丢掉最高位进位，同号相加结果变号就是溢出。',
      here: '同样 16 个位模式摆成一圈，换一种编码，柱子的高度就重新排一遍；溢出不再是一条规则，而是走过了那道接缝。',
    },
    takeaway: '补码把 2ⁿ 个位模式排成一个环：加法就是沿环走，只要不跨过最大正数和最小负数之间的接缝，结果就是对的。',
  },
  createInitialState: createD02State,
  reduce: reduceD02,
  grade: gradeD02,
  autoSolve: autoSolveD02,
  serializeDraft: serializeD02,
  stageKey: 'byte-lab',
  set: BYTE_SETS[1],
  keepsakes: BYTE_KEEPSAKES,
  Scene: ByteLabScene,
  Panel: D02Panel,
  camera: BYTE_CAMERAS[1],
  intro: [
    { position: [19, 3.6, 9.2], target: [22, 1.1, -1], durationMs: 2600, caption: '还是这排开关，这次只用右边 4 个。4 位只有 16 种位模式，按顺序围成一圈。' },
    { position: [26.4, 5.4, 6.2], target: [22, 0.9, -1.6], durationMs: 2600, caption: '每根柱子代表一个数，现在都盖着。先按规则推出 −5 是哪四位，再揭晓。柱子会升到各自的高度，断开的地方亮起红线。' },
  ],
};

export default D02;
