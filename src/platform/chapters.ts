import { CATALOG, LESSON_BY_ID } from './catalog.ts';
import { isLessonUnlocked, type CompletionRecord, type LessonMeta, type UnifiedWorkspace, type WorldId } from './contracts.ts';

/**
 * A chapter (大关) is one continuous piece of play made of several acts (幕). An act is exactly one
 * of the 73 checkpoints: its id, grading rule, draft and saved record are untouched, so older saves
 * and links keep working. The table below is the only place that says which acts belong together.
 */
export interface ChapterStory {
  readonly title: string;
  readonly stepIds: readonly string[];
  /** What stays the same from the first act to the last. */
  readonly thread: string;
  /** The question the previous chapter left open. */
  readonly opens: string;
  /** The question this chapter cannot answer yet; the next one starts from it. */
  readonly leaves: string;
  /** What the player carries away. */
  readonly relic: string;
}

type Row = readonly [title: string, stepIds: string, thread: string, opens: string, leaves: string, relic: string];

const rows: readonly Row[] = [
  // ---- 比特之源
  ['同一个字节，三种读法', 'D01 D02 D03', '同一排开关从头用到尾，变的只是读它的机器。', '机器里只有开和关，怎么表示一个数？', '一个字节最多记住 256 种东西。一整张图怎么办？', '一个字节'],
  ['把一张图存下来', 'D04 D05 D06', '同一张像素图：先变成字节，再压缩，最后安排住处。', '一个字节最多记住 256 种东西。一整张图怎么办？', '数据都放好了。可是，谁来对它们做计算？', '一张压缩过的图'],
  // ---- 门电路工坊
  ['从一个与非门开始', 'L01 L02 L03', '从一种门开始，拼出别的门，再拼出选择器。', '数据都是 0 和 1。什么东西能对 0 和 1 做计算？', '门能做判断了。它能不能做加法？', '一盒自己封装的门'],
  ['让电路会算', 'L04 L05', '先搭加法器，再把同一台加法器改成减法器。', '门能做判断。它能不能做加法？', '算出来的结果一松手就没了。电路怎么记住它？', '一台加减法器'],
  ['让电路记住', 'L06 L07 L08 L09', '从记住一位，扩到四格存储器。', '算出来的结果一松手就没了，怎么记住它？', '会算也会记了。怎么拼成一台自己往下走的机器？', '一块四格存储器'],
  ['装出一台计算机', 'L10 L11 L12 L13 L14', '运算、取指、控制一块块搭好，和发给你的数据通路装成一台机器，最后让它跑程序。', '会算也会记了。怎么拼成一台自己往下走的机器？', '机器能跑了。它听的是一串什么样的数字？', '一颗自己的处理器'],
  // ---- 处理器核心
  ['读懂课本机器', 'V01 V02 V03 V04', '始终是同一台课本机器：翻译、逐拍跑、改位、修程序。', '机器听的是一串数字。这些数字是什么意思？', '一格只装 8 位，内存只有 256 格，很快就不够用了。', '一段会跑的机器码'],
  ['换一台 16 位机器', 'R01 R02 R03', '同一台 16 位机器：先取位，再比较，最后走完整个数组。', '想处理更大的数和更多的数据，要换一台什么样的机器？', '同样几行要写很多遍。能不能写一次，反复叫它？', '一段遍历数组的程序'],
  ['函数怎样调用自己', 'R04 R05', '同一座栈塔：先存返回地址，再存每一层的自己。', '写一次、反复叫它：叫完以后，怎么回到原来的地方？', '程序写好了，结果只在寄存器里。怎么让人看见？', '一座栈塔'],
  ['画出来，再画得更快', 'R06 R07 R08', '同一个画图程序：先点亮屏幕，再看它停在哪里、慢在哪里。', '怎么让人看见程序算出的结果？', '每条指令都要手写。能不能写一句人话，让机器自己翻译？', '一个画图程序'],
  // ---- 编译器
  ['一行公式变成指令', 'C01 C07', '同一个表达式：先看它长成的树，再自己写出让它长成树的规则。', '能不能写一句公式，让机器自己翻译成指令？', '公式会翻译了。“如果”和“重复”怎么翻译？', '一棵语法树'],
  ['写出会判断的程序', 'C02 C03', '循环和分支先用在一对数上，再用在一整组数上。', '“如果”和“重复”怎么翻译成跳转？', '程序越来越长，要拆成一个个函数。参数怎么送过去？', '一个排序程序'],
  ['函数、栈与画面', 'C04 C05 C06', '参数送进函数，函数叫自己，最后反复叫 pixel 画出图案。', '拆成函数以后，参数怎么送过去、怎么带回来？', '程序会写了。可是电脑刚通电时，内存（RAM）里什么也没有。', '一幅程序画出的图'],
  // ---- 操作系统
  ['从通电到第一个进程', 'O01 O02', '同一台机器：从按下电源，到第一个程序走完一生。', '刚通电时，内存（RAM）是空的。第一个程序从哪里来？', '想同时运行的程序不止一个，CPU 却只有一颗。', '一个进程'],
  ['分时间', 'O03 O04', '同一颗 CPU：先调每次给多久，再换给谁的规矩。', '一颗 CPU，怎么让好几个程序都往前走？', '轮流运行以后，两个程序同时改一个数会怎样？', '一张时间表'],
  ['抢资源', 'O05 O06 O07', '同一间合租屋：抢着买、排队取、互相等。', '两个程序同时改一个数，会出什么事？', '程序都安顿好了。数据越来越多，怎么找得到？', '一把锁'],
  // ---- 算法与数据结构
  ['同一批学生记录', 'A01 A02 A03 A05', '同一批记录：说清步骤、查找、排序，再把比较次数画成地形。', '数据越来越多，怎么用最少的步骤找到要的那一条？', '每次砍一半，剩下的还是同一个问题。能不能让它自己叫自己？', '一组比较次数'],
  ['递归与栈', 'A04 DS03', '先看调用怎样层层压栈，再亲手压栈、排队。', '自己叫自己的函数，怎么记得回到哪一层？', '东西存进内存，排成什么样子才好找、好改？', '一口栈井'],
  ['内存里怎么摆', 'DS01 DS02 DS04', '同一片内存：排成格子、串成链条、长成树。', '同样的数据，在内存里可以有几种摆法？', '内存断电就空了。存进文件以后怎么找？', '一棵存在数组里的树'],
  ['文件里怎么找', 'FS01 FS02', '两份记录先合并成一份，再分进桶里。', '记录存进文件以后，怎么合并、怎么一下找到？', '能很快找到已经存下的东西。没有存下的答案呢？', '一排哈希桶'],
  // ---- 智能计算
  ['从拼图到棋局', 'I01 I02 I03', '搜索树：先盲目地长，再有方向地长，最后靠抽样来长。', '答案没有存在任何地方，只能一步步试。怎么试得少一点？', '规则说得清的事，机器会搜。有些事一条直线分不开，怎么办？', '一棵搜索树'],
  ['从一个神经元到一张网', 'N01 N02 N03 N04', '同一道难题：一个神经元分不开，加一层能分开，再让它自己学会。', '有些事一条直线分不开，怎么办？能不能让机器自己学会？', '数能算。文字能不能也变成一串数来算？', '一张自己学会的网'],
  ['一句话怎样被续写', 'N05 N06 N07 N08', '一句话依次变成向量、互相看见、穿过一层层，长出下一个词。', '文字能不能也变成一串数来算？', '机器会的事越来越多。有没有它永远做不到的事？', '一句续写的话'],
  // ---- 计算理论
  ['什么能算', 'T01 T02 T03', '机器越来越简单，能算的却一样多，直到让它判断自己。', '有没有计算机永远做不到的事？', '有的事能算，却慢到等不起。这有用吗？', '一台纸带机'],
  ['算得太慢，也有用处', 'T04 T05', '都是因为慢：找路时是障碍，加密时是保护。', '有的事能算，却慢到等不起。这有用吗？', '回到第一个字节：它现在能保密了。', '一把公开的锁'],
];

export interface ChapterMeta extends LessonMeta {
  readonly stepIds: readonly string[];
  /** Null for sandboxes, which stand alone. */
  readonly story: ChapterStory | null;
}

const stories: ReadonlyMap<string, ChapterStory> = new Map(
  rows.map(([title, ids, thread, opens, leaves, relic]) => {
    const stepIds = ids.split(' ');
    return [stepIds[0], { title, stepIds, thread, opens, leaves, relic }];
  })
);

/** Chapters in play order inside each world, each followed by the world's sandbox. Ids are the first act's. */
export const chapters: readonly ChapterMeta[] = [
  ...[...stories.entries()].map(([id, story]) => ({ ...LESSON_BY_ID[id], title: story.title, stepIds: story.stepIds, story })),
  ...CATALOG.filter((l) => l.kind === 'sandbox').map((l) => ({ ...l, stepIds: [l.id], story: null })),
];

export const chapterByStep: Readonly<Record<string, ChapterMeta>> = Object.fromEntries(chapters.flatMap((c) => c.stepIds.map((id) => [id, c])));

export function chaptersOf(world: WorldId): readonly ChapterMeta[] {
  return chapters.filter((c) => c.world === world);
}

type Records = UnifiedWorkspace['completions'];

/** Every act passed by the player, not by a demonstration. */
export function earned(records: Records, chapter: ChapterMeta): boolean {
  return chapter.stepIds.every((id) => records[id]?.origin === 'user');
}

export function chapterProgress(ws: UnifiedWorkspace, world?: WorldId) {
  const items = chapters.filter((c) => c.story && (!world || c.world === world));
  const completed = items.filter((c) => earned(ws.completions, c)).length;
  return { total: items.length, completed, percent: Math.round((100 * completed) / items.length) };
}

/** One record per chapter for the maps: present once every act is done, `user` only if all are the player's own. */
export function chapterRecords(ws: UnifiedWorkspace): Record<string, CompletionRecord> {
  const out: Record<string, CompletionRecord> = {};
  for (const c of chapters) {
    const records = c.stepIds.map((id) => ws.completions[id]);
    if (records.some((r) => !r)) continue;
    out[c.id] = records.find((r) => r.origin !== 'user') ?? records[records.length - 1];
  }
  return out;
}

/** The act to open: the first unfinished one, then the first the player only watched, then the first. */
export function continueAt(chapter: ChapterMeta, ws: UnifiedWorkspace): string {
  const open = chapter.stepIds.filter((id) => isLessonUnlocked(LESSON_BY_ID[id], ws.completions, ws.unlockMode));
  return open.find((id) => !ws.completions[id]) ?? open.find((id) => ws.completions[id].origin !== 'user') ?? open[0] ?? chapter.id;
}

/** The chapter to resume in a world: the first one not finished whose next act is open. */
export function resumeChapter(world: WorldId, ws: UnifiedWorkspace): ChapterMeta {
  const own = chaptersOf(world).filter((c) => c.story);
  return own.find((c) => c.stepIds.some((id) => !ws.completions[id] && isLessonUnlocked(LESSON_BY_ID[id], ws.completions, ws.unlockMode))) ?? own[0];
}
