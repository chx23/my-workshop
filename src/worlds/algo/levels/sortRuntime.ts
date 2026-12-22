import type { GradeResult, TimedAction } from '../../../platform/contracts.ts';
import { insertByHand, insertionTrace, insertionWorst } from '../engine/sort.ts';
import { eventsOf, type EventOf } from '../engine/steps.ts';
import { answerSteps, isQuizAction, isRevealed, quizChecks, quizRetries, reduceQuiz, sanitizeQuiz, starsFromMistakes, type Quiz, type QuizAction, type QuizQuestion } from './quiz.ts';

/**
 * A03: insertion sort by hand. Pass i lifts card i out of the row; the player clicks the gap
 * in the sorted prefix where it belongs. Every insertion is checked against the `pass` events
 * of the engine's insertion-sort stream (the course's swap-based pseudocode). Before playing
 * pass 3 the player must predict what the row looks like after it.
 */

export const SORT_DATA: readonly number[] = [38, 12, 55, 7, 40, 21, 66, 30];
export const PREDICT_PASS = 3;

let passCache: EventOf<'pass'>[] | null = null;
export function sortPasses(): EventOf<'pass'>[] {
  passCache ??= eventsOf(insertionTrace(SORT_DATA).events, 'pass');
  return passCache;
}

export const SORT_QUESTIONS: readonly QuizQuestion[] = [
  {
    id: 'pass3',
    prompt: `第 ${PREDICT_PASS} 趟结束后，这一排数从左到右是什么？（做第 ${PREDICT_PASS} 趟之前先预测）`,
    kind: 'sequence',
    placeholder: '8 个数，用空格隔开',
    chars: 22,
    expected: () => sortPasses()[PREDICT_PASS - 1].array.join(' '),
    explain: () => `第 ${PREDICT_PASS} 趟只动第 ${PREDICT_PASS + 1} 张牌：把它插进前面已排好的 ${PREDICT_PASS} 张里，后面的牌原地不动。`,
  },
  {
    id: 'comps',
    prompt: '按课件的伪代码，排完这 8 个数一共要做几次比较 A[j−1] > A[j]？',
    kind: 'number',
    unit: '次',
    expected: () => String(insertionTrace(SORT_DATA).result.comparisons),
    explain: () => '每趟往左比，碰到不比自己大的就停（这一次也算）；退到最左边时不用再比。',
  },
  {
    id: 'worst',
    prompt: '如果 8 个数一开始是倒序的（最坏情况），要比较几次？',
    kind: 'number',
    unit: '次',
    expected: () => String(insertionTrace([...SORT_DATA].sort((a, b) => b - a)).result.comparisons),
    explain: () => `每张牌都要一路比到最左边：1 + 2 + … + 7 = ${insertionWorst(8)}，也就是 n(n−1)/2。`,
  },
];

/** The same eight cards dealt another way, sorted by the machine: what order does to the count. */
export type TrialKind = 'sorted' | 'reversed';
export interface Trial {
  readonly kind: TrialKind;
  /** Cards inserted so far, 0 … n−1. */
  readonly done: number;
}
export const trialInput = (kind: TrialKind): number[] => [...SORT_DATA].sort((a, b) => (kind === 'sorted' ? a - b : b - a));
const trials = new Map<TrialKind, EventOf<'pass'>[]>();
export function trialPasses(kind: TrialKind): EventOf<'pass'>[] {
  let p = trials.get(kind);
  if (!p) trials.set(kind, (p = eventsOf(insertionTrace(trialInput(kind)).events, 'pass')));
  return p;
}
/** Comparisons made in each pass, in order. */
export const perPass = (passes: readonly EventOf<'pass'>[]): number[] => passes.map((p, k) => p.comparisons - (passes[k - 1]?.comparisons ?? 0));
/** Comparisons a hand makes that carries card `pass` left until it rests at `at`. */
export const comparesTo = (pass: number, at: number): number => pass - at + (at > 0 ? 1 : 0);

export interface SortState {
  readonly quiz: Quiz;
  readonly array: readonly number[];
  /** Next pass to play, 1 … n−1; n means sorted. */
  readonly pass: number;
  readonly mistakes: number;
  readonly wrong: number | null;
  readonly trial: Trial | null;
}

export type SortAction = { readonly type: 'insert'; readonly at: number } | { readonly type: 'trial'; readonly kind: TrialKind | null } | { readonly type: 'trialStep' } | QuizAction;

export function sortFinished(s: SortState): boolean {
  return s.pass >= SORT_DATA.length;
}

/** Pass 3 waits for its prediction. */
export function passBlocked(s: SortState): boolean {
  return s.pass === PREDICT_PASS && !isRevealed(s.quiz, 'pass3');
}

export function createSortState(draft?: unknown): SortState {
  const base: SortState = { quiz: {}, array: [...SORT_DATA], pass: 1, mistakes: 0, wrong: null, trial: null };
  if (!draft || typeof draft !== 'object') return base;
  const d = draft as Record<string, unknown>;
  const quiz = sanitizeQuiz(d.quiz, SORT_QUESTIONS);
  const pass = typeof d.pass === 'number' && Number.isInteger(d.pass) && d.pass >= 1 && d.pass <= SORT_DATA.length ? d.pass : 1;
  const ok = pass === 1 || (pass <= PREDICT_PASS || isRevealed(quiz, 'pass3'));
  const p = ok ? pass : 1;
  const array = p === 1 ? [...SORT_DATA] : [...sortPasses()[p - 2].array];
  const mistakes = typeof d.mistakes === 'number' && Number.isInteger(d.mistakes) && d.mistakes >= 0 ? Math.min(99, d.mistakes) : 0;
  return { quiz, array, pass: p, mistakes, wrong: null, trial: null };
}

export function serializeSortDraft(s: SortState): unknown {
  return { quiz: s.quiz, pass: s.pass, mistakes: s.mistakes };
}

export function reduceSort(state: SortState, action: SortAction): SortState {
  if (isQuizAction(action)) {
    const quiz = reduceQuiz(state.quiz, action, SORT_QUESTIONS);
    return quiz === state.quiz ? state : { ...state, quiz };
  }
  // trials wait until the course's row is in order and the worst case has been guessed
  if (action.type === 'trial') return !sortFinished(state) || !isRevealed(state.quiz, 'worst') ? state : { ...state, trial: action.kind ? { kind: action.kind, done: 0 } : null };
  if (action.type === 'trialStep') return state.trial && state.trial.done < SORT_DATA.length - 1 ? { ...state, trial: { ...state.trial, done: state.trial.done + 1 } } : state;
  if (action.type !== 'insert' || sortFinished(state) || passBlocked(state)) return state;
  const expected = sortPasses()[state.pass - 1];
  const next = insertByHand(state.array, state.pass, action.at);
  if (!next) return state;
  if (action.at !== expected.insertAt || next.join() !== expected.array.join()) return { ...state, mistakes: state.mistakes + 1, wrong: action.at };
  return { ...state, array: next, pass: state.pass + 1, wrong: null };
}

export function gradeSort(state: SortState): GradeResult {
  const passes = sortPasses();
  const done = sortFinished(state) && state.array.join() === passes[passes.length - 1].array.join();
  const checks = [
    { label: '亲手做完每一趟插入', passed: done, detail: done ? `${passes.length} 趟全部插对，失误 ${state.mistakes} 次` : `做到第 ${state.pass} 趟` },
    ...quizChecks(SORT_QUESTIONS, state.quiz),
  ];
  const passed = checks.every((c) => c.passed);
  return {
    passed,
    summary: passed ? '排好了，三个预测都对' : !done ? '还没排完' : '还有预测没答对',
    checks,
    stars: passed ? starsFromMistakes(state.mistakes + quizRetries(SORT_QUESTIONS, state.quiz)) : undefined,
    metrics: [
      { label: '比较', value: String(insertionTrace(SORT_DATA).result.comparisons) },
      { label: '插错', value: String(state.mistakes) },
    ],
    focus: done ? undefined : { kind: 'pass', pass: state.pass },
  };
}

export function sortDemo(state: SortState): TimedAction<SortAction>[] {
  const steps: TimedAction<SortAction>[] = [];
  const wrap = (a: QuizAction): SortAction => a;
  const passes = sortPasses();
  for (let p = state.pass; p <= passes.length; p += 1) {
    if (p === PREDICT_PASS) steps.push(...answerSteps(SORT_QUESTIONS[0], state.quiz, 1500, `先预测第 ${PREDICT_PASS} 趟：只有 ${passes[p - 1].picked} 会移动，插到它该去的位置。`, wrap));
    const e = passes[p - 1];
    steps.push({ action: { type: 'insert', at: e.insertAt }, delayMs: p === state.pass ? 1500 : 2200, caption: `第 ${p} 趟：抽出 ${e.picked}，往左比，比它大的都往后挪，插到第 ${e.insertAt + 1} 个位置。` });
  }
  steps.push(...answerSteps(SORT_QUESTIONS[1], state.quiz, 2000, '数一数每趟比较了几次：碰到不比自己大的那一次也算。', wrap));
  steps.push(...answerSteps(SORT_QUESTIONS[2], state.quiz, 2000, '倒序时每张牌都要比到最左边：1 + 2 + … + 7。', wrap));
  return steps;
}
