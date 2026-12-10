import type { LevelModule } from '../../../platform/contracts.ts';
import { HuffmanScene } from '../scenes/HuffmanScene.tsx';
import { D05Panel } from '../ui/D05Panel.tsx';
import { autoSolveD05, createD05State, gradeD05, reduceD05, serializeD05, type D05Action, type D05State } from './D05.runtime.ts';

const D05: LevelModule<D05State, D05Action> = {
  id: 'D05',
  layout: 'stage',
  brief: {
    goal: '亲手种两棵哈夫曼树：每次合并最小的两棵，让常见的符号拿到短编码；再给游程编码选一个最省的长度字段。',
    steps: ['课本例子 A 50、B 30、C 15、D 5 合并成一棵树', '用 ABRACADABRA 的字母频率再种一棵', '给 7 × 7 的图选游程编码的长度位数'],
    hints: [
      '哈夫曼是贪心的：每一步只看当前最小的两棵，合并后的权重是两者之和，再放回森林里。',
      '课本的规则：重的子树放 0 这边，一样重时先出现的放 0。长度字段太短，长游程要拆成很多组；太长，每组都浪费位数。',
      '课本例子依次合并 D+C、再和 B、再和 A，得到 A=0 B=10 C=110 D=111。ABRACADABRA 共 23 位。游程编码 k = 4 或 5 都是 30 位。',
    ],
    contrast: {
      course: '课本用表格一步步写出合并过程，再从根往下读出每个符号的编码，并比较平均码长和定长编码。',
      here: '这一关让森林真的长在桌面上：点两棵子树，新的父节点从它们中间升起来，边上标着 0 和 1。',
    },
    takeaway: '哈夫曼编码让出现越多的符号编码越短，而且没有一个编码是另一个的前缀，所以能无歧义地解码。',
  },
  createInitialState: createD05State,
  reduce: reduceD05,
  grade: gradeD05,
  autoSolve: autoSolveD05,
  serializeDraft: serializeD05,
  Scene: HuffmanScene,
  Panel: D05Panel,
  camera: { position: [1.6, 6.5, 11.5], target: [1.6, 1.4, -0.4] },
  intro: [
    { position: [-3, 2.5, 6], target: [-1, 0.8, 0], durationMs: 2400, caption: '桌上是一片森林：每个方块是一个符号，大小表示它出现得多频繁。' },
    { position: [3, 5, 8], target: [0, 1.6, 0], durationMs: 2400, caption: '两两合并，最后长成一棵树。从根走到叶子的 0 和 1，就是这个符号的编码。' },
  ],
};

export default D05;
