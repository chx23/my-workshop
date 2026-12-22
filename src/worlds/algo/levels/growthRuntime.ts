import type { GradeResult, TimedAction } from '../../../platform/contracts.ts';
import { growthRatio, maxNWithin, steps, type GrowthId } from '../engine/growth.ts';
import { answerSteps, isQuizAction, isRevealed, quizChecks, quizDone, quizRetries, reduceQuiz, sanitizeQuiz, starsFromMistakes, type Quiz, type QuizAction, type QuizQuestion } from './quiz.ts';

/**
 * A05: the complexity terrain. The player sweeps n across the terrain with a slider and
 * predicts table entries and the largest input each class can handle in one second. All
 * expected values come from the growth engine.
 */

export const N_MIN = 1;
export const N_MAX = 40;
export const STEPS_PER_SECOND = 1e6;

export const GROWTH_QUESTIONS: readonly QuizQuestion[] = [
  { id: 'nlogn16', prompt: 'n = 16 时，n log₂n 是多少步？', kind: 'number', unit: '步', expected: () => String(steps('nlogn', 16)), explain: () => 'log₂16 = 4，16 × 4 = 64。' },
  { id: 'n2-16', prompt: 'n = 16 时，n² 是多少步？', kind: 'number', unit: '步', expected: () => String(steps('n2', 16)), explain: () => '16 × 16 = 256，已经是 n log₂n 的 4 倍。' },
  { id: 'exp-ratio', prompt: 'n 从 16 变成 32，2ⁿ 的步数变成原来的几倍？', kind: 'number', unit: '倍', expected: () => String(growthRatio('exp', 16, 32)), explain: () => '多 16 个数据，就要再乘 16 个 2：2¹⁶ = 65536 倍。n² 只会变成 4 倍。' },
  {
    id: 'max-n2',
    prompt: '电脑每秒做 10⁶ 步。n² 的算法在 1 秒内最多能处理多大的 n？',
    kind: 'number',
    expected: () => String(maxNWithin('n2', STEPS_PER_SECOND)),
    explain: () => `1000² = 10⁶。同样 1 秒，n 的算法能处理 100 万个，2ⁿ 的算法只能处理 ${maxNWithin('exp', STEPS_PER_SECOND)} 个。`,
  },
];

export interface GrowthState {
  readonly quiz: Quiz;
  readonly n: number;
}

export type GrowthAction = { readonly type: 'n'; readonly n: number } | QuizAction;

/** True while the model stands at a value one of the questions still asks for: it shows a "?" there. */
export const asked = (s: GrowthState, id: GrowthId): boolean => s.n === 16 && ((id === 'nlogn' && !isRevealed(s.quiz, 'nlogn16')) || (id === 'n2' && !isRevealed(s.quiz, 'n2-16')));

export function createGrowthState(draft?: unknown): GrowthState {
  const base: GrowthState = { quiz: {}, n: 8 };
  if (!draft || typeof draft !== 'object') return base;
  const d = draft as Record<string, unknown>;
  const n = typeof d.n === 'number' && Number.isInteger(d.n) && d.n >= N_MIN && d.n <= N_MAX ? d.n : 8;
  return { quiz: sanitizeQuiz(d.quiz, GROWTH_QUESTIONS), n };
}

export const serializeGrowthDraft = (s: GrowthState): unknown => ({ quiz: s.quiz, n: s.n });

export function reduceGrowth(state: GrowthState, action: GrowthAction): GrowthState {
  if (isQuizAction(action)) {
    const quiz = reduceQuiz(state.quiz, action, GROWTH_QUESTIONS);
    return quiz === state.quiz ? state : { ...state, quiz };
  }
  if (action.type === 'n') {
    const n = Math.max(N_MIN, Math.min(N_MAX, Math.round(action.n)));
    return n === state.n ? state : { ...state, n };
  }
  return state;
}

export function gradeGrowth(state: GrowthState): GradeResult {
  const checks = quizChecks(GROWTH_QUESTIONS, state.quiz);
  const passed = quizDone(GROWTH_QUESTIONS, state.quiz);
  return {
    passed,
    summary: passed ? '四个增长量全部算对' : `${checks.filter((c) => c.passed).length} / 4 个预测正确`,
    checks,
    stars: passed ? starsFromMistakes(quizRetries(GROWTH_QUESTIONS, state.quiz)) : undefined,
  };
}

export function growthDemo(state: GrowthState): TimedAction<GrowthAction>[] {
  const s: TimedAction<GrowthAction>[] = [];
  const wrap = (a: QuizAction): GrowthAction => a;
  const sweep = (from: number, to: number, caption: string) => {
    const dir = to > from ? 1 : -1;
    for (let n = from + dir, k = 0; dir > 0 ? n <= to : n >= to; n += dir, k += 1) s.push({ action: { type: 'n', n }, delayMs: k === 0 ? 900 : 160, caption });
  };
  sweep(state.n, 16, '把 n 推到 16：平原上的 log n 和 n 几乎没动，n² 已经立起来，2ⁿ 冲出了天花板。');
  s.push(...answerSteps(GROWTH_QUESTIONS[0], state.quiz, 1600, 'n log₂n：16 × log₂16 = 16 × 4。', wrap));
  s.push(...answerSteps(GROWTH_QUESTIONS[1], state.quiz, 1400, 'n²：16 × 16。', wrap));
  sweep(16, 32, '继续推到 32：n² 变成 4 倍，2ⁿ 变成 65536 倍。');
  s.push(...answerSteps(GROWTH_QUESTIONS[2], state.quiz, 1600, '2³² ÷ 2¹⁶ = 2¹⁶ = 65536。', wrap));
  s.push(...answerSteps(GROWTH_QUESTIONS[3], state.quiz, 2000, '1 秒 10⁶ 步：n² ≤ 10⁶，n 最大是 1000。', wrap));
  return s;
}
