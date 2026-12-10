import type { GradeResult, TimedAction } from '../../../platform/contracts.ts';
import { clampCursor } from '../engine/steps.ts';
import { indexOfLabels, parentIndex, slotProblems, traversal, traversalTrace, treeToSlots, type TraversalOrder, type TreeNode } from '../engine/tree.ts';
import { answerSteps, isQuizAction, isRevealed, quizChecks, quizRetries, reduceQuiz, sanitizeQuiz, starsFromMistakes, type Quiz, type QuizAction, type QuizQuestion } from './quiz.ts';

/**
 * DS04: store a binary tree in an array without pointers (root in cell 1, children of cell i
 * in 2i and 2i + 1), then predict its three traversals. The tree extends the slides' A…F
 * example by two nodes so that cells 10 and 14 are needed and cells 6, 8, 9 … stay empty.
 */

export const TREE: TreeNode = {
  label: 'A',
  left: { label: 'B', left: { label: 'D' }, right: { label: 'E', left: { label: 'G' } } },
  right: { label: 'C', right: { label: 'F', left: { label: 'H' } } },
};
export const TARGET_SLOTS = treeToSlots(TREE);
export const SLOT_COUNT = TARGET_SLOTS.length - 1;
export const LABELS: readonly string[] = Object.keys(indexOfLabels(TREE)).sort();
const ORDERS: readonly TraversalOrder[] = ['pre', 'in', 'post'];
export const ORDER_NAME: Record<TraversalOrder, string> = { pre: '前序', in: '中序', post: '后序' };
const RULE: Record<TraversalOrder, string> = { pre: '根、左子树、右子树', in: '左子树、根、右子树', post: '左子树、右子树、根' };

export const TREE_QUESTIONS: readonly QuizQuestion[] = [
  ...ORDERS.map((o) => ({
    id: o,
    prompt: `${ORDER_NAME[o]}遍历（${RULE[o]}）依次访问哪些节点？`,
    kind: 'sequence' as const,
    placeholder: '字母，用空格隔开',
    expected: () => traversal(TARGET_SLOTS, o).join(' '),
    explain: () => `每棵子树都按“${RULE[o]}”的顺序递归处理。`,
  })),
  {
    id: 'parent',
    prompt: 'H 存在第几格？它的父节点在第几格？（写两个数）',
    kind: 'sequence',
    placeholder: '例如 6 3',
    expected: () => {
      const i = indexOfLabels(TREE).H;
      return `${i} ${parentIndex(i)}`;
    },
    explain: () => `H 是 F（第 7 格）的左孩子：2 × 7 = 14；反过来 14 ÷ 2 = 7。`,
  },
];

export interface TreeState {
  readonly quiz: Quiz;
  readonly slots: readonly (string | null)[];
  readonly selected: string | null;
  readonly order: TraversalOrder;
  readonly cursor: number;
}

export type TreeAction =
  | { readonly type: 'select'; readonly label: string }
  | { readonly type: 'place'; readonly index: number }
  | { readonly type: 'clear'; readonly index: number }
  | { readonly type: 'order'; readonly order: TraversalOrder }
  | { readonly type: 'cursor'; readonly cursor: number }
  | QuizAction;

const emptySlots = () => Array.from({ length: SLOT_COUNT + 1 }, () => null as string | null);
export const traversalOpen = (s: TreeState, o: TraversalOrder = s.order) => isRevealed(s.quiz, o);
export const treeEvents = (o: TraversalOrder) => traversalTrace(TARGET_SLOTS, o).events;
export const slotsCorrect = (slots: readonly (string | null)[]) => slots.length === TARGET_SLOTS.length && slots.every((l, i) => l === TARGET_SLOTS[i]);

export function createTreeState(draft?: unknown): TreeState {
  const base: TreeState = { quiz: {}, slots: emptySlots(), selected: null, order: 'pre', cursor: 0 };
  if (!draft || typeof draft !== 'object') return base;
  const d = draft as Record<string, unknown>;
  const slots = emptySlots();
  if (Array.isArray(d.slots)) {
    const seen = new Set<string>();
    d.slots.slice(0, SLOT_COUNT + 1).forEach((l, i) => {
      if (i > 0 && typeof l === 'string' && LABELS.includes(l) && !seen.has(l)) {
        slots[i] = l;
        seen.add(l);
      }
    });
  }
  const order = ORDERS.includes(d.order as TraversalOrder) ? (d.order as TraversalOrder) : 'pre';
  return { ...base, quiz: sanitizeQuiz(d.quiz, TREE_QUESTIONS), slots, order };
}

export const serializeTreeDraft = (s: TreeState): unknown => ({ quiz: s.quiz, slots: s.slots, order: s.order });

export function reduceTree(state: TreeState, action: TreeAction): TreeState {
  if (isQuizAction(action)) {
    const quiz = reduceQuiz(state.quiz, action, TREE_QUESTIONS);
    if (quiz === state.quiz) return state;
    const o = ORDERS.find((x) => x === action.id);
    return o && o !== state.order ? { ...state, quiz, order: o, cursor: 0 } : { ...state, quiz };
  }
  switch (action.type) {
    case 'select':
      return LABELS.includes(action.label) ? { ...state, selected: state.selected === action.label ? null : action.label } : state;
    case 'place': {
      if (!state.selected || action.index < 1 || action.index > SLOT_COUNT) return state;
      const slots = state.slots.map((l) => (l === state.selected ? null : l));
      slots[action.index] = state.selected;
      return { ...state, slots, selected: null };
    }
    case 'clear':
      return action.index >= 1 && action.index <= SLOT_COUNT && state.slots[action.index] ? { ...state, slots: state.slots.map((l, i) => (i === action.index ? null : l)) } : state;
    case 'order':
      return ORDERS.includes(action.order) && action.order !== state.order ? { ...state, order: action.order, cursor: 0 } : state;
    case 'cursor': {
      if (!traversalOpen(state)) return state;
      const cursor = clampCursor(action.cursor, treeEvents(state.order).length);
      return cursor === state.cursor ? state : { ...state, cursor };
    }
    default:
      return state;
  }
}

export function gradeTree(state: TreeState): GradeResult {
  const problems = slotProblems(state.slots);
  const wrong = state.slots.map((l, i) => (i > 0 && l !== TARGET_SLOTS[i] ? i : -1)).filter((i) => i > 0);
  const ok = slotsCorrect(state.slots);
  const placed = state.slots.filter(Boolean).length;
  const checks = [
    {
      label: '把整棵树按 2i / 2i+1 放进数组',
      passed: ok,
      detail: ok ? '8 个节点都在正确的格子里' : problems[0] ?? (placed < LABELS.length ? `还有 ${LABELS.length - placed} 个节点没放` : `第 ${wrong.join('、')} 格放得不对`),
    },
    ...quizChecks(TREE_QUESTIONS, state.quiz),
  ];
  const passed = checks.every((c) => c.passed);
  return {
    passed,
    summary: passed ? '树存好了，三种遍历都对' : `${checks.filter((c) => c.passed).length} / ${checks.length} 项完成`,
    checks,
    stars: passed ? starsFromMistakes(quizRetries(TREE_QUESTIONS, state.quiz)) : undefined,
    focus: ok ? undefined : { kind: 'slots', wrong },
  };
}

export function treeDemo(state: TreeState): TimedAction<TreeAction>[] {
  const s: TimedAction<TreeAction>[] = [];
  const wrap = (a: QuizAction): TreeAction => a;
  const idx = indexOfLabels(TREE);
  const byLevel = LABELS.slice().sort((a, b) => idx[a] - idx[b]);
  byLevel.forEach((l, k) => {
    const i = idx[l];
    const why = i === 1 ? '根放在第 1 格。' : `${l} 是第 ${parentIndex(i)} 格的${i % 2 === 0 ? '左' : '右'}孩子：${i % 2 === 0 ? `2 × ${parentIndex(i)}` : `2 × ${parentIndex(i)} + 1`} = ${i}。`;
    s.push({ action: { type: 'select', label: l }, delayMs: k === 0 ? 900 : 700, caption: why });
    s.push({ action: { type: 'place', index: i }, delayMs: 650, caption: why });
  });
  ORDERS.forEach((o) => {
    s.push({ action: { type: 'order', order: o }, delayMs: 900, caption: `${ORDER_NAME[o]}遍历：${RULE[o]}。` });
    s.push(...answerSteps(TREE_QUESTIONS.find((q) => q.id === o)!, state.quiz, 1300, `${ORDER_NAME[o]}：${traversal(TARGET_SLOTS, o).join(' ')}。`, wrap));
    if (o === 'in') treeEvents(o).forEach((e, k) => s.push({ action: { type: 'cursor', cursor: k + 1 }, delayMs: k === 0 ? 600 : 420, caption: e.note }));
  });
  s.push(...answerSteps(TREE_QUESTIONS[3], state.quiz, 1600, 'H 是第 7 格 F 的左孩子，在第 14 格；14 ÷ 2 = 7。', wrap));
  return s;
}
