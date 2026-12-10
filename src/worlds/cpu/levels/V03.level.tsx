import type { LevelModule, TimedAction } from '../../../platform/contracts.ts';
import { BitScene } from '../scenes/BitScene.tsx';
import { V03Panel } from '../ui/V03Panel.tsx';
import { createV03State, gradeV03, reduceV03, serializeV03, type V03Action, type V03State } from './v03Runtime.ts';

function demo(): TimedAction<V03Action>[] {
  const s: TimedAction<V03Action>[] = [];
  const add = (action: V03Action, delayMs: number, caption: string) => s.push({ action, delayMs, caption });
  add({ type: 'select', index: 0 }, 400, '第 1 题：只留低 4 位。AND 的规则是“两位都是 1 才得 1”。');
  add({ type: 'op', op: 'AND' }, 800, '选 AND：掩码里是 0 的位一定被清零，是 1 的位原样保留。');
  add({ type: 'mask', value: 0 }, 300, '从全 0 的掩码开始。');
  for (const bit of [0, 1, 2, 3]) add({ type: 'toggleBit', bit }, 550, `把掩码第 ${bit} 位设成 1。`);
  add({ type: 'sample', index: 1 }, 1100, '换一个输入看看：低 4 位照样保留，高 4 位照样清零。掩码 0000 1111。');
  add({ type: 'select', index: 1 }, 1200, '第 2 题：最高位置 1。OR 的规则是“有一个 1 就得 1”。');
  add({ type: 'op', op: 'OR' }, 800, '选 OR，掩码只在第 7 位放 1：这一位被强制成 1，其余位不变。');
  add({ type: 'mask', value: 0x80 }, 900, '掩码 1000 0000。');
  add({ type: 'select', index: 2 }, 1200, '第 3 题：全部取反。XOR 的规则是“两位不同才得 1”，和 1 异或就是取反。');
  add({ type: 'op', op: 'XOR' }, 800, '选 XOR。');
  add({ type: 'mask', value: 0xff }, 900, '掩码全 1：1111 1111，每一位都被翻过来。');
  add({ type: 'select', index: 3 }, 1200, '第 4 题：循环右移 3 位，课本的 A 号指令。');
  add({ type: 'op', op: 'ROT' }, 800, '选循环右移。');
  add({ type: 'rot', n: 3 }, 1000, '右移 3 位：从右边掉出去的 000 回到最左边，1011 0000 变成 0001 0110。');
  add({ type: 'select', index: 4 }, 1200, '第 5 题：交换高低 4 位。');
  add({ type: 'op', op: 'ROT' }, 700, '还是循环右移。');
  add({ type: 'rot', n: 4 }, 1000, '右移 4 位，正好是半个字节，高低两半互换。');
  add({ type: 'select', index: 5 }, 1200, '第 6 题：只翻转最低 2 位。');
  add({ type: 'op', op: 'XOR' }, 700, 'XOR：掩码是 1 的位翻转，是 0 的位不变。');
  add({ type: 'mask', value: 0x03 }, 1000, '掩码 0000 0011。六题全部对 256 种输入成立。');
  return s;
}

const V03: LevelModule<V03State, V03Action> = {
  id: 'V03',
  brief: {
    goal: '为六个改位目标各选一种运算和掩码（或移位位数），让它对所有 256 种输入都成立。',
    steps: ['选一个目标，想清楚哪些位要清零、置 1、翻转或挪位置', '选 AND / OR / XOR 并点出掩码的 8 位，或选循环右移和位数', '看下方三行方块：结果和目标不一样的位会变红', '六题都显示 256 种输入全对后提交'],
    hints: [
      '三种掩码各管一件事：AND 用 0 清零、OR 用 1 置位、XOR 用 1 翻转。挪动位置只能靠循环移位。',
      '“只留”用 AND，掩码在要留的位上放 1；“置 1”用 OR，掩码在那一位放 1；“取反”“翻转”用 XOR。',
      '答案：AND 0000 1111、OR 1000 0000、XOR 1111 1111、循环右移 3、循环右移 4、XOR 0000 0011。',
    ],
    contrast: {
      course: '课本 2.4 节讲掩码：AND 清零、OR 置位、XOR 求反，A 号指令做循环右移；考试常问“提取低 4 位用什么掩码”。',
      here: '你的选择会被翻译成三条真正的 V8 指令，引擎把 0000 0000 到 1111 1111 全部 256 种输入都跑一遍，只对演示那个数成立不算数。',
    },
    takeaway: 'AND 留、OR 置、XOR 翻，循环移位换位置：掩码让一条指令只动你想动的那几位。',
  },
  layout: 'stage',
  createInitialState: createV03State,
  reduce: reduceV03,
  grade: gradeV03,
  autoSolve: demo,
  serializeDraft: serializeV03,
  Scene: BitScene,
  Panel: V03Panel,
  camera: { position: [1.95, 2.6, 11.2], target: [1.95, 1.55, 0] },
  intro: [
    { position: [-4, 5.5, 6], target: [0, 2.4, 0], durationMs: 2400, caption: '一个字节就是 8 个开关。上面一排是输入，中间是掩码，下面是结果。' },
    { position: [1.95, 2.6, 11.2], target: [1.95, 1.55, 0], durationMs: 2000, caption: '最下面半透明的一排是目标，结果和它不一样的位会变红。' },
  ],
};

export default V03;
