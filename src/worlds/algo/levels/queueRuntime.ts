import type { GradeResult, TimedAction } from '../../../platform/contracts.ts';
import { courseQueue, emptyStack, opText, queueContents, queueTrace, stackTrace, type QueueOp, type QueueState, type StackOp, type StackState } from '../engine/stackQueue.ts';
import { eventsOf } from '../engine/steps.ts';
import { answerSteps, isQuizAction, isRevealed, quizChecks, quizRetries, reduceQuiz, sanitizeQuiz, starsFromMistakes, type Quiz, type QuizAction, type QuizQuestion } from './quiz.ts';

/**
 * DS03: the slides' circular queue (F…O, see `courseQueue`) and a 4-cell stack. The player
 * predicts where the head and tail pointers end up after a short script and in which order the
 * stack pops, then runs the operations by hand. Grading replays the script through the engine
 * and compares it with what the player built. Once built it stays built: the last step of the
 * task empties the queue again.
 */

export const QUEUE_SCRIPT: readonly QueueOp[] = [{ op: 'dequeue' }, { op: 'dequeue' }, { op: 'dequeue' }, { op: 'enqueue', value: 'P' }, { op: 'enqueue', value: 'Q' }];
export const STACK_SCRIPT: readonly StackOp[] = [{ op: 'push', value: 'A' }, { op: 'push', value: 'B' }, { op: 'push', value: 'C' }, { op: 'pop' }, { op: 'push', value: 'D' }, { op: 'pop' }, { op: 'pop' }];
export const STACK_CAPACITY = 4;
const START = courseQueue();
export const QUEUE_CELLS = START.cells.length;
/** Most entries the ring takes while one cell is kept empty. */
export const SPARE_LIMIT = QUEUE_CELLS - 1;
/** Operations kept per structure; enough to fill and empty the ring twice. */
export const OP_LIMIT = 60;
// arrivals carry on from the slides' F…O and then start the alphabet again
const Q_LETTERS = 'PQRSTUVWXYZABCDEFGHIJKLMNO';
const S_LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export const queueTarget = () => queueTrace(courseQueue(), QUEUE_SCRIPT).result;
export const stackTarget = () => stackTrace(emptyStack(STACK_CAPACITY), STACK_SCRIPT).result;

const count = (kind: QueueOp['op']) => QUEUE_SCRIPT.filter((o) => o.op === kind).length;
const arrivals = () => eventsOf(queueTrace(courseQueue(), QUEUE_SCRIPT).events, 'enqueue').map((e) => ({ value: e.value, slot: e.slot }));
const freeCells = (q: QueueState) => q.cells.flatMap((c, i) => (c === null ? [i] : []));

export const QUEUE_QUESTIONS: readonly QuizQuestion[] = [
  { id: 'head', prompt: `课件的循环队列：${QUEUE_CELLS} 格，F…O，头指针在第 ${START.head} 格，尾指针在第 ${START.tail} 格。执行「${QUEUE_SCRIPT.map(opText).join('、')}」后，头指针指第几格？`, kind: 'number', unit: '格', expected: () => String(queueTarget().head), explain: () => `出队 ${count('dequeue')} 次，头指针从 ${START.head} 走到 ${queueTarget().head}。` },
  { id: 'tail', prompt: '那时尾指针指第几格？', kind: 'number', unit: '格', expected: () => String(queueTarget().tail), explain: () => `${arrivals().map((a) => `${a.value} 放进第 ${a.slot} 格`).join('、')}，尾指针停在下一个空格：第 ${queueTarget().tail} 格。` },
  { id: 'free', prompt: '那时还能再入队几个元素？', kind: 'number', unit: '个', expected: () => String(QUEUE_CELLS - queueTarget().count), explain: () => `${QUEUE_CELLS} 格里有 ${queueTarget().count} 个元素，还剩 ${QUEUE_CELLS - queueTarget().count} 个空格（第 ${freeCells(queueTarget()).join('、')} 格）。如果留一格不用，就少放 1 个。` },
  { id: 'stack', prompt: `栈：${STACK_SCRIPT.map(opText).join('、')}。依次弹出的是？`, kind: 'sequence', placeholder: '字母，用空格隔开', expected: () => stackTarget().popped.join(' '), explain: () => '每次弹出的都是最后压进去、还没弹出的那个。' },
];

export interface QueueLevelState {
  readonly quiz: Quiz;
  readonly qOps: readonly ('enqueue' | 'dequeue')[];
  readonly sOps: readonly ('push' | 'pop')[];
  /** The script has been carried out by hand at least once. */
  readonly queueDone: boolean;
  readonly stackDone: boolean;
  /** Keep one cell empty: then head = tail can only mean "empty". Not part of the course's script. */
  readonly spare: boolean;
  /** The last arrival was turned away by that rule. */
  readonly refused: boolean;
}

export type QueueLevelAction =
  | { readonly type: 'spare'; readonly on: boolean }
  | { readonly type: 'enqueue' }
  | { readonly type: 'dequeue' }
  | { readonly type: 'push' }
  | { readonly type: 'pop' }
  | { readonly type: 'resetQueue' }
  | { readonly type: 'resetStack' }
  | QuizAction;

/** The letter the n-th arrival carries. */
export const queueLetter = (n: number): string => Q_LETTERS[n % Q_LETTERS.length];
export const stackLetter = (n: number): string => S_LETTERS[n % S_LETTERS.length];

/** Turns recorded button presses into engine ops; letters are handed out in order. */
export function queueOpsOf(ops: readonly ('enqueue' | 'dequeue')[]): QueueOp[] {
  let k = 0;
  return ops.map((o) => (o === 'enqueue' ? { op: 'enqueue', value: queueLetter(k++) } : { op: 'dequeue' }));
}
export function stackOpsOf(ops: readonly ('push' | 'pop')[]): StackOp[] {
  let k = 0;
  return ops.map((o) => (o === 'push' ? { op: 'push', value: stackLetter(k++) } : { op: 'pop' }));
}
export const playerQueue = (s: Pick<QueueLevelState, 'qOps'>) => queueTrace(courseQueue(), queueOpsOf(s.qOps));
export const playerStack = (s: Pick<QueueLevelState, 'sOps'>) => stackTrace(emptyStack(STACK_CAPACITY), stackOpsOf(s.sOps));

export const queueOpen = (s: Pick<QueueLevelState, 'quiz'>) => isRevealed(s.quiz, 'head') && isRevealed(s.quiz, 'tail');
export const stackOpen = (s: Pick<QueueLevelState, 'quiz'>) => isRevealed(s.quiz, 'stack');

const sameQueue = (a: QueueState, b: QueueState) => a.head === b.head && a.tail === b.tail && queueContents(a).join() === queueContents(b).join();
const sameStack = (a: StackState, b: StackState) => a.top === b.top && a.cells.join() === b.cells.join();
const queueBuilt = (s: Pick<QueueLevelState, 'qOps'>) => sameQueue(playerQueue(s).result, queueTarget());
function stackBuilt(s: Pick<QueueLevelState, 'sOps'>): boolean {
  const mine = playerStack(s).result;
  const want = stackTarget();
  return mine.popped.join() === want.popped.join() && sameStack(mine.state, want.state);
}

export function createQueueState(draft?: unknown): QueueLevelState {
  const base: QueueLevelState = { quiz: {}, qOps: [], sOps: [], queueDone: false, stackDone: false, spare: false, refused: false };
  if (!draft || typeof draft !== 'object') return base;
  const d = draft as Record<string, unknown>;
  // A draft made for a ring of another size asked other questions: the queue starts over, the stack stays.
  const sameRing = d.cells === QUEUE_CELLS;
  const quiz = sanitizeQuiz(d.quiz, sameRing ? QUEUE_QUESTIONS : QUEUE_QUESTIONS.filter((q) => q.id === 'stack'));
  const ops = <T extends string>(v: unknown, known: readonly T[]) => (Array.isArray(v) && v.every((o) => known.includes(o as T)) ? (v as T[]).slice(0, OP_LIMIT) : []);
  const qOps = sameRing && queueOpen({ quiz }) ? ops(d.qOps, ['enqueue', 'dequeue']) : [];
  const sOps = stackOpen({ quiz }) ? ops(d.sOps, ['push', 'pop']) : [];
  return { ...base, quiz, qOps, sOps, queueDone: (sameRing && d.queueDone === true) || queueBuilt({ qOps }), stackDone: d.stackDone === true || stackBuilt({ sOps }) };
}

/** Work on the queue of the ring of twelve cells this level had before. */
export function outgrownQueue(draft: unknown): string | null {
  if (!draft || typeof draft !== 'object') return null;
  const { cells, quiz, qOps } = draft as { cells?: unknown; quiz?: Record<string, unknown> | null; qOps?: unknown };
  const worked = (Array.isArray(qOps) && qOps.length > 0) || ['head', 'tail', 'free'].some((id) => quiz?.[id]);
  return cells !== QUEUE_CELLS && worked ? `环形队列改成了 ${QUEUE_CELLS} 格，旧的队列答案对不上，要重做；栈的部分还在。旧草稿另存了一份，导出存档时会带上。` : null;
}

export const serializeQueueDraft = (s: QueueLevelState): unknown => ({ quiz: s.quiz, qOps: s.qOps, sOps: s.sOps, cells: QUEUE_CELLS, queueDone: s.queueDone, stackDone: s.stackDone });

export function reduceQueueLevel(state: QueueLevelState, action: QueueLevelAction): QueueLevelState {
  if (isQuizAction(action)) {
    const quiz = reduceQuiz(state.quiz, action, QUEUE_QUESTIONS);
    if (quiz === state.quiz) return state;
    if (action.type !== 'retry') return { ...state, quiz };
    // a second guess is about the blocks as they stood at the start, so that is what has to be on the table
    if (action.id === 'stack') return { ...state, quiz, sOps: [] };
    return action.id === 'free' ? { ...state, quiz } : { ...state, quiz, qOps: [], refused: false };
  }
  switch (action.type) {
    case 'enqueue':
    case 'dequeue': {
      if (!queueOpen(state) || state.qOps.length >= OP_LIMIT) return state;
      if (action.type === 'enqueue' && state.spare && playerQueue(state).result.count >= SPARE_LIMIT) return { ...state, refused: true };
      const qOps = [...state.qOps, action.type];
      return { ...state, refused: false, qOps, queueDone: state.queueDone || queueBuilt({ qOps }) };
    }
    case 'spare':
      return { ...state, spare: action.on, refused: false };
    case 'push':
    case 'pop': {
      if (!stackOpen(state) || state.sOps.length >= OP_LIMIT) return state;
      const sOps = [...state.sOps, action.type];
      return { ...state, sOps, stackDone: state.stackDone || stackBuilt({ sOps }) };
    }
    case 'resetQueue':
      return state.qOps.length || state.refused ? { ...state, qOps: [], refused: false } : state;
    case 'resetStack':
      return state.sOps.length ? { ...state, sOps: [] } : state;
    default:
      return state;
  }
}

export function gradeQueueLevel(state: QueueLevelState): GradeResult {
  const q = playerQueue(state).result;
  const t = queueTarget();
  const sp = playerStack(state).result;
  const now = `头 ${q.head}、尾 ${q.tail}，队列是 ${queueContents(q).join('') || '空'}`;
  const checks = [
    { label: '亲手执行队列的操作', passed: state.queueDone, detail: !state.queueDone ? `现在${now}；要的是头 ${t.head}、尾 ${t.tail}` : queueBuilt(state) ? now : '已经做对过一次，记下了' },
    { label: '亲手执行栈的操作', passed: state.stackDone, detail: !state.stackDone || stackBuilt(state) ? `弹出了 ${sp.popped.join(' ') || '（还没有）'}` : '已经做对过一次，记下了' },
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
  const end = queueTarget();
  s.push(...answerSteps(head, state.quiz, 1600, `出队从头指针那格拿走元素：${count('dequeue')} 次出队，头指针 ${START.head} → ${end.head}。`, wrap));
  s.push(...answerSteps(tail, state.quiz, 1600, `入队放进尾指针那格：${arrivals().map((a) => `${a.value} 进第 ${a.slot} 格`).join('，')}，尾指针停在第 ${end.tail} 格。`, wrap));
  if (state.qOps.length) s.push({ action: { type: 'resetQueue' }, delayMs: 500, caption: '把队列恢复成课件的样子。' });
  QUEUE_SCRIPT.forEach((op, k) => s.push({ action: { type: op.op }, delayMs: k === 0 ? 1000 : 1300, caption: `${opText(op)}。` }));
  s.push(...answerSteps(free, state.quiz, 1800, `${end.count} 个元素占了 ${end.count} 格，${QUEUE_CELLS} − ${end.count} = ${QUEUE_CELLS - end.count}。`, wrap));
  s.push(...answerSteps(stack, state.quiz, 1800, '后进先出：C 最先出来，D 压进去又马上出来，然后是 B。', wrap));
  if (state.sOps.length) s.push({ action: { type: 'resetStack' }, delayMs: 500, caption: '清空栈。' });
  STACK_SCRIPT.forEach((op, k) => s.push({ action: { type: op.op }, delayMs: k === 0 ? 1000 : 1000, caption: `${opText(op)}。` }));
  return s;
}
