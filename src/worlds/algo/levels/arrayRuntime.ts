import type { GradeResult, TimedAction } from '../../../platform/contracts.ts';
import { addressOf, entryAt, unfoldTrace, type ArraySpec, type MajorOrder } from '../engine/arrays.ts';
import { clampCursor } from '../engine/steps.ts';
import { answerSteps, isQuizAction, isRevealed, quizChecks, quizDone, quizRetries, reduceQuiz, sanitizeQuiz, starsFromMistakes, type Quiz, type QuizAction, type QuizQuestion } from './quiz.ts';

/**
 * DS01: a 4 × 5 array (the slides' example shape) unfolds into one row of memory, row by row
 * or column by column. The player predicts addresses with the course formula; committing a
 * prediction unlocks the unfolding animation for that order. Every answer comes from the
 * engine's address mapping.
 */

export const ROWS = 4;
export const COLS = 5;
export const BASE = 100;
export const specOf = (order: MajorOrder): ArraySpec => ({ base: BASE, rows: ROWS, cols: COLS, order });
export const ASK: { readonly i: number; readonly j: number } = { i: 3, j: 4 };
export const REVERSE_ADDRESS = 117;

export const ARRAY_QUESTIONS: readonly QuizQuestion[] = [
  {
    id: 'row',
    prompt: `${ROWS} 行 ${COLS} 列的数组按行优先存放，A[1,1] 在地址 ${BASE}。A[${ASK.i},${ASK.j}] 在哪个地址？`,
    kind: 'number',
    expected: () => String(addressOf(specOf('row'), ASK.i, ASK.j)),
    explain: () => `前面有 ${ASK.i - 1} 整行，每行 ${COLS} 个，再加本行前面 ${ASK.j - 1} 个：${BASE} + ${COLS}×${ASK.i - 1} + ${ASK.j - 1}。`,
  },
  {
    id: 'column',
    prompt: `同一个数组改成列优先存放，A[${ASK.i},${ASK.j}] 在哪个地址？`,
    kind: 'number',
    expected: () => String(addressOf(specOf('column'), ASK.i, ASK.j)),
    explain: () => `前面有 ${ASK.j - 1} 整列，每列 ${ROWS} 个，再加本列上面 ${ASK.i - 1} 个：${BASE} + ${ROWS}×${ASK.j - 1} + ${ASK.i - 1}。`,
  },
  {
    id: 'reverse',
    prompt: `按行优先，地址 ${REVERSE_ADDRESS} 里放的是哪个元素？（写“行 列”，例如 2 5）`,
    kind: 'sequence',
    placeholder: '行 列',
    expected: () => {
      const e = entryAt(specOf('row'), REVERSE_ADDRESS)!;
      return `${e.i} ${e.j}`;
    },
    explain: () => `${REVERSE_ADDRESS} − ${BASE} = ${REVERSE_ADDRESS - BASE}：除以 ${COLS} 得 ${Math.floor((REVERSE_ADDRESS - BASE) / COLS)} 余 ${(REVERSE_ADDRESS - BASE) % COLS}，所以是第 ${Math.floor((REVERSE_ADDRESS - BASE) / COLS) + 1} 行第 ${((REVERSE_ADDRESS - BASE) % COLS) + 1} 列。`,
  },
];

export interface ArrayState {
  readonly quiz: Quiz;
  readonly order: MajorOrder;
  readonly cursor: number;
  readonly picked: { readonly i: number; readonly j: number } | null;
}

export type ArrayAction =
  | { readonly type: 'order'; readonly order: MajorOrder }
  | { readonly type: 'cursor'; readonly cursor: number }
  | { readonly type: 'pick'; readonly i: number; readonly j: number }
  | QuizAction;

export const unfoldUnlocked = (s: ArrayState, order: MajorOrder = s.order) => isRevealed(s.quiz, order);
export const unfoldEvents = (order: MajorOrder) => unfoldTrace(specOf(order)).events;

export function createArrayState(draft?: unknown): ArrayState {
  const base: ArrayState = { quiz: {}, order: 'row', cursor: 0, picked: null };
  if (!draft || typeof draft !== 'object') return base;
  const d = draft as Record<string, unknown>;
  return { ...base, quiz: sanitizeQuiz(d.quiz, ARRAY_QUESTIONS), order: d.order === 'column' ? 'column' : 'row' };
}

export const serializeArrayDraft = (s: ArrayState): unknown => ({ quiz: s.quiz, order: s.order });

export function reduceArray(state: ArrayState, action: ArrayAction): ArrayState {
  if (isQuizAction(action)) {
    const quiz = reduceQuiz(state.quiz, action, ARRAY_QUESTIONS);
    if (quiz === state.quiz) return state;
    // working on a question puts the memory in the order it asks about
    const order: MajorOrder = action.id === 'column' ? 'column' : 'row';
    return order !== state.order || (action.type === 'retry' && action.id === order) ? { ...state, quiz, order, cursor: 0 } : { ...state, quiz };
  }
  switch (action.type) {
    case 'order':
      return action.order === state.order || (action.order !== 'row' && action.order !== 'column') ? state : { ...state, order: action.order, cursor: 0 };
    case 'cursor': {
      if (!unfoldUnlocked(state)) return state;
      const cursor = clampCursor(action.cursor, ROWS * COLS);
      return cursor === state.cursor ? state : { ...state, cursor };
    }
    case 'pick':
      return action.i >= 1 && action.i <= ROWS && action.j >= 1 && action.j <= COLS ? { ...state, picked: { i: action.i, j: action.j } } : state;
    default:
      return state;
  }
}

export function gradeArray(state: ArrayState): GradeResult {
  const checks = quizChecks(ARRAY_QUESTIONS, state.quiz);
  const passed = quizDone(ARRAY_QUESTIONS, state.quiz);
  return {
    passed,
    summary: passed ? '三个地址全部算对' : `${checks.filter((c) => c.passed).length} / 3 个预测正确`,
    checks,
    stars: passed ? starsFromMistakes(quizRetries(ARRAY_QUESTIONS, state.quiz)) : undefined,
  };
}

export function arrayDemo(state: ArrayState): TimedAction<ArrayAction>[] {
  const s: TimedAction<ArrayAction>[] = [];
  const wrap = (a: QuizAction): ArrayAction => a;
  const unfold = (order: MajorOrder) => {
    const ev = unfoldEvents(order);
    ev.forEach((e, k) => s.push({ action: { type: 'cursor', cursor: k + 1 }, delayMs: k === 0 ? 700 : 260, caption: e.note }));
  };
  s.push({ action: { type: 'pick', i: ASK.i, j: ASK.j }, delayMs: 900, caption: `盯住 A[${ASK.i},${ASK.j}]：它在内存里会排到哪一格？` });
  s.push(...answerSteps(ARRAY_QUESTIONS[0], state.quiz, 1600, `行优先：前面 2 整行共 10 个，再加 3 个，100 + 13。`, wrap));
  unfold('row');
  s.push({ action: { type: 'order', order: 'column' }, delayMs: 1400, caption: '换成列优先：一列一列地排。' });
  s.push(...answerSteps(ARRAY_QUESTIONS[1], state.quiz, 1600, '列优先：前面 3 整列共 12 个，再加 2 个，100 + 14。', wrap));
  unfold('column');
  s.push({ action: { type: 'order', order: 'row' }, delayMs: 1200, caption: '反过来：给地址找元素。' });
  s.push(...answerSteps(ARRAY_QUESTIONS[2], state.quiz, 1600, '117 − 100 = 17 = 5 × 3 + 2：第 4 行第 3 列。', wrap));
  s.push({ action: { type: 'pick', i: 4, j: 3 }, delayMs: 800, caption: 'A[4,3] 正好在地址 117。' });
  return s;
}
