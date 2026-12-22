import type { LevelModule } from '../../../platform/contracts.ts';
import type { ChapterRelic } from '../../../platform/contracts.ts';
import { formatDyadic } from '../engine/float8.ts';
import { ByteLabScene } from '../scenes/bytelab/ByteLabScene.tsx';
import { BYTE_CAMERAS, BYTE_KEEPSAKES, BYTE_SETS, CLOSING_CAMERA } from '../scenes/bytelab/layout.ts';
import { byteReadings } from '../scenes/bytelab/RulerMachine.tsx';
import { D03Panel } from '../ui/D03Panel.tsx';
import { autoSolveD03, createD03State, gradeD03, reduceD03, serializeD03, type D03Action, type D03State } from './D03.runtime.ts';

/** The byte left on the levers in the closing scene. */
function byteRelic(acts: readonly unknown[]): ChapterRelic | null {
  const last = acts[2] as D03State | undefined;
  if (!last) return null;
  const v = byteReadings(last.free);
  return { kind: 'byte', data: { pattern: last.free }, caption: `${last.free.toString(2).padStart(8, '0')}：无符号 ${v.unsigned}，补码 ${String(v.signed).replace('-', '−')}，浮点 ${formatDyadic(v.float)}` };
}

const D03: LevelModule<D03State, D03Action> = {
  id: 'D03',
  layout: 'stage',
  brief: {
    goal: '用 8 位浮点 S1E3M4 存两个数、读两个字节，再排出让 2 1/2 + 1/8 + 1/8 不丢精度的加法顺序。',
    steps: ['存数：写成二进制，从最左边的 1 开始抄进尾数，再算小数点要挪几位填阶码', '读数：尾数前面放小数点，按阶码挪小数点，最后看符号', '排序：看每一步的和能不能装进 4 位尾数'],
    hints: [
      '标尺上每一根刻度都是一个能存下的数。离 0 越远刻度越稀，夹在两根刻度之间的数存不下，只能退到靠近 0 的那一根。',
      '阶码用移码（excess-4）：写进去的数减 4 才是真正的阶。100 是 4，表示 0；101 表示 +1；011 表示 −1。1 1/8 = 1.001₂，尾数 1001，小数点右移 1 位；2 5/8 = 10.101₂，尾数只放得下 1010。',
      '1 1/8 → 0 101 1001；2 5/8 → 0 110 1010（误差 1/8）；1 011 1100 = −3/8；0 011 1001 = 9/32；先加两个 1/8，最后加 2 1/2。',
    ],
    contrast: {
      course: '课本用 01101011 = 2 3/4、1 1/8 → 01011001 讲编码，用 2 5/8 → 01101010 讲截断误差，再说明 2 1/2 + 1/8 + 1/8 的加法顺序会影响结果。',
      here: '同一套规则，但 129 个可表示的值全部立在标尺上：你能直接看到刻度在 0 附近挤成一片、到 7.5 附近稀到半格一根，截断就是退到最近的那一根。',
    },
    takeaway: '浮点数只能存下有限个点，离 0 越远越稀；放不下的位被截掉，所以加法要先加小的数。',
  },
  createInitialState: createD03State,
  reduce: reduceD03,
  grade: gradeD03,
  autoSolve: autoSolveD03,
  serializeDraft: serializeD03,
  stageKey: 'byte-lab',
  set: BYTE_SETS[2],
  keepsakes: BYTE_KEEPSAKES,
  closing: CLOSING_CAMERA,
  relic: byteRelic,
  Scene: ByteLabScene,
  Panel: D03Panel,
  camera: BYTE_CAMERAS[2],
  intro: [
    { position: [42.6, 2.6, 4.6], target: [44, 0.9, -1], durationMs: 2600, caption: '一个字节的浮点数只能存 129 个值。每个值是标尺上的一根刻度。' },
    { position: [49.6, 2.9, 3.8], target: [47.6, 0.9, -1], durationMs: 2400, caption: '离 0 越远，刻度越稀：4 到 7.5 之间相邻两根差 1/2。' },
  ],
};

export default D03;
