import type { GradeResult, TimedAction } from '../../../platform/contracts.ts';
import { binaryTrace, binaryWorstCase, halvings, makeShelf, scanTrace, sequentialAverage, sequentialTrace } from '../engine/search.ts';
import { STUDENTS } from '../engine/students.ts';
import { eventsOf, type EventOf } from '../engine/steps.ts';
import { answerSteps, isQuizAction, quizChecks, quizDone, quizRetries, reduceQuiz, sanitizeQuiz, starsFromMistakes, type Quiz, type QuizAction, type QuizQuestion } from './quiz.ts';

/**
 * A02: a drawer of 30,000 sorted student cards. The player runs the binary search by hand —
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

/**
 * The warm-up with the eight cards of this class: the same two methods, small enough to turn
 * every card by hand. Binary search may also be let loose on the cards before they are sorted.
 * Never graded; the finished counts travel on to the last act.
 */
export interface Drill {
  readonly method: 'scan' | 'half';
  readonly sorted: boolean;
  /** Key of the student looked for. */
  readonly goal: number;
  /** Cards turned so far. */
  readonly turned: number;
}
/** Counts so far for one person among the sorted cards. Another person starts another tally. */
export interface Tally {
  readonly goal: number | null;
  readonly scan: number | null;
  readonly half: number | null;
}
/** The same person looked for both ways: only this pair can be compared. */
export interface Counts {
  readonly goal: number;
  readonly scan: number;
  readonly half: number;
}
export const DRILL: Drill = { method: 'scan', sorted: true, goal: 55, turned: 0 };
const MIXED = STUDENTS.map((s) => s.key);
const SORTED = [...MIXED].sort((a, b) => a - b);
export const drillCards = (d: Drill): readonly number[] => (d.sorted ? SORTED : MIXED);
export const drillTrace = (d: Drill) => (d.method === 'scan' ? scanTrace : binaryTrace)(drillCards(d), d.goal);
export const drillProbes = (d: Drill) => eventsOf(drillTrace(d).events, 'probe');
export const drillOver = (d: Drill) => d.turned >= drillProbes(d).length;
const countFor = (method: Drill['method'], goal: number) => drillProbes({ method, sorted: true, goal, turned: 0 }).length;
/** Comparisons for this class: what the player counted, or else what the engine counts for the first card asked for. */
export function classCounts(s: SearchState): Counts & { /** The player turned these cards. */ readonly own: boolean } {
  return s.counted ? { ...s.counted, own: true } : { goal: DRILL.goal, scan: countFor('scan', DRILL.goal), half: countFor('half', DRILL.goal), own: false };
}

export interface SearchState {
  readonly quiz: Quiz;
  /** Correct picks so far, one per probe of the engine trace. */
  readonly picks: readonly Pick[];
  readonly mistakes: number;
  /** The last rejected pick (cleared by the next correct one). */
  readonly wrong: Pick | null;
  /** Bumped to replay the sequential-search sweep on the stage. */
  readonly raceTick: number;
  readonly drill: Drill;
  readonly tally: Tally;
  /** The last person found both ways; goes on to the last act and into the keepsake. */
  readonly counted: Counts | null;
}

export type SearchAction =
  | { readonly type: 'pick'; readonly pick: Pick }
  | { readonly type: 'race' }
  | { readonly type: 'drill'; readonly set: Partial<Omit<Drill, 'turned'>> }
  | { readonly type: 'turn' }
  | QuizAction;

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

const probeWords = (p: EventOf<'probe'>) =>
  p.outcome === 'eq' ? `第 ${p.comparisons} 次：中间这张正是 ${TARGET}，找到了` : `第 ${p.comparisons} 次：剩 ${p.hi - p.lo + 1} 张，中间是 ${SHELF[p.index]}，目标${p.outcome === 'lt' ? '更小，去前半段' : '更大，去后半段'}`;

export function searchFinished(state: { readonly picks: readonly Pick[] }): boolean {
  return state.picks.length > 0 && state.picks[state.picks.length - 1] === 'hit';
}

const WORST = binaryWorstCase(SHELF_SIZE);
const HALVES = halvings(SHELF_SIZE);
/** 30000 → 15000 → 7500 → … → 1 */
const CHAIN = [SHELF_SIZE, ...HALVES.slice(0, 2), '…', HALVES[HALVES.length - 1]].join(' → ');
/** The other half of the hint: how the count comes out. */
export const WORST_WORDS = `减半 ${HALVES.length} 次只剩 1 张，这 1 张还要再比一次，最多 ${WORST} 次`;

/** Questions that cannot be answered yet, and what has to happen first. */
export const searchWaits = (s: { readonly picks: readonly Pick[] }): Readonly<Record<string, string>> => (searchFinished(s) ? {} : { seq: '这一题问的是你要找的那张卡片。先用二分查找找到它，再来答。' });

export const SEARCH_QUESTIONS: readonly QuizQuestion[] = [
  {
    id: 'worst',
    prompt: `抽屉里有 ${SHELF_SIZE.toLocaleString('en-US')} 张卡片。不管找哪一张，二分查找最多要比较几次？`,
    kind: 'number',
    unit: '次',
    expected: () => String(WORST),
    explain: () => `每比一次，剩下的最多是一半：${CHAIN}，${WORST_WORDS}。`,
  },
  {
    id: 'seq',
    prompt: '你刚找到的那张排在第几张？顺序查找从第 1 张看起，要看多少张才能找到它？',
    kind: 'number',
    unit: '张',
    expected: () => String(sequentialCount()),
    explain: () => `顺序查找一张张往后看，排在第 ${TARGET_INDEX + 1} 张就得看 ${TARGET_INDEX + 1} 张。`,
  },
  {
    id: 'time',
    prompt: `每次比较要 ${MS_PER_COMPARE} 毫秒。二分查找最坏情况下一共要多少秒？`,
    kind: 'number',
    unit: '秒',
    tolerance: 0.0005,
    expected: () => String((WORST * MS_PER_COMPARE) / 1000),
    explain: () => `${WORST} × ${MS_PER_COMPARE} 毫秒 = ${(WORST * MS_PER_COMPARE) / 1000} 秒；顺序查找平均要看 ${Math.floor(sequentialAverage(SHELF_SIZE))} 张，是 150 秒，也就是 2.5 分钟。`,
  },
];

export function createSearchState(draft?: unknown): SearchState {
  const base: SearchState = { quiz: {}, picks: [], mistakes: 0, wrong: null, raceTick: 0, drill: DRILL, tally: { goal: null, scan: null, half: null }, counted: null };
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
  // counts are kept only if the engine gets the same ones; older drafts did not say who was looked for
  const read = (v: unknown): Tally => {
    const t = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
    if (typeof t.goal !== 'number' || !MIXED.includes(t.goal)) return base.tally;
    const { goal } = t;
    const known = (m: Drill['method']) => (t[m] === countFor(m, goal) ? countFor(m, goal) : null);
    return { goal, scan: known('scan'), half: known('half') };
  };
  const quiz = sanitizeQuiz(d.quiz, SEARCH_QUESTIONS);
  const early = Object.keys(searchWaits({ picks })).filter((id) => quiz[id]);
  return {
    ...base,
    // answered before the card was found, which is no longer possible: the number stays, the stamp waits
    quiz: early.length ? { ...quiz, ...Object.fromEntries(early.map((id) => [id, { ...quiz[id], locked: false }])) } : quiz,
    picks,
    mistakes,
    tally: read(d.tally),
    counted: pairOf(read(d.counted)),
  };
}

const pairOf = ({ goal, scan, half }: Tally): Counts | null => (goal !== null && scan !== null && half !== null ? { goal, scan, half } : null);

export function serializeSearchDraft(s: SearchState): unknown {
  return { quiz: s.quiz, picks: s.picks, mistakes: s.mistakes, tally: s.tally, counted: s.counted };
}

export function reduceSearch(state: SearchState, action: SearchAction): SearchState {
  if (isQuizAction(action)) {
    if (searchWaits(state)[action.id]) return state;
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
    case 'drill': {
      const { method = state.drill.method, sorted = state.drill.sorted, goal = state.drill.goal } = action.set;
      if (!MIXED.includes(goal)) return state;
      return { ...state, drill: { method: method === 'half' ? 'half' : 'scan', sorted: Boolean(sorted), goal, turned: 0 } };
    }
    case 'turn': {
      if (drillOver(state.drill)) return state;
      const drill = { ...state.drill, turned: state.drill.turned + 1 };
      // unsorted cards, or two different people, give counts that say nothing about the two methods
      if (!drill.sorted || !drillOver(drill)) return { ...state, drill };
      const before: Tally = state.tally.goal === drill.goal ? state.tally : { goal: drill.goal, scan: null, half: null };
      const tally = { ...before, [drill.method]: drill.turned };
      return { ...state, drill, tally, counted: pairOf(tally) ?? state.counted };
    }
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
    summary: passed ? `${probes.length} 次比较找到 1 张，顺序查找要看 ${TARGET_INDEX + 1} 张` : !done ? '二分查找还没走完' : '还有预测没有答对',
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
      caption: `${k === 0 ? '先看正中间那张。' : ''}${probeWords(p)}。`,
    });
  });
  const wrap = (a: QuizAction): SearchAction => a;
  const [worst, seq, time] = SEARCH_QUESTIONS;
  steps.push(...answerSteps(worst, state.quiz, 1600, `刚才 ${SHELF_SIZE} 张里找一张只用了十几次：每次砍掉一半，${WORST_WORDS}。`, wrap));
  steps.push(...answerSteps(seq, state.quiz, 1500, `找到的这张排在第 ${TARGET_INDEX + 1} 张，顺序查找得从头看这么多张。`, wrap));
  steps.push(...answerSteps(time, state.quiz, 3200, `每次 ${MS_PER_COMPARE} 毫秒：二分最坏 ${WORST} 次，就是 ${(WORST * MS_PER_COMPARE) / 1000} 秒。`, wrap));
  return steps;
}
