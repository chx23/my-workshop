import type { ChapterRelic, LevelModule } from '../../../platform/contracts.ts';
import { rleEncode } from '../engine/compression.ts';
import { STORAGE_BY_ID } from '../engine/storage.ts';
import { DarkroomScene } from '../scenes/darkroom/DarkroomScene.tsx';
import { CLOSING_CAMERA, PICTURE_CAMERAS, PICTURE_KEEPSAKES, PICTURE_SETS } from '../scenes/darkroom/layout.ts';
import { D06Panel } from '../ui/D06Panel.tsx';
import { createD05State, packingBits, type D05State } from './D05.runtime.ts';
import { autoSolveD06, createD06State, gradeD06, reduceD06, serializeD06, type D06Action, type D06State } from './D06.runtime.ts';

/** The picture as the player left it, packed with the field they chose on the sorting table. */
export function pictureRelic(acts: readonly unknown[]): ChapterRelic | null {
  const last = acts[2] as D06State | undefined;
  if (!last) return null;
  const { totalBits } = rleEncode(last.pixels, packingBits((acts[1] as D05State | undefined) ?? createD05State()));
  const raw = last.pixels.length;
  const size = Math.sqrt(raw);
  const change = totalBits < raw ? `压缩后只要 ${totalBits} 位` : totalBits === raw ? '压缩后一样长' : `压缩后反而要 ${totalBits} 位`;
  return { kind: 'image', data: { size, pixels: last.pixels, rawBits: raw, packedBits: totalBits }, caption: `${size} × ${size} 的图，原来 ${raw} 位，${change}，住在${STORAGE_BY_ID[last.home].name}` };
}

const D06: LevelModule<D06State, D06Action> = {
  id: 'D06',
  layout: 'stage',
  brief: {
    goal: '上一幕卷好的那张图，要住进哪一层？先给五种存储排好楼层，再找出缓存至少要多高的命中率，平均才够快。',
    steps: ['左边挂着那张图，它的胶卷盒先放在固态盘这一层', '拖动楼层换位置，把最快的放到最上面，再逐层计时，看取这张图要等多久', '拓展：常用的数据在缓存里留一份副本。选一个命中率，送出 100 次访问，找到平均不超过 8 ns 的最低值'],
    hints: [
      '越靠近 CPU 越快、越小、越贵。按一下逐层计时，从上到下应该越来越慢。',
      '要的数在缓存里叫命中，命中率 h 就是 100 次里命中的比例。平均时间 = h × 4 + (1 − h) × 80。让它 ≤ 8，解出 h 的下限，再取整到百分数。',
      '从上到下：寄存器、高速缓存、主存、固态盘、机械硬盘。80 − 76h ≤ 8，h ≥ 72 / 76 ≈ 94.7%，所以是 95%。',
    ],
    contrast: {
      course: '课件第 2 章第 42 页列出寄存器、缓存、主存、大容量存储：越急用的数据放得越近，缓存里是主存当前要用那部分的副本。命中率和平均时间的算法是这里补的拓展。',
      here: '这一关把它们盖成一座剖开的楼：楼层越宽，装得越多（按对数画）。100 次访问真的一次接一次送出去，花掉的时间一段段接成一条，平均值是量出来的。',
    },
    takeaway: '没有一种存储又快又大又便宜，所以计算机分层存储；缓存只有命中率很高时，才能让整体接近缓存的速度。',
  },
  createInitialState: createD06State,
  reduce: reduceD06,
  grade: gradeD06,
  autoSolve: autoSolveD06,
  serializeDraft: serializeD06,
  stageKey: 'darkroom',
  set: PICTURE_SETS[2],
  keepsakes: PICTURE_KEEPSAKES,
  closing: CLOSING_CAMERA,
  relic: pictureRelic,
  Scene: DarkroomScene,
  Panel: D06Panel,
  camera: PICTURE_CAMERAS[2],
  intro: [
    { position: [46.6, 6.4, 10.2], target: [47.8, 4.5, -1.5], durationMs: 2600, caption: '卷好的图要找地方住。楼顶挨着 CPU，哪种存储该在顶层，哪种该在底层？' },
    { position: [52.6, 5.4, 7.6], target: [54.6, 4.4, -1.2], durationMs: 2600, caption: '要是寄存器只要 1 秒，别的楼层要等多久？先猜，再派人去计时。' },
  ],
};

export default D06;
