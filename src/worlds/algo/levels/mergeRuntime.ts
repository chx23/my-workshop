import type { GradeResult, TimedAction } from '../../../platform/contracts.ts';
import { mergeTrace } from '../engine/files.ts';
import { eventsOf, type EventOf } from '../engine/steps.ts';
import { answerSteps, isQuizAction, isRevealed, quizChecks, quizRetries, reduceQuiz, sanitizeQuiz, starsFromMistakes, type Quiz, type QuizAction, type QuizQuestion } from './quiz.ts';

/**
 * FS01: two sorted sequential files on tape are merged into a third in one pass. The player
 * is the merge loop: at every step they say which file's current record goes to the output.
 * Each choice is checked against the next `take` event of the engine's merge stream.
 */

export const FILE_A: readonly number[] = [12, 25, 31, 47, 58];
export const FILE_B: readonly number[] = [9, 20, 33, 34, 60, 72];
/** Interleaved keys: the last two records left lie one in each file, so all but one is compared. */
const WORST_A = [1, 3, 5, 7, 11];
const WORST_B = [2, 4, 6, 8, 10, 12];

/** The first file dropped on the floor and picked up in any order. */
export const MIXED_A: readonly number[] = [31, 12, 58, 25, 47];

export const mergeTakes = (): EventOf<'take'>[] => eventsOf(mergeTrace(FILE_A, FILE_B).events, 'take');
export const mixedTakes = (): EventOf<'take'>[] => eventsOf(mergeTrace(MIXED_A, FILE_B).events, 'take');

export const MERGE_QUESTIONS: readonly QuizQuestion[] = [
  {
    id: 'comps',
    prompt: '合并开始前先预测：把这两个文件合并成一个，一共要比较几次？',
    kind: 'number',
    unit: '次',
    expected: () => String(mergeTrace(FILE_A, FILE_B).result.comparisons),
    explain: () => '每比较一次输出一条；文件 1 的 58 输出后它就读完了，文件 2 剩下的 60、72 直接抄过去，不用再比。',
  },
  {
    id: 'worst',
    prompt: `一个文件 ${WORST_A.length} 条、另一个 ${WORST_B.length} 条，最坏情况下要比较几次？`,
    kind: 'number',
    unit: '次',
    expected: () => String(mergeTrace(WORST_A, WORST_B).result.comparisons),
    explain: () => '每比一次就输出一条，只有最后剩下的那一条不用比，所以最坏是 m + n − 1 次。',
  },
];

export interface MergeState {
  readonly quiz: Quiz;
  readonly takes: readonly (0 | 1)[];
  readonly mistakes: number;
  readonly wrong: 0 | 1 | null;
  /** Records taken in the trial with an unsorted first file; null when no trial is on. */
  readonly trial: number | null;
}

export type MergeAction = { readonly type: 'take'; readonly from: 0 | 1 } | { readonly type: 'mix'; readonly on: boolean } | { readonly type: 'mixStep' } | QuizAction;

export const mergeOpen = (s: MergeState) => isRevealed(s.quiz, 'comps');
export const mergeDone = (s: MergeState) => s.takes.length === FILE_A.length + FILE_B.length;

export function pointers(takes: readonly (0 | 1)[]): [number, number] {
  return [takes.filter((t) => t === 0).length, takes.filter((t) => t === 1).length];
}

/** What the belts show: the two files as they stand and the records taken so far. */
export function mergeRun(s: MergeState) {
  const mixed = s.trial !== null;
  return { files: [mixed ? MIXED_A : FILE_A, FILE_B] as const, takes: (mixed ? mixedTakes() : mergeTakes()).slice(0, s.trial ?? s.takes.length) };
}
/** The merged file, as far as it has got. */
export const mergedKeys = (s: MergeState): number[] => mergeTakes().slice(0, s.takes.length).map((t) => t.key);

export function createMergeState(draft?: unknown): MergeState {
  const base: MergeState = { quiz: {}, takes: [], mistakes: 0, wrong: null, trial: null };
  if (!draft || typeof draft !== 'object') return base;
  const d = draft as Record<string, unknown>;
  const quiz = sanitizeQuiz(d.quiz, MERGE_QUESTIONS);
  const want = mergeTakes();
  const takes: (0 | 1)[] = [];
  if (isRevealed(quiz, 'comps') && Array.isArray(d.takes)) for (const t of d.takes) {
    if (takes.length >= want.length || t !== want[takes.length].from) break;
    takes.push(t);
  }
  const mistakes = typeof d.mistakes === 'number' && Number.isInteger(d.mistakes) && d.mistakes >= 0 ? Math.min(99, d.mistakes) : 0;
  return { quiz, takes, mistakes, wrong: null, trial: null };
}

export const serializeMergeDraft = (s: MergeState): unknown => ({ quiz: s.quiz, takes: s.takes, mistakes: s.mistakes });

export function reduceMerge(state: MergeState, action: MergeAction): MergeState {
  if (isQuizAction(action)) {
    const quiz = reduceQuiz(state.quiz, action, MERGE_QUESTIONS);
    return quiz === state.quiz ? state : { ...state, quiz };
  }
  if (action.type === 'mix') return mergeDone(state) && action.on === (state.trial === null) ? { ...state, trial: action.on ? 0 : null } : state;
  if (action.type === 'mixStep') return state.trial !== null && state.trial < mixedTakes().length ? { ...state, trial: state.trial + 1 } : state;
  if (action.type !== 'take' || !mergeOpen(state) || mergeDone(state)) return state;
  const next = mergeTakes()[state.takes.length];
  const [i, j] = pointers(state.takes);
  if ((action.from === 0 && i >= FILE_A.length) || (action.from === 1 && j >= FILE_B.length)) return { ...state, mistakes: state.mistakes + 1, wrong: action.from };
  if (next.from !== action.from) return { ...state, mistakes: state.mistakes + 1, wrong: action.from };
  return { ...state, takes: [...state.takes, action.from], wrong: null };
}

export function gradeMerge(state: MergeState): GradeResult {
  const want = mergeTakes();
  const done = mergeDone(state) && state.takes.every((t, k) => t === want[k].from);
  const out = want.slice(0, state.takes.length).map((t) => t.key);
  const checks = [
    { label: '一趟合并出有序的输出文件', passed: done, detail: done ? `输出 ${out.join(' ')}` : `已输出 ${out.length} 条：${out.join(' ') || '（还没有）'}` },
    ...quizChecks(MERGE_QUESTIONS, state.quiz),
  ];
  const passed = checks.every((c) => c.passed);
  return {
    passed,
    summary: passed ? '合并完成，比较次数预测正确' : !done ? '合并还没完成' : '还有预测没答对',
    checks,
    stars: passed ? starsFromMistakes(state.mistakes + quizRetries(MERGE_QUESTIONS, state.quiz)) : undefined,
    metrics: [{ label: '选错', value: String(state.mistakes) }],
  };
}

export function mergeDemo(state: MergeState): TimedAction<MergeAction>[] {
  const s: TimedAction<MergeAction>[] = [];
  const wrap = (a: QuizAction): MergeAction => a;
  s.push(...answerSteps(MERGE_QUESTIONS[0], state.quiz, 1600, '每比较一次就输出一条，直到某个文件读完；剩下的直接抄。', wrap));
  mergeTakes()
    .slice(state.takes.length)
    .forEach((t, k) => s.push({ action: { type: 'take', from: t.from }, delayMs: k === 0 ? 1200 : 1500, caption: t.note }));
  s.push(...answerSteps(MERGE_QUESTIONS[1], state.quiz, 2200, '每比一次输出一条，只有最后一条不用比：5 + 6 − 1 = 10 次。', wrap));
  return s;
}
