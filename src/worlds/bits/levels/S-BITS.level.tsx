import type { LevelModule } from '../../../platform/contracts.ts';
import { SandboxScene } from '../scenes/SandboxScene.tsx';
import { SBitsPanel } from '../ui/SBitsPanel.tsx';
import { createSBitsState, gradeSBits, reduceSBits, serializeSBits, type SBitsAction, type SBitsState } from './SBITS.runtime.ts';

const SBITS: LevelModule<SBitsState, SBitsAction> = {
  id: 'S-BITS',
  layout: 'stage',
  brief: {
    goal: '随便拨开关、输数字、打字，看同一串位在不同编码下表示什么，任意一个数又会被存成什么。',
    steps: ['整数：拨开关或点圆环上的柱子，对照五种编码', '浮点：拨 8 个位，或者直接输入一个数看它怎么被截断', '文字：打几个字，看每个字符占几个字节'],
    hints: [
      '同一串位，换一种编码读，值就变了。圆环上柱子的高低就是这一种编码下的值。',
      '把位数从 4 改成 8，补码的范围从 −8 到 7 变成 −128 到 127。移码的范围也一样，它的偏置从 8 变成 128。',
      '浮点框里试试 0.1、2.7、100、−3/8：哪些能精确存下，哪些被截断或溢出？',
    ],
    takeaway: '比特本身没有意义，意义来自我们约定的编码方式。',
  },
  createInitialState: createSBitsState,
  reduce: reduceSBits,
  grade: gradeSBits,
  autoSolve: () => [],
  serializeDraft: serializeSBits,
  Scene: SandboxScene,
  Panel: SBitsPanel,
  camera: { position: [1.6, 9.5, 13], target: [1.6, -0.9, -0.8] },
};

export default SBITS;
