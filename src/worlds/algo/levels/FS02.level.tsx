import type { IntroShot, LevelModule } from '../../../platform/contracts.ts';
import { SortingScene } from '../scenes/sorting/SortingScene.tsx';
import { SORTING_CAMERAS, SORTING_CLOSING, SORTING_KEEPSAKES, SORTING_SETS } from '../scenes/sorting/layout.ts';
import { HashPanel } from '../ui/HashPanel.tsx';
import { bucketsRelic } from './relics.ts';
import { createHashState, gradeHash, hashDemo, reduceHash, serializeHashDraft, type HashAction, type HashState } from './hashRuntime.ts';

const INTRO: readonly IntroShot[] = [
  { position: [-26.8, 6.7, 4.9], target: [-26.1, 0.9, -1.4], durationMs: 2600, caption: '一圈桶，从 0 号数起。记录号除以桶数，余几就进几号桶：不用找，一算就知道。' },
  { position: [-31.6, 3.6, 5.4], target: [-33.4, 1.8, -1.6], durationMs: 2300, caption: '左边等着另外十二条记录，刚合并好的那份最后才倒。会不会有两条进同一个桶？' },
];

const module: LevelModule<HashState, HashAction> = {
  id: 'FS02',
  brief: {
    goal: '用除法取余数，把另外十二条记录投进 40 个桶，再换成 41 个桶。先猜会撞几次（两条进同一个桶，叫冲突），再看桶满了以后找起来有多慢。刚合并好的那份，最后才倒进来。',
    steps: ['猜 40 个桶会撞几次，盖章，再把记录一条条投进桶', '换成 41 个桶：54 进几号？又会撞几次？再投一遍', '点桶里的一条，看找到它要翻几条', '把桶数拨成 5，或者再放一百多条，看它怎样变慢', '估一估：前 8 条都不撞的机会有多大'],
    hints: [
      '桶号就是余数。注意这些关键字大多是 5 的倍数。',
      '40 是 5 的倍数，所以 5 的倍数除以 40 的余数也都是 5 的倍数，只能落进 8 个桶；质数 41 没有这个问题。',
      '40 个桶 3 次，54 → 13，41 个桶 1 次，概率约 0.482。',
    ],
    contrast: {
      course: '课件第 8 章：除余法分 40 个桶时 14、54、94 都进 14 号桶，5 的倍数会扎堆；改用质数 41 个桶更均匀；41 个桶放 8 条记录不冲突的概率只有 0.482。',
      here: '指针真的一格格数到余数那里。40 个桶时 5 的倍数排成一把梳子，41 个桶时散开；桶数拨成 5，九条全挤进一个桶。',
    },
    takeaway: '除余法的桶数最好取质数；即使哈希很均匀，记录不多时冲突也很可能发生，所以必须准备好处理冲突。',
  },
  layout: 'stage',
  createInitialState: createHashState,
  reduce: reduceHash,
  grade: gradeHash,
  autoSolve: hashDemo,
  serializeDraft: serializeHashDraft,
  stageKey: 'archive-sorting',
  set: SORTING_SETS[1],
  keepsakes: SORTING_KEEPSAKES,
  relic: bucketsRelic,
  closing: SORTING_CLOSING,
  Scene: SortingScene,
  Panel: HashPanel,
  intro: INTRO,
  camera: SORTING_CAMERAS[1],
};

export default module;
