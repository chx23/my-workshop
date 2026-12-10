import type { IntroShot, LevelModule } from '../../../platform/contracts.ts';
import { TreeScene } from '../scenes/TreeScene.tsx';
import { TreePanel } from '../ui/TreePanel.tsx';
import { createTreeState, gradeTree, reduceTree, serializeTreeDraft, treeDemo, type TreeAction, type TreeState } from './treeRuntime.ts';

const INTRO: readonly IntroShot[] = [
  { position: [0, 4.6, 6.5], target: [0, 4, 0], durationMs: 2200, caption: '一棵二叉树：每个节点最多两个孩子。' },
  { position: [0, 2.0, 7.5], target: [0, 1.2, 0.4], durationMs: 2200, caption: '不用指针也能存它：根放第 1 格，第 i 格的孩子放 2i 和 2i + 1。' },
];

const module: LevelModule<TreeState, TreeAction> = {
  id: 'DS04',
  brief: {
    goal: '把这棵树按 2i / 2i+1 的规则放进数组，再预测它的前序、中序、后序遍历。',
    steps: ['点一个节点，再点它该去的格子；根在第 1 格', '预测三种遍历的结果，确认后播放验证', '算出 H 和它父节点的格子号'],
    hints: [
      '从根往下一层层放：知道父节点在第几格，孩子的格子就能算出来。',
      '左孩子 2i，右孩子 2i + 1；没有孩子的位置就空着。前序先访问根，中序把根夹在左右子树中间，后序最后访问根。',
      'A1 B2 C3 D4 E5 F7 G10 H14；前序 A B D E G C F H，中序 D B G E A C H F，后序 D G E B H F C A。',
    ],
    contrast: {
      course: '课件第 7 章：不用指针存二叉树，根在第 1 格，孩子在 2i、2i+1，父节点是 i/2 取整，兄弟是 i ± 1；并指出树不平衡时会浪费空间。',
      here: '这棵树在课件例子上多了两个节点，于是第 6、8、9、11–13、15 格都空着：你能直接看到“细长的树浪费空间”。',
    },
    takeaway: '数组下标本身就记住了树的形状：2i、2i+1 找孩子，i/2 找父亲；遍历只是按不同顺序访问这些格子。',
  },
  layout: 'stage',
  createInitialState: createTreeState,
  reduce: reduceTree,
  grade: gradeTree,
  autoSolve: treeDemo,
  serializeDraft: serializeTreeDraft,
  Scene: TreeScene,
  Panel: TreePanel,
  intro: INTRO,
  camera: { position: [1.5, 3.4, 13.5], target: [1.5, 1.9, 0] },
};

export default module;
