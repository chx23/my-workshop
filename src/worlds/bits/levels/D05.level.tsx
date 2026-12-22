import type { LevelModule } from '../../../platform/contracts.ts';
import { DarkroomScene } from '../scenes/darkroom/DarkroomScene.tsx';
import { PICTURE_CAMERAS, PICTURE_KEEPSAKES, PICTURE_SETS } from '../scenes/darkroom/layout.ts';
import { D05Panel } from '../ui/D05Panel.tsx';
import { autoSolveD05, createD05State, gradeD05, reduceD05, serializeD05, type D05Action, type D05State } from './D05.runtime.ts';

const D05: LevelModule<D05State, D05Action> = {
  id: 'D05',
  layout: 'stage',
  brief: {
    goal: '合成两棵哈夫曼树：每次合并最轻的两组，让常见的符号拿到短编码；再给游程编码选一个最省的长度字段。',
    steps: ['把课件例子 A 50、B 30、C 15、D 5 合成一棵树', '用 ABRACADABRA 的字母个数再合一棵', '给 7 × 7 的图选长度字段，摇手柄把它卷起来'],
    hints: [
      '哈夫曼是贪心的：每一步只看当前最轻的两组，合并后的重量是两者之和，再放回去一起比。',
      '课件的规则是左 0 右 1。这台机器总把重的一组挂在左边，所以重的一边是 0；左右对调也对，码长不变。长度字段太短，长游程要拆成很多组；太长，每组都浪费位数。',
      '课件例子依次合并 D+C、再和 B、再和 A，得到 A=0 B=10 C=110 D=111。ABRACADABRA 共 23 位。游程编码 k = 4 或 5 都是 30 位。',
    ],
    contrast: {
      course: '课件第 57–58 页用一棵树演示：反复合并概率最小的两个结点，再从根往下读，左 0 右 1，没有一个编码是另一个的前缀。',
      here: '这一关给每个符号配一只砝码：把两组拖到一起，就挂到同一根横杆上，越重沉得越低。下面的看片台把同一段文字写两遍，长短一比就知道省了多少。',
    },
    takeaway: '哈夫曼编码让出现越多的符号编码越短，而且没有一个编码是另一个的前缀，所以能无歧义地解码。',
  },
  createInitialState: createD05State,
  reduce: reduceD05,
  grade: gradeD05,
  autoSolve: autoSolveD05,
  serializeDraft: serializeD05,
  stageKey: 'darkroom',
  set: PICTURE_SETS[1],
  keepsakes: PICTURE_KEEPSAKES,
  Scene: DarkroomScene,
  Panel: D05Panel,
  camera: PICTURE_CAMERAS[1],
  intro: [
    { position: [23.6, 5.7, 8.4], target: [25.1, 5, -1.2], durationMs: 2600, caption: '每只砝码是一个符号，出现得越多就越重。' },
    { position: [25.3, 6.8, 12.4], target: [25, 1.5, 2.4], durationMs: 2600, caption: '两组两组地合，最后合成一棵树。合得好不好，看下面的胶片有多长。' },
  ],
};

export default D05;
