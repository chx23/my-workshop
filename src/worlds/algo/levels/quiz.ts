import type { GradeCheck, TimedAction } from '../../../platform/contracts.ts';

/**
 * "Predict, then verify": a question is answered, then committed. Committing locks the
 * prediction and unlocks the replay that shows the truth; a wrong prediction can be retried,
 * which clears it and costs a star. Expected answers are never stored: every check recomputes
 * them with the engine (`expected()`), so grading and the panel always agree with the replay.
 */

export type AnswerKind = 'number' | 'sequence' | 'text' | 'choice';

export interface QuizQuestion {
  readonly id: string;
  readonly prompt: string;
  readonly kind: AnswerKind;
  /** For `choice`, the buttons offered (value is what gets compared). */
  readonly options?: readonly { readonly value: string; readonly label: string }[];
  readonly placeholder?: string;
  readonly unit?: string;
  /** Room in the panel's field, in characters, when the answer is a long one. */
  readonly chars?: number;
  /** Allowed absolute error for `number` answers. */
  readonly tolerance?: number;
  /** Canonical expected answer, recomputed by the engine on every call. */
  readonly expected: () => string;
  /** One plain sentence shown after committing, explaining the answer. */
  readonly explain?: () => string;
}

export interface Slot {
  readonly value: string;
  readonly locked: boolean;
  readonly tries: number;
}

export type Quiz = Readonly<Record<string, Slot>>;

export type QuizAction =
  | { readonly type: 'answer'; readonly id: string; readonly value: string }
  | { readonly type: 'commit'; readonly id: string }
  | { readonly type: 'retry'; readonly id: string };

export const EMPTY_SLOT: Slot = { value: '', locked: false, tries: 0 };

const INFINITE = new Set(['∞', 'inf', 'infinite', '无穷', '停不下来', '死循环']);

export function normalize(kind: AnswerKind, raw: string): string {
  const t = raw.trim();
  switch (kind) {
    case 'number': {
      if (INFINITE.has(t.toLowerCase())) return '∞';
      const n = Number(t.replace(/[,，\s]/g, ''));
      return t !== '' && Number.isFinite(n) ? String(n) : '';
    }
    case 'sequence':
      return t
        .split(/[\s,，、;；]+/)
        .filter(Boolean)
        .map((tok) => tok.toUpperCase().replace(/^0X(?=[0-9A-F])/, ''))
        .join(' ');
    case 'text':
    case 'choice':
      return t.toUpperCase();
  }
}

export function isCorrect(q: QuizQuestion, value: string): boolean {
  const got = normalize(q.kind, value);
  const want = normalize(q.kind, q.expected());
  if (got === '') return false;
  if (q.kind === 'number' && q.tolerance !== undefined && got !== '∞' && want !== '∞') return Math.abs(Number(got) - Number(want)) <= q.tolerance + 1e-12;
  return got === want;
}

export function slotOf(quiz: Quiz, id: string): Slot {
  return quiz[id] ?? EMPTY_SLOT;
}

export function isQuizAction(a: { readonly type: string }): a is QuizAction {
  return a.type === 'answer' || a.type === 'commit' || a.type === 'retry';
}

export function reduceQuiz(quiz: Quiz, action: QuizAction, questions: readonly QuizQuestion[]): Quiz {
  const q = questions.find((x) => x.id === action.id);
  if (!q) return quiz;
  const s = slotOf(quiz, q.id);
  switch (action.type) {
    case 'answer':
      return s.locked ? quiz : { ...quiz, [q.id]: { ...s, value: action.value.slice(0, 80) } };
    case 'commit':
      return s.locked || normalize(q.kind, s.value) === '' ? quiz : { ...quiz, [q.id]: { ...s, locked: true } };
    case 'retry':
      return !s.locked || isCorrect(q, s.value) ? quiz : { ...quiz, [q.id]: { value: '', locked: false, tries: s.tries + 1 } };
  }
}

export function isRevealed(quiz: Quiz, id: string): boolean {
  return slotOf(quiz, id).locked;
}

export function quizDone(questions: readonly QuizQuestion[], quiz: Quiz): boolean {
  return questions.every((q) => slotOf(quiz, q.id).locked && isCorrect(q, slotOf(quiz, q.id).value));
}

export function quizRetries(questions: readonly QuizQuestion[], quiz: Quiz): number {
  return questions.reduce((n, q) => n + slotOf(quiz, q.id).tries, 0);
}

export function quizChecks(questions: readonly QuizQuestion[], quiz: Quiz): GradeCheck[] {
  return questions.map((q) => {
    const s = slotOf(quiz, q.id);
    const ok = s.locked && isCorrect(q, s.value);
    return {
      label: q.prompt,
      passed: ok,
      detail: !s.locked ? (s.value ? '填了但还没盖章确认' : '还没有预测') : ok ? `预测 ${s.value} 正确` : `你预测 ${s.value}，算出来不是这个，点「再试一次」`,
    };
  });
}

/** Stars from retries: none 3, one 2, more 1. */
export function starsFromMistakes(mistakes: number): number {
  return mistakes === 0 ? 3 : mistakes === 1 ? 2 : 1;
}

export function sanitizeQuiz(draft: unknown, questions: readonly QuizQuestion[]): Quiz {
  if (!draft || typeof draft !== 'object') return {};
  const out: Record<string, Slot> = {};
  for (const q of questions) {
    const s = (draft as Record<string, unknown>)[q.id];
    if (!s || typeof s !== 'object') continue;
    const r = s as Record<string, unknown>;
    if (typeof r.value !== 'string') continue;
    const tries = typeof r.tries === 'number' && Number.isInteger(r.tries) && r.tries >= 0 ? Math.min(r.tries, 99) : 0;
    const value = r.value.slice(0, 80);
    out[q.id] = { value, locked: r.locked === true && normalize(q.kind, value) !== '', tries };
  }
  return out;
}

/**
 * Demo steps for one question: clear a wrong locked answer, type the engine's answer, commit.
 * `delayMs` is the pause before typing.
 */
export function answerSteps<A>(q: QuizQuestion, quiz: Quiz, delayMs: number, caption: string, wrap: (a: QuizAction) => A): TimedAction<A>[] {
  const s = slotOf(quiz, q.id);
  const steps: TimedAction<A>[] = [];
  if (s.locked && isCorrect(q, s.value)) return steps;
  if (s.locked) steps.push({ action: wrap({ type: 'retry', id: q.id }), delayMs: 400, caption: '先清掉之前的错误预测。' });
  steps.push({ action: wrap({ type: 'answer', id: q.id, value: q.expected() }), delayMs, caption });
  steps.push({ action: wrap({ type: 'commit', id: q.id }), delayMs: 900, caption: `确认预测：${q.expected()}。` });
  return steps;
}
