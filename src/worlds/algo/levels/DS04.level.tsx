import type { IntroShot, LevelModule } from '../../../platform/contracts.ts';
import { VaultScene } from '../scenes/vault/VaultScene.tsx';
import { VAULT_CAMERA, VAULT_CLOSING, VAULT_KEEPSAKES, VAULT_SET } from '../scenes/vault/layout.ts';
import { TreePanel } from '../ui/TreePanel.tsx';
import { treeRelic } from './relics.ts';
import { createTreeState, gradeTree, reduceTree, serializeTreeDraft, treeDemo, type TreeAction, type TreeState } from './treeRuntime.ts';

const INTRO: readonly IntroShot[] = [
  { position: [8.6, 3.6, 7.6], target: [7.0, 1.5, 0.2], durationMs: 2400, caption: '一棵二叉树：每个节点最多两个孩子。要把它存进同一片格子。' },
  { position: [0.4, 6.0, 9.4], target: [0.2, 2.7, 0], durationMs: 2600, caption: '这次一根线都不用。根放第 1 格，第 i 格的孩子放第 2i 和 2i + 1 格。' },
];

const module: LevelModule<TreeState, TreeAction> = {
  id: 'DS04',
  brief: {
    goal: '把字母放进编了号的格子，空中的树会跟着长，和右边的图对一对。再猜前序、中序、后序会按什么次序走过它们。',
    steps: ['看右边的图，把字母拖进格子：根放第 1 格', '猜三种遍历的次序，盖章后按「走一遍」对一对', '算出 H 在第几格，它的父亲在第几格'],
    hints: [
      '从根往下一层层放：知道父节点在第几格，孩子的格子就能算出来。',
      '左孩子 2i，右孩子 2i + 1；没有孩子的位置就空着。前序先访问根，中序把根夹在左右子树中间，后序最后访问根。',
      'A1 B2 C3 D4 E5 F7 G10 H14；前序 A B D E G C F H，中序 D B G E A C H F，后序 D G E B H F C A。',
    ],
    contrast: {
      course: '课件第 7 章：不用指针存二叉树，根在第 1 格，孩子在 2i、2i+1，父节点是 i/2 取整，兄弟是 i ± 1；并指出树不平衡时会浪费空间。',
      here: '这棵树比课件的例子多两个节点，于是第 6、8、9、11 到 13、15 格都空着。树越细长，空格子越多。',
    },
    takeaway: '数组下标本身就记住了树的形状：2i、2i+1 找孩子，i/2 找父亲；遍历只是按不同顺序访问这些格子。前序、中序、后序遍历是拓展，课件没有讲。',
  },
  layout: 'stage',
  createInitialState: createTreeState,
  reduce: reduceTree,
  grade: gradeTree,
  autoSolve: treeDemo,
  serializeDraft: serializeTreeDraft,
  stageKey: 'archive-vault',
  set: VAULT_SET,
  keepsakes: VAULT_KEEPSAKES,
  relic: treeRelic,
  closing: VAULT_CLOSING,
  Scene: VaultScene,
  Panel: TreePanel,
  intro: INTRO,
  camera: VAULT_CAMERA,
};

export default module;
