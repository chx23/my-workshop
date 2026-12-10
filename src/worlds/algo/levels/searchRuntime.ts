import type { GradeResult, TimedAction } from '../../../platform/contracts.ts';
import { binaryTrace, binaryWorstCase, makeShelf, sequentialTrace } from '../engine/search.ts';
import { eventsOf, type EventOf } from '../engine/steps.ts';
import { answerSteps, isQuizAction, quizChecks, quizDone, quizRetries, reduceQuiz, sanitizeQuiz, starsFromMistakes, type Quiz, type QuizAction, type QuizQuestion } from './quiz.ts';

/**
 * A02: a shelf of 30,000 sorted student records. The player runs the binary search by hand —
 * at every probe they say whether the target is before, at or after the middle record — and
 * then predicts the counts that make the course's "2.5 minutes vs 0.15 seconds" point.
 * Each pick is checked against the next `probe` event of the engine's binary-search stream.
 */

export const SHELF_SIZE = 30000;
export const SHELF = makeShelf(SHELF_SIZE);
export const TARGET_INDEX = 21377;
export const TARGET = SHELF[TARGET_INDEX];
export const MS_PER_COMPARE = 10;

export type Pick = 'left' | 'hit' | 'right';

export interface SearchState {
  readonly quiz: Quiz;
  /** Correct picks so far, one per probe of the engine trace. */
  readonly picks: readonly Pick[];
  readonly mistakes: number;
  /** The last rejected pick (cleared by the next correct one). */
  readonly wrong: Pick | null;
  /** Bumped to replay the sequential-search sweep on the stage. */
  readonly raceTick: number;
}

export type SearchAction = { readonly type: 'pick'; readonly pick: Pick } | { readonly type: 'race' } | QuizAction;

export const PICK_TEXT: Record<Pick, string> = { left: '在前半段', hit: '就是它', right: '在后半段' };

let probeCache: EventOf<'probe'>[] | null = null;
let seqCache: number | null = null;

/** The engine's binary-search probes for the target (pure function of constants, cached). */
export function binaryProbes(): EventOf<'probe'>[] {
  probeCache ??= eventsOf(binaryTrace(SHELF, TARGET).events, 'probe');
  return probeCache;
}

/** Entries the course's sequential search examines before it finds the target. */
export function sequentialCount(): number {
  seqCache ??= sequentialTrace(SHELF, TARGET).result.comparisons;
  return seqCache;
}

export const pickFor = (p: EventOf<'probe'>): Pick => (p.outcome === 'lt' ? 'left' : p.outcome === 'gt' ? 'right' : 'hit');

export function searchFinished(state: SearchState): boolean {
  return state.picks.length > 0 && state.picks[state.picks.length - 1] === 'hit';
}

export const SEARCH_QUESTIONS: readonly QuizQuestion[] = [
  {
    id: 'worst',
    prompt: `书架上有 ${SHELF_SIZE.toLocaleString('en-US')} 条记录。不管找哪一条，二分查找最多要比较几次？`,
    kind: 'number',
    unit: '次',
    expected: () => String(binaryWorstCase(SHELF_SIZE)),
    explain: () => `每比一次剩下的最多一半：30000 → 15000 → … → 1，减半 ${binaryWorstCase(SHELF_SIZE)} 次就到底了。`,
  },
  {
    id: 'seq',
    prompt: '你刚找到的那条记录排在第几本，顺序查找从第 1 本看起，要看多少条才能找到它？',
    kind: 'number',
    unit: '条',
    expected: () => String(sequentialCount()),
    explain: () => `顺序查找一条条往后看，排在第 ${TARGET_INDEX + 1} 本就得看 ${TARGET_INDEX + 1} 条。`,
  },
  {
    id: 'time',
    prompt: `每次比较要 ${MS_PER_COMPARE} 毫秒。二分查找最坏情况下一共要多少秒？`,
    kind: 'number',
    unit: '秒',
    tolerance: 0.0005,
    expected: () => String((binaryWorstCase(SHELF_SIZE) * MS_PER_COMPARE) / 1000),
    explain: () => '15 × 10 毫秒 = 0.15 秒；顺序查找平均要看 15000 条，是 150 秒，也就是 2.5 分钟。',
  },
];

export function createSearchState(draft?: unknown): SearchState {
  const base: SearchState = { quiz: {}, picks: [], mistakes: 0, wrong: null, raceTick: 0 };
  if (!draft || typeof draft !== 'object') return base;
  const d = draft as Record<string, unknown>;
  const probes = binaryProbes();
  const picks: Pick[] = [];
  if (Array.isArray(d.picks)) {
    for (const p of d.picks) {
      if (picks.length >= probes.length || p !== pickFor(probes[picks.length])) break;
      picks.push(p);
    }
  }
  const mistakes = typeof d.mistakes === 'number' && Number.isInteger(d.mistakes) && d.mistakes >= 0 ? Math.min(d.mistakes, 99) : 0;
  return { ...base, quiz: sanitizeQuiz(d.quiz, SEARCH_QUESTIONS), picks, mistakes };
}

export function serializeSearchDraft(s: SearchState): unknown {
  return { quiz: s.quiz, picks: s.picks, mistakes: s.mistakes };
}

export function reduceSearch(state: SearchState, action: SearchAction): SearchState {
  if (isQuizAction(action)) {
    const quiz = reduceQuiz(state.quiz, action, SEARCH_QUESTIONS);
    // Committing the sequential-search prediction plays the sweep that checks it.
    const race = action.type === 'commit' && action.id === 'seq' && quiz !== state.quiz;
    return quiz === state.quiz ? state : { ...state, quiz, raceTick: race ? state.raceTick + 1 : state.raceTick };
  }
  switch (action.type) {
    case 'pick': {
      if (searchFinished(state)) return state;
      const probe = binaryProbes()[state.picks.length];
      if (!probe) return state;
      if (pickFor(probe) !== action.pick) return { ...state, mistakes: state.mistakes + 1, wrong: action.pick };
      return { ...state, picks: [...state.picks, action.pick], wrong: null };
    }
    case 'race':
      return { ...state, raceTick: state.raceTick + 1 };
    default:
      return state;
  }
}

export function gradeSearch(state: SearchState): GradeResult {
  const probes = binaryProbes();
  const done = searchFinished(state) && state.picks.length === probes.length && state.picks.every((p, k) => p === pickFor(probes[k]));
  const checks = [
    {
      label: `用二分查找亲手找到学号 ${TARGET}`,
      passed: done,
      detail: done ? `${probes.length} 次比较就找到了` : `已经走了 ${state.picks.length} 步，还没找到`,
    },
    ...quizChecks(SEARCH_QUESTIONS, state.quiz),
  ];
  const passed = checks.every((c) => c.passed);
  const mistakes = state.mistakes + quizRetries(SEARCH_QUESTIONS, state.quiz);
  return {
    passed,
    summary: passed ? `${probes.length} 次比较找到 1 条，顺序查找要看 ${TARGET_INDEX + 1} 条` : !done ? '二分查找还没走完' : '还有预测没有答对',
    checks,
    stars: passed ? starsFromMistakes(mistakes) : undefined,
    metrics: [
      { label: '二分比较', value: String(probes.length) },
      { label: '判断失误', value: String(state.mistakes) },
    ],
    focus: done ? { kind: 'quiz' } : { kind: 'probe', step: state.picks.length },
  };
}

export function searchDemo(state: SearchState): TimedAction<SearchAction>[] {
  const steps: TimedAction<SearchAction>[] = [];
  const probes = binaryProbes();
  probes.slice(state.picks.length).forEach((p, k) => {
    steps.push({
      action: { type: 'pick', pick: pickFor(p) },
      delayMs: k === 0 ? 1600 : k < 4 ? 1900 : 1200,
      caption: k === 0 ? `先看正中间那本。${p.note}。` : p.note,
    });
  });
  const wrap = (a: QuizAction): SearchAction => a;
  const [worst, seq, time] = SEARCH_QUESTIONS;
  steps.push(...answerSteps(worst, state.quiz, 1600, '刚才 30000 条里找一条只用了十几次：每次砍掉一半，最多 15 次。', wrap));
  steps.push(...answerSteps(seq, state.quiz, 1500, `找到的这本排在第 ${TARGET_INDEX + 1} 本，顺序查找得从头看这么多条。`, wrap));
  steps.push(...answerSteps(time, state.quiz, 3200, '每次 10 毫秒：二分最坏 15 次，就是 0.15 秒。', wrap));
  return steps;
}
