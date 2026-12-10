/**
 * Cross-world links: the same idea seen from two worlds. Each edge is undirected; the level
 * side panel lists every lesson linked to the current one, with the shared idea in plain words.
 */
export interface CrossLink {
  readonly a: string;
  readonly b: string;
  /** What the two lessons share, readable from either side. */
  readonly idea: string;
}

export const CROSS_LINKS: readonly CrossLink[] = [
  { a: 'D02', b: 'L05', idea: '补码溢出：一边在圆环上看跨过接缝，一边用门电路算出 V 标志' },
  { a: 'D05', b: 'DS04', idea: '哈夫曼编码就是二叉树上从根到叶的路径' },
  { a: 'D06', b: 'R08', idea: '存储层次里的 Cache，放到真实程序的访存序列上看命中率' },
  { a: 'L02', b: 'N01', idea: '单个神经元能做与、或、与非，唯独做不了异或' },
  { a: 'L08', b: 'R07', idea: '同一个时钟沿一起更新，扩展开就是五级流水线' },
  { a: 'L11', b: 'O01', idea: '上电后 PC 指向 ROM，第一条指令就是引导程序' },
  { a: 'L12', b: 'T01', idea: '控制器和图灵机的状态表一样：读入、写出、换状态' },
  { a: 'L13', b: 'V01', idea: '门级拼出的 CPU 与课本机器，走的是同一套取指、译码、执行' },
  { a: 'R03', b: 'DS01', idea: '基址加偏移寻址，正是数组的地址公式' },
  { a: 'R05', b: 'C05', idea: '递归的栈帧：一边手写汇编，一边看编译器生成' },
  { a: 'R05', b: 'A04', idea: '递归的栈帧：一边看机器栈，一边追踪打印顺序' },
  { a: 'C05', b: 'A04', idea: '同一种递归，一边看编译出的调用栈，一边预测输出' },
  { a: 'C06', b: 'R06', idea: '编译出的代码写的正是 0xF00 起的显存' },
  { a: 'C03', b: 'A03', idea: '同一个插入排序：一边看算法步骤，一边看编译后的间接访存' },
  { a: 'A02', b: 'I01', idea: '都是搜索：有序表里每次砍一半，状态空间里一层层展开' },
  { a: 'A05', b: 'T04', idea: '指数增长的地形，在旅行商的路线数上真正爆炸' },
];

/** Lessons linked to `lessonId`, each with the shared idea. */
export function linksFor(lessonId: string): readonly { readonly id: string; readonly idea: string }[] {
  return CROSS_LINKS.flatMap((l) => (l.a === lessonId ? [{ id: l.b, idea: l.idea }] : l.b === lessonId ? [{ id: l.a, idea: l.idea }] : []));
}
