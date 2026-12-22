import type { IntroShot, LevelModule } from '../../../platform/contracts.ts';
import { VaultScene } from '../scenes/vault/VaultScene.tsx';
import { VAULT_CAMERA, VAULT_KEEPSAKES, VAULT_SET } from '../scenes/vault/layout.ts';
import { ListPanel } from '../ui/ListPanel.tsx';
import { createListState, gradeList, listDemo, reduceList, serializeListDraft, type ListAction, type ListState } from './listRuntime.ts';

const INTRO: readonly IntroShot[] = [
  { position: [0.2, 8.6, 6.4], target: [0.2, 0.9, 0.2], durationMs: 2600, caption: '还是这片格子，换了门牌：0x30 到 0x4F。名字东一个西一个，散在各处。' },
  { position: [-3.4, 4.4, 6.6], target: [-2.0, 1.0, 0.6], durationMs: 2600, caption: '每个名字右边那一格记着下一个名字的地址。插头和线就是它。' },
];

const module: LevelModule<ListState, ListAction> = {
  id: 'DS02',
  brief: {
    goal: '顺着线读出名单，再只动两三根线，把 Carol 插到 Bill 后面，把 Fred 摘掉。名字一个都不搬。这样用地址串起来的名单叫链表，课件叫「链接表」。',
    steps: ['从头指针出发，猜依次经过哪些地址，盖章，再按「顺着走」', '猜插入 Carol 时先写哪个指针，再拔起插头接过去', '猜删掉 Fred 只要改哪一格，改完再走一遍', '故意先断后接一次，看谁走丢了，再按撤销。撤销掉的不算次数'],
    hints: [
      '节点不用搬家：插入和删除都只是改指针单元里存的地址。',
      '插入：新节点先指向原来的后继，前驱再指向新节点；删除：前驱直接指向被删节点的后继。',
      '0x39 改成 0x4A，0x33 改成 0x38，0x4B 改成 NIL。',
    ],
    contrast: {
      course: '课件第 7 章「链接表」：节点可以散布在内存各处，每个节点是名字加指针，名字占 8 格，指针占 1 格；插入、删除只需修改指针，遍历从头指针一直走到 NIL。',
      here: '为了看得清，这里把名字简化成只占 1 格，指针就在它右边那一格。改错次序时，后面的名字会当场变红：从头指针再也走不到它们。',
    },
    takeaway: '链表靠指针把散落的节点串起来；插入删除不搬数据，只改指针，但改的顺序决定会不会丢节点。',
  },
  layout: 'stage',
  createInitialState: createListState,
  reduce: reduceList,
  grade: gradeList,
  autoSolve: listDemo,
  serializeDraft: serializeListDraft,
  stageKey: 'archive-vault',
  set: VAULT_SET,
  keepsakes: VAULT_KEEPSAKES,
  Scene: VaultScene,
  Panel: ListPanel,
  intro: INTRO,
  camera: VAULT_CAMERA,
};

export default module;
