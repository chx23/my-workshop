import type { IntroShot, LevelModule } from '../../../platform/contracts.ts';
import { MemoryScene } from '../scenes/MemoryScene.tsx';
import { ListPanel } from '../ui/ListPanel.tsx';
import { createListState, gradeList, listDemo, reduceList, serializeListDraft, type ListAction, type ListState } from './listRuntime.ts';

const INTRO: readonly IntroShot[] = [
  { position: [0, 9, 3], target: [0, 0, 0], durationMs: 2400, caption: '32 个内存单元。名字东一个西一个，散落在各处。' },
  { position: [-4, 3.5, 7], target: [-1, 0.3, 0], durationMs: 2400, caption: '把它们串成一条链的，是每个名字旁边那个存着地址的指针单元。' },
];

const module: LevelModule<ListState, ListAction> = {
  id: 'DS02',
  brief: {
    goal: '顺着指针读出链表，再只改指针，把 Carol 插到 Bill 后面、把 Fred 删掉。',
    steps: ['预测从头指针出发依次经过的地址，确认后顺着指针走一遍', '预测插入时应先写哪个指针单元，再拖动指针或在表里改指向', '预测删除 Fred 要改哪个单元，改完再走一遍检查'],
    hints: [
      '节点不用搬家：插入和删除都只是改指针单元里存的地址。',
      '插入：新节点先指向原来的后继，前驱再指向新节点；删除：前驱直接指向被删节点的后继。',
      '0x39 改成 0x4A，0x33 改成 0x38，0x4B 改成 NIL。',
    ],
    contrast: {
      course: '课件第 7 章：链表的节点可以散布在内存各处，每个节点是名字加指针；插入、删除只需修改指针，遍历从头指针一直走到 NIL。',
      here: '每个单元都有真实的十六进制地址；改错顺序时，你会亲眼看到后面的节点变红：头指针无法再到达它们。',
    },
    takeaway: '链表靠指针把散落的节点串起来；插入删除不搬数据，只改指针，但改的顺序决定会不会丢节点。',
  },
  layout: 'stage',
  createInitialState: createListState,
  reduce: reduceList,
  grade: gradeList,
  autoSolve: listDemo,
  serializeDraft: serializeListDraft,
  Scene: MemoryScene,
  Panel: ListPanel,
  intro: INTRO,
  camera: { position: [0.4, 10.8, 10.4], target: [0.4, -0.6, 1.9] },
};

export default module;
