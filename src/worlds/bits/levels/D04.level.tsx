import type { LevelModule } from '../../../platform/contracts.ts';
import { TextPixelScene } from '../scenes/TextPixelScene.tsx';
import { D04Panel } from '../ui/D04Panel.tsx';
import { autoSolveD04, createD04State, gradeD04, reduceD04, serializeD04, type D04Action, type D04State } from './D04.runtime.ts';

const D04: LevelModule<D04State, D04Action> = {
  id: 'D04',
  layout: 'stage',
  brief: {
    goal: '把字符、颜色和整张图片都换算成字节：K 的 ASCII、四个字符的 UTF-8 长度、一个像素的三个字节、一张图的大小。',
    steps: ['拨出 K 的 ASCII 字节', '按码点大小给四个字符选 UTF-8 字节数', '把缺的像素调成指定颜色', '算出整张图片不压缩时的字节数'],
    hints: [
      '字符先变成一个编号（码点），编号再变成字节。像素也一样：红、绿、蓝各一个字节。',
      'A = 65，K 是第 11 个字母。UTF-8 的分界线是 U+007F、U+07FF、U+FFFF。#RRGGBB 每两位十六进制是一个字节。',
      'K = 75 = 01001011；A、é、中、😀 依次 1、2、3、4 字节；#FFC000 = 255, 192, 0；640 × 480 × 3 = 921600。',
    ],
    contrast: {
      course: '课本介绍 ASCII 用 7 位编码字符、Unicode 统一编号全世界的文字，图像用像素位图表示，RGB 每个分量一个字节。',
      here: '这一关把字节摆成实物：每个字符头顶堆着它需要的字节块，每个像素下面立着红、绿、蓝三根柱子。',
    },
    takeaway: '文字和图像最后都是字节：字符先编号再编码，像素就是三个颜色字节，图片大小 = 像素数 × 每像素字节数。',
  },
  createInitialState: createD04State,
  reduce: reduceD04,
  grade: gradeD04,
  autoSolve: autoSolveD04,
  serializeDraft: serializeD04,
  Scene: TextPixelScene,
  Panel: D04Panel,
  camera: { position: [0.3, 7.4, 14.2], target: [0.3, 0.5, -0.6] },
  intro: [
    { position: [-5, 2.2, 4.5], target: [-3.5, 0.6, 0.4], durationMs: 2400, caption: '左边是一排字符。每个字符头顶堆着它要占的字节。' },
    { position: [4.5, 3.4, 2.2], target: [3.3, 0.4, -0.8], durationMs: 2400, caption: '右边是一张 8 × 8 的小图：每个像素下面立着红、绿、蓝三根柱子。' },
  ],
};

export default D04;
