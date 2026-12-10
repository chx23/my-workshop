import type { GradeResult, TimedAction } from '../../../platform/contracts.ts';
import { courseQueue, emptyStack, opText, queueContents, queueTrace, stackTrace, type QueueOp, type QueueState, type StackOp, type StackState } from '../engine/stackQueue.ts';
import { answerSteps, isQuizAction, isRevealed, quizChecks, quizRetries, reduceQuiz, sanitizeQuiz, starsFromMistakes, type Quiz, type QuizAction, type QuizQuestion } from './quiz.ts';

/**
 * DS03: the slides' circular queue (12 cells, F…O, head at cell 4, tail at cell 2) and a
 * 4-cell stack. The player predicts where the head and tail pointers end up after a short
 * script and in which order the stack pops, then runs the operations by hand. Grading
 * replays the script through the engine and compares it with what the player built.
 */

export const QUEUE_SCRIPT: readonly QueueOp[] = [{ op: 'dequeue' }, { op: 'dequeue' }, { op: 'dequeue' }, { op: 'enqueue', value: 'P' }, { op: 'enqueue', value: 'Q' }];
export const STACK_SCRIPT: readonly StackOp[] = [{ op: 'push', value: 'A' }, { op: 'push', value: 'B' }, { op: 'push', value: 'C' }, { op: 'pop' }, { op: 'push', value: 'D' }, { op: 'pop' }, { op: 'pop' }];
export const STACK_CAPACITY = 4;
const Q_LETTERS = 'PQRSTUVWXYZ';
const S_LETTERS = 'ABCDEFGHIJ';

export const queueTarget = () => queueTrace(courseQueue(), QUEUE_SCRIPT).result;
export const stackTarget = () => stackTrace(emptyStack(STACK_CAPACITY), STACK_SCRIPT).result;

export const QUEUE_QUESTIONS: readonly QuizQuestion[] = [
  { id: 'head', prompt: `课件的循环队列：12 格，F…O，头指针在第 4 格，尾指针在第 2 格。执行「${QUEUE_SCRIPT.map(opText).join('、')}」后，头指针指第几格？`, kind: 'number', unit: '格', expected: () => String(queueTarget().head), explain: () => '出队 3 次，头指针从 4 走到 7。' },
  { id: 'tail', prompt: '那时尾指针指第几格？', kind: 'number', unit: '格', expected: () => String(queueTarget().tail), explain: () => 'P 放进第 2 格、Q 放进第 3 格，尾指针停在下一个空格：第 4 格。' },
  { id: 'free', prompt: '那时还能再入队几个元素？', kind: 'number', unit: '个', expected: () => String(12 - queueTarget().count), explain: () => '12 格里有 9 个元素，还剩 3 个空格（第 4、5、6 格）。' },
  { id: 'stack', prompt: `栈：${STACK_SCRIPT.map(opText).join('、')}。依次弹出的是？`, kind: 'sequence', placeholder: '字母，用空格隔开', expected: () => stackTarget().popped.join(' '), explain: () => '每次弹出的都是最后压进去、还没弹出的那个。' },
];

export interface QueueLevelState {
  readonly quiz: Quiz;
  readonly qOps: readonly ('enqueue' | 'dequeue')[];
  readonly sOps: readonly ('push' | 'pop')[];
}

export type QueueLevelAction =
  | { readonly type: 'enqueue' }
  | { readonly type: 'dequeue' }
  | { readonly type: 'push' }
  | { readonly type: 'pop' }
  | { readonly type: 'resetQueue' }
  | { readonly type: 'resetStack' }
  | QuizAction;

/** Turns recorded button presses into engine ops; letters are handed out in order. */
export function queueOpsOf(ops: readonly ('enqueue' | 'dequeue')[]): QueueOp[] {
  let k = 0;
  return ops.map((o) => (o === 'enqueue' ? { op: 'enqueue', value: Q_LETTERS[k++ % Q_LETTERS.length] } : { op: 'dequeue' }));
}
export function stackOpsOf(ops: readonly ('push' | 'pop')[]): StackOp[] {
  let k = 0;
  return ops.map((o) => (o === 'push' ? { op: 'push', value: S_LETTERS[k++ % S_LETTERS.length] } : { op: 'pop' }));
}
export const playerQueue = (s: QueueLevelState) => queueTrace(courseQueue(), queueOpsOf(s.qOps));
export const playerStack = (s: QueueLevelState) => stackTrace(emptyStack(STACK_CAPACITY), stackOpsOf(s.sOps));

export const queueOpen = (s: QueueLevelState) => isRevealed(s.quiz, 'head') && isRevealed(s.quiz, 'tail');
export const stackOpen = (s: QueueLevelState) => isRevealed(s.quiz, 'stack');

export function createQueueState(draft?: unknown): QueueLevelState {
  const base: QueueLevelState = { quiz: {}, qOps: [], sOps: [] };
  if (!draft || typeof draft !== 'object') return base;
  const d = draft as Record<string, unknown>;
  const quiz = sanitizeQuiz(d.quiz, QUEUE_QUESTIONS);
  const qOps = Array.isArray(d.qOps) && d.qOps.every((o) => o === 'enqueue' || o === 'dequeue') ? (d.qOps as ('enqueue' | 'dequeue')[]).slice(0, 40) : [];
  const sOps = Array.isArray(d.sOps) && d.sOps.every((o) => o === 'push' || o === 'pop') ? (d.sOps as ('push' | 'pop')[]).slice(0, 40) : [];
  const s = { quiz, qOps: [] as ('enqueue' | 'dequeue')[], sOps: [] as ('push' | 'pop')[] };
  return { quiz, qOps: queueOpen(s) ? qOps : [], sOps: stackOpen(s) ? sOps : [] };
}

export const serializeQueueDraft = (s: QueueLevelState): unknown => ({ quiz: s.quiz, qOps: s.qOps, sOps: s.sOps });

export function reduceQueueLevel(state: QueueLevelState, action: QueueLevelAction): QueueLevelState {
  if (isQuizAction(action)) {
    const quiz = reduceQuiz(state.quiz, action, QUEUE_QUESTIONS);
    return quiz === state.quiz ? state : { ...state, quiz };
  }
  switch (action.type) {
    case 'enqueue':
    case 'dequeue':
      return queueOpen(state) && state.qOps.length < 40 ? { ...state, qOps: [...state.qOps, action.type] } : state;
    case 'push':
    case 'pop':
      return stackOpen(state) && state.sOps.length < 40 ? { ...state, sOps: [...state.sOps, action.type] } : state;
    case 'resetQueue':
      return state.qOps.length ? { ...state, qOps: [] } : state;
    case 'resetStack':
      return state.sOps.length ? { ...state, sOps: [] } : state;
    default:
      return state;
  }
}

const sameQueue = (a: QueueState, b: QueueState) => a.head === b.head && a.tail === b.tail && queueContents(a).join() === queueContents(b).join();

export function gradeQueueLevel(state: QueueLevelState): GradeResult {
  const q = playerQueue(state).result;
  const t = queueTarget();
  const sp = playerStack(state).result;
  const st = stackTarget();
  const sameStack = (a: StackState, b: StackState) => a.top === b.top && a.cells.join() === b.cells.join();
  const checks = [
    { label: '亲手执行队列的操作', passed: sameQueue(q, t), detail: sameQueue(q, t) ? `头 ${q.head}、尾 ${q.tail}，队列是 ${queueContents(q).join('')}` : `现在头 ${q.head}、尾 ${q.tail}，队列是 ${queueContents(q).join('') || '空'}；要的是头 ${t.head}、尾 ${t.tail}` },
    { label: '亲手执行栈的操作', passed: sp.popped.join() === st.popped.join() && sameStack(sp.state, st.state), detail: `弹出了 ${sp.popped.join(' ') || '（还没有）'}` },
    ...quizChecks(QUEUE_QUESTIONS, state.quiz),
  ];
  const passed = checks.every((c) => c.passed);
  return {
    passed,
    summary: passed ? '指针和弹出顺序全部预测正确' : `${checks.filter((c) => c.passed).length} / ${checks.length} 项完成`,
    checks,
    stars: passed ? starsFromMistakes(quizRetries(QUEUE_QUESTIONS, state.quiz)) : undefined,
  };
}

export function queueDemo(state: QueueLevelState): TimedAction<QueueLevelAction>[] {
  const s: TimedAction<QueueLevelAction>[] = [];
  const wrap = (a: QuizAction): QueueLevelAction => a;
  const [head, tail, free, stack] = QUEUE_QUESTIONS;
  s.push(...answerSteps(head, state.quiz, 1600, '出队从头指针那格拿走元素：3 次出队，头指针 4 → 7。', wrap));
  s.push(...answerSteps(tail, state.quiz, 1600, '入队放进尾指针那格：P 进第 2 格，Q 进第 3 格，尾指针停在第 4 格。', wrap));
  if (state.qOps.length) s.push({ action: { type: 'resetQueue' }, delayMs: 500, caption: '把队列恢复成课件的样子。' });
  QUEUE_SCRIPT.forEach((op, k) => s.push({ action: { type: op.op }, delayMs: k === 0 ? 1000 : 1300, caption: `${opText(op)}。` }));
  s.push(...answerSteps(free, state.quiz, 1800, '9 个元素占了 9 格，12 − 9 = 3。', wrap));
  s.push(...answerSteps(stack, state.quiz, 1800, '后进先出：C 最先出来，D 压进去又马上出来，然后是 B。', wrap));
  if (state.sOps.length) s.push({ action: { type: 'resetStack' }, delayMs: 500, caption: '清空栈。' });
  STACK_SCRIPT.forEach((op, k) => s.push({ action: { type: op.op }, delayMs: k === 0 ? 1000 : 1000, caption: `${opText(op)}。` }));
  return s;
}
