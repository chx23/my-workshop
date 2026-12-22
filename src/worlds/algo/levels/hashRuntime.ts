import type { GradeResult, TimedAction } from '../../../platform/contracts.ts';
import { bucketOf, collisionCount, hashTrace, moreKeys, noCollisionProbability, type HashResult } from '../engine/hashing.ts';
import { clampCursor } from '../engine/steps.ts';
import { answerSteps, isQuizAction, isRevealed, quizChecks, quizRetries, reduceQuiz, sanitizeQuiz, starsFromMistakes, type Quiz, type QuizAction, type QuizQuestion } from './quiz.ts';

/**
 * FS02: the slides' division hashing. Twelve keys (nine multiples of 5 plus 14, 54, 94) go
 * into 40 buckets, then into 41. The player predicts collisions before each replay may run;
 * the multiples of 5 bunch up under 40 buckets and spread out under the prime 41.
 */

export const KEYS: readonly number[] = [80, 85, 90, 95, 100, 105, 110, 115, 120, 14, 54, 94];
export const SIZES = [40, 41] as const;
export type BucketCount = (typeof SIZES)[number];
export const BIRTHDAY_K = 8;

export const HASH_QUESTIONS: readonly QuizQuestion[] = [
  { id: 'c40', prompt: `把 ${KEYS.join('、')} 依次放进 40 个桶（余数 = 桶号），会发生几次冲突？`, kind: 'number', unit: '次', expected: () => String(collisionCount(KEYS, 40)), explain: () => '120 和 80 都余 0；14、54、94 都余 14。' },
  { id: 'b54', prompt: '换成 41 个桶，54 落进几号桶？', kind: 'number', unit: '号', expected: () => String(bucketOf(54, 41)), explain: () => '54 − 41 = 13。' },
  { id: 'c41', prompt: '41 个桶时，这 12 个关键字会发生几次冲突？', kind: 'number', unit: '次', expected: () => String(collisionCount(KEYS, 41)), explain: () => '41 是质数，5 的倍数不再挤在一起；只剩 54 和 95 都余 13。' },
  {
    id: 'birthday',
    prompt: `哈希函数很均匀时，前 ${BIRTHDAY_K} 条记录放进 41 个桶都不冲突的概率是多少？（保留三位小数）`,
    kind: 'number',
    tolerance: 0.005,
    expected: () => noCollisionProbability(41, BIRTHDAY_K).toFixed(3),
    explain: () => '41/41 × 40/41 × … × 34/41 ≈ 0.482：桶比记录多得多，冲突仍然有一半以上的可能。',
  },
];

const GATE: Record<BucketCount, string> = { 40: 'c40', 41: 'c41' };

export interface HashState {
  readonly quiz: Quiz;
  readonly size: BucketCount;
  readonly cursor: number;
  readonly seen: readonly BucketCount[];
  /** Free play once both predictions are in: any number of buckets, and more records. */
  readonly probe: number | null;
  readonly load: number;
  /** The record being looked for. */
  readonly find: number | null;
}

export type HashAction =
  | { readonly type: 'size'; readonly size: BucketCount }
  | { readonly type: 'cursor'; readonly cursor: number }
  | { readonly type: 'probe'; readonly n: number }
  | { readonly type: 'load'; readonly count: number }
  | { readonly type: 'find'; readonly key: number | null }
  | QuizAction;

export const PROBE_MIN = 2;
export const PROBE_MAX = 60;
export const LOAD_STEP = 20;
export const LOAD_MAX = 160;
const MORE = moreKeys(LOAD_MAX);
const REST = { probe: null, load: 0, find: null } as const;

export const hashOpen = (s: HashState, size: BucketCount = s.size) => isRevealed(s.quiz, GATE[size]);
export const hashEvents = (size: BucketCount) => hashTrace(KEYS, size).events;
export const freePlay = (s: HashState) => hashOpen(s, 40) && hashOpen(s, 41);
/** The buckets as they stand. `extra` are records that come in from elsewhere. */
export function hashTable(s: HashState, extra: readonly number[] = []): HashResult {
  const free = s.probe !== null || s.load > 0;
  return hashTrace([...(free ? KEYS : KEYS.slice(0, s.cursor)), ...extra, ...MORE.slice(0, s.load)], s.probe ?? s.size).result;
}
const isSize = (v: unknown): v is BucketCount => v === 40 || v === 41;

export function createHashState(draft?: unknown): HashState {
  const base: HashState = { quiz: {}, size: 40, cursor: 0, seen: [], ...REST };
  if (!draft || typeof draft !== 'object') return base;
  const d = draft as Record<string, unknown>;
  const quiz = sanitizeQuiz(d.quiz, HASH_QUESTIONS);
  const seen = Array.isArray(d.seen) ? SIZES.filter((n) => (d.seen as unknown[]).includes(n) && isRevealed(quiz, GATE[n])) : [];
  return { ...base, quiz, size: isSize(d.size) ? d.size : 40, seen };
}

export const serializeHashDraft = (s: HashState): unknown => ({ quiz: s.quiz, size: s.size, seen: s.seen });

export function reduceHash(state: HashState, action: HashAction): HashState {
  if (isQuizAction(action)) {
    const quiz = reduceQuiz(state.quiz, action, HASH_QUESTIONS);
    if (quiz === state.quiz) return state;
    // a second guess about 40 or 41 buckets needs that ring on the floor, not one of the player's own size
    if (action.type !== 'retry' || action.id === 'birthday') return { ...state, quiz };
    return { ...state, ...REST, quiz, size: action.id === 'c40' ? 40 : 41, cursor: 0 };
  }
  switch (action.type) {
    case 'size':
      if (!isSize(action.size)) return state;
      if (action.size === state.size) return state.probe === null && !state.load ? state : { ...state, ...REST };
      return { ...state, ...REST, size: action.size, cursor: 0 };
    case 'cursor': {
      if (!hashOpen(state)) return state;
      const cursor = clampCursor(action.cursor, KEYS.length);
      if (cursor === state.cursor) return state;
      const seen = cursor === KEYS.length && !state.seen.includes(state.size) ? [...state.seen, state.size] : state.seen;
      return { ...state, ...REST, cursor, seen };
    }
    case 'probe': {
      if (!freePlay(state) || !Number.isInteger(action.n) || action.n < PROBE_MIN || action.n > PROBE_MAX) return state;
      if (!isSize(action.n)) return { ...state, probe: action.n, find: null };
      // a size that was filled before comes back full
      const back = reduceHash(state, { type: 'size', size: action.n });
      return { ...back, load: state.load, cursor: state.seen.includes(action.n) ? KEYS.length : back.cursor };
    }
    case 'load': {
      const load = Math.min(LOAD_MAX, Math.max(0, Math.round(action.count / LOAD_STEP) * LOAD_STEP));
      return freePlay(state) && load !== state.load ? { ...state, load, find: null } : state;
    }
    case 'find':
      return action.key === state.find ? state : { ...state, find: action.key };
    default:
      return state;
  }
}

export function gradeHash(state: HashState): GradeResult {
  const checks = [
    ...SIZES.map((n) => ({ label: `看完 ${n} 个桶的分桶过程`, passed: state.seen.includes(n), detail: state.seen.includes(n) ? `${collisionCount(KEYS, n)} 次冲突` : '先预测，再把回放播完' })),
    ...quizChecks(HASH_QUESTIONS, state.quiz),
  ];
  const passed = checks.every((c) => c.passed);
  return {
    passed,
    summary: passed ? '两种桶数都验证过了' : `${checks.filter((c) => c.passed).length} / ${checks.length} 项完成`,
    checks,
    stars: passed ? starsFromMistakes(quizRetries(HASH_QUESTIONS, state.quiz)) : undefined,
  };
}

export function hashDemo(state: HashState): TimedAction<HashAction>[] {
  const s: TimedAction<HashAction>[] = [];
  const wrap = (a: QuizAction): HashAction => a;
  const play = (n: BucketCount) =>
    hashEvents(n).forEach((e, k) => s.push({ action: { type: 'cursor', cursor: k + 1 }, delayMs: k === 0 ? 700 : 650, caption: e.note }));
  if (state.size !== 40) s.push({ action: { type: 'size', size: 40 }, delayMs: 500, caption: '先用 40 个桶。' });
  s.push(...answerSteps(HASH_QUESTIONS[0], state.quiz, 1700, '算余数：80 和 120 都余 0，14、54、94 都余 14，一共 3 次冲突。', wrap));
  play(40);
  s.push({ action: { type: 'size', size: 41 }, delayMs: 1300, caption: '换成 41 个桶：41 是质数。' });
  s.push(...answerSteps(HASH_QUESTIONS[1], state.quiz, 1400, '54 ÷ 41 余 13。', wrap));
  s.push(...answerSteps(HASH_QUESTIONS[2], state.quiz, 1500, '5 的倍数散开了，只有 95 和 54 都余 13。', wrap));
  play(41);
  s.push(...answerSteps(HASH_QUESTIONS[3], state.quiz, 2000, '41/41 × 40/41 × … × 34/41 ≈ 0.482。', wrap));
  return s;
}
