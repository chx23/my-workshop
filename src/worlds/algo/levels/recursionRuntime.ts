import type { GradeResult, TimedAction } from '../../../platform/contracts.ts';
import { FACTORIAL, FIBONACCI, MYSTERY, TEST1, TEST2, recursionTrace, type RecursiveProgram } from '../engine/recursion.ts';
import { clampCursor, type StepEvent, type Trace } from '../engine/steps.ts';
import type { RecursionResult } from '../engine/recursion.ts';
import { answerSteps, isQuizAction, isRevealed, quizChecks, quizDone, quizRetries, reduceQuiz, sanitizeQuiz, starsFromMistakes, type Quiz, type QuizAction, type QuizQuestion } from './quiz.ts';

/**
 * A04: the textbook's Test1 / Test2 pair (print before vs after the recursive call), the
 * MysteryPrint exercise and factorial. For each program the player first predicts what it
 * prints (or how tall the stack gets); committing unlocks the replay of the engine's
 * call-frame trace, where the frame tower grows and unwinds and every print pops out.
 */

export const REC_PROGRAMS: readonly RecursiveProgram[] = [TEST1, TEST2, MYSTERY, FACTORIAL, FIBONACCI];
export type RecProgramId = 'test1' | 'test2' | 'mystery' | 'factorial' | 'fib';
const IDS = REC_PROGRAMS.map((p) => p.id) as RecProgramId[];
export const programOf = (id: RecProgramId): RecursiveProgram => REC_PROGRAMS.find((p) => p.id === id)!;

const cache = new Map<string, Trace<RecursionResult>>();
/** Engine trace of a program at its textbook argument (pure, cached per program). */
export function traceOf(id: RecProgramId): Trace<RecursionResult> {
  let t = cache.get(id);
  if (!t) {
    t = recursionTrace(programOf(id));
    cache.set(id, t);
  }
  return t;
}

export const REC_QUESTIONS: readonly QuizQuestion[] = [
  {
    id: 'test1',
    prompt: 'Test1(1) 先打印再递归。它依次打印出什么？',
    kind: 'sequence',
    placeholder: '例如 5 6 7',
    expected: () => traceOf('test1').result.output.join(' '),
    explain: () => '每一层先打印自己的 Count，再去调用下一层，所以从小到大。',
  },
  {
    id: 'test2',
    prompt: 'Test2(1) 只把两句换了顺序：先递归再打印。它打印出什么？',
    kind: 'sequence',
    placeholder: '用空格隔开',
    expected: () => traceOf('test2').result.output.join(' '),
    explain: () => '每一层都要等下一层做完才打印，最深的一层最先打印，所以倒过来。',
  },
  {
    id: 'mystery',
    prompt: 'MysteryPrint(3) 打印出什么？（课本第 5 章习题 34）',
    kind: 'sequence',
    placeholder: '用空格隔开',
    expected: () => traceOf('mystery').result.output.join(' '),
    explain: () => '去的路上打印 N（3、1），到底后每层回来时再打印 N + 1（0、2、4）。',
  },
  {
    id: 'factorial',
    prompt: 'Factorial(4) 执行时，栈上最多同时叠着几层调用？',
    kind: 'number',
    unit: '层',
    expected: () => String(traceOf('factorial').result.maxFrames),
    explain: () => 'n = 4、3、2、1、0 各一层：到基本项 n = 0 时塔最高，然后一层层返回 1、1、2、6、24。',
  },
];

export const QUESTION_OF: Partial<Record<RecProgramId, string>> = { test1: 'test1', test2: 'test2', mystery: 'mystery', factorial: 'factorial' };

export interface RecState {
  readonly quiz: Quiz;
  readonly program: RecProgramId;
  readonly cursor: number;
}

export type RecAction = { readonly type: 'program'; readonly id: RecProgramId } | { readonly type: 'cursor'; readonly cursor: number } | QuizAction;

/** The replay of a program opens once its prediction is committed (Fibonacci is free to explore). */
export function replayUnlocked(state: RecState, id: RecProgramId = state.program): boolean {
  const q = QUESTION_OF[id];
  return !q || isRevealed(state.quiz, q);
}

export function currentEvent(state: RecState): StepEvent | null {
  const ev = traceOf(state.program).events;
  return state.cursor > 0 ? ev[state.cursor - 1] : null;
}

export function createRecState(draft?: unknown): RecState {
  const base: RecState = { quiz: {}, program: 'test1', cursor: 0 };
  if (!draft || typeof draft !== 'object') return base;
  const d = draft as Record<string, unknown>;
  const program = IDS.includes(d.program as RecProgramId) ? (d.program as RecProgramId) : 'test1';
  return { quiz: sanitizeQuiz(d.quiz, REC_QUESTIONS), program, cursor: 0 };
}

export function serializeRecDraft(s: RecState): unknown {
  return { quiz: s.quiz, program: s.program };
}

export function reduceRec(state: RecState, action: RecAction): RecState {
  if (isQuizAction(action)) {
    const quiz = reduceQuiz(state.quiz, action, REC_QUESTIONS);
    return quiz === state.quiz ? state : { ...state, quiz };
  }
  switch (action.type) {
    case 'program':
      return IDS.includes(action.id) && action.id !== state.program ? { ...state, program: action.id, cursor: 0 } : state;
    case 'cursor': {
      if (!replayUnlocked(state)) return state;
      const cursor = clampCursor(action.cursor, traceOf(state.program).events.length);
      return cursor === state.cursor ? state : { ...state, cursor };
    }
    default:
      return state;
  }
}

export function gradeRec(state: RecState): GradeResult {
  const checks = quizChecks(REC_QUESTIONS, state.quiz);
  const passed = quizDone(REC_QUESTIONS, state.quiz);
  const retries = quizRetries(REC_QUESTIONS, state.quiz);
  const firstBad = REC_QUESTIONS.find((q, k) => !checks[k].passed);
  return {
    passed,
    summary: passed ? '四个递归程序全部预测正确' : `${checks.filter((c) => c.passed).length} / ${checks.length} 个预测正确`,
    checks,
    stars: passed ? starsFromMistakes(retries) : undefined,
    metrics: [{ label: '重试', value: String(retries) }],
    focus: firstBad ? { kind: 'program', id: firstBad.id } : undefined,
  };
}

/** Cursor positions just after each call / print / return (the beats worth watching). */
export function beats(id: RecProgramId): number[] {
  return traceOf(id)
    .events.map((e, k) => (e.kind === 'test' ? -1 : k + 1))
    .filter((k) => k > 0);
}

export function recDemo(state: RecState): TimedAction<RecAction>[] {
  const steps: TimedAction<RecAction>[] = [];
  const wrap = (a: QuizAction): RecAction => a;
  const plan: { id: RecProgramId; say: string; beat: number }[] = [
    { id: 'test1', say: 'Test1 先打印再递归：每层一进来就打印自己的 Count。', beat: 330 },
    { id: 'test2', say: 'Test2 先递归再打印：要等更深的层做完才轮到自己打印。', beat: 330 },
    { id: 'mystery', say: 'MysteryPrint 去的路上打印 N，回来的路上打印 N + 1。', beat: 380 },
    { id: 'factorial', say: 'Factorial(4) 一直调用到 n = 0 才开始返回，数一数塔最高几层。', beat: 380 },
  ];
  for (const p of plan) {
    const q = REC_QUESTIONS.find((x) => x.id === QUESTION_OF[p.id])!;
    steps.push({ action: { type: 'program', id: p.id }, delayMs: steps.length === 0 ? 900 : 1500, caption: p.say });
    steps.push(...answerSteps(q, state.quiz, 1800, `预测：${q.expected()}。`, wrap));
    const bs = beats(p.id);
    bs.forEach((c, k) => {
      const e = traceOf(p.id).events[c - 1];
      steps.push({ action: { type: 'cursor', cursor: c }, delayMs: k === 0 ? 700 : p.beat, caption: e.note });
    });
  }
  return steps;
}
