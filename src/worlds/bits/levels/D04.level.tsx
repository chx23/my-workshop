import type { LevelModule } from '../../../platform/contracts.ts';
import { DarkroomScene } from '../scenes/darkroom/DarkroomScene.tsx';
import { PICTURE_CAMERAS, PICTURE_KEEPSAKES, PICTURE_SETS } from '../scenes/darkroom/layout.ts';
import { D04Panel } from '../ui/D04Panel.tsx';
import { autoSolveD04, createD04State, gradeD04, reduceD04, serializeD04, type D04Action, type D04State } from './D04.runtime.ts';

const D04: LevelModule<D04State, D04Action> = {
  id: 'D04',
  layout: 'stage',
  brief: {
    goal: '把字符、颜色和整张图片都换算成字节：K 的 ASCII、四个字符的 UTF-8 长度、一个像素的三个字节、一张图的大小。',
    steps: ['拨出 K 的 ASCII 字节，看铅字架挑中哪个字。再把最高位拨成 1，看还找不找得到字', '猜四个字符各占几个字节，再压下去核对', '用红、绿、蓝三盏灯把缺的像素调成指定颜色', '算出整张图要多少字节，拿去显影。也可以故意少给一半，看照片缺哪一块'],
    hints: [
      '字符先变成一个编号（码点），编号再变成字节。像素也一样：红、绿、蓝各一个字节。',
      'A = 65，K 是第 11 个字母。UTF-8 的分界线是 U+007F、U+07FF、U+FFFF。#RRGGBB 每两位十六进制是一个字节。',
      'K = 75 = 01001011；A、é、中、😀 依次 1、2、3、4 字节；#FFC000 = 255, 192, 0；640 × 480 × 3 = 921600。',
    ],
    contrast: {
      course: '课件写 ASCII 8 位、Unicode 16 位。ASCII 本来是 7 位，最高位补 0 凑成一个字节。UTF-8 是这里补的拓展：Unicode 给字编号，UTF-8 规定这个编号怎样存成 1 到 4 个字节。',
      here: '这一关把编码做成一台冲印机：字节的高位选行、低 4 位选列，铅字架就挑出那个字；三盏灯叠在一起，照出一个像素；给多少字节，相纸就显影多少行。',
    },
    takeaway: '文字和图像最后都是字节：字符先编号再编码，像素就是三个颜色字节，图片大小 = 像素数 × 每像素字节数。',
  },
  createInitialState: createD04State,
  reduce: reduceD04,
  grade: gradeD04,
  autoSolve: autoSolveD04,
  serializeDraft: serializeD04,
  stageKey: 'darkroom',
  set: PICTURE_SETS[0],
  keepsakes: PICTURE_KEEPSAKES,
  Scene: DarkroomScene,
  Panel: D04Panel,
  camera: PICTURE_CAMERAS[0],
  intro: [
    { position: [-3.6, 4.9, 4.6], target: [-3, 3.7, -3.3], durationMs: 2600, caption: '每个字符都有编号。把编号拨成一个字节，铅字架就挑出那个字。' },
    { position: [3.9, 4.7, 4], target: [5, 4, -3.3], durationMs: 2600, caption: '图也一样：一格一个像素，一个像素三个字节。这只小怪兽还缺一格。' },
  ],
};

export default D04;
