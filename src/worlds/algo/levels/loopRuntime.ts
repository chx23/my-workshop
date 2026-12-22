import type { GradeResult, TimedAction } from '../../../platform/contracts.ts';
import { loopTrace, type LoopProgram, type LoopResult } from '../engine/loops.ts';
import { clampCursor, type Trace } from '../engine/steps.ts';
import { answerSteps, isQuizAction, isRevealed, quizChecks, quizDone, quizRetries, reduceQuiz, sanitizeQuiz, starsFromMistakes, type Quiz, type QuizAction, type QuizQuestion } from './quiz.ts';

/**
 * A01: four short loops, pretest (while) and posttest (repeat … until). For each one the
 * player predicts how many times the body runs — or that it never stops — and then walks the
 * token around the engine's flowchart trace to check.
 */

export interface LoopCase {
  readonly id: string;
  readonly program: LoopProgram;
  readonly note: string;
}

export const LOOP_CASES: readonly LoopCase[] = [
  { id: 'c1', program: { kind: 'while', init: 1, op: 'not', limit: 7, step: 3 }, note: '教材第 11 版第 5 章习题 28' },
  { id: 'c2', program: { kind: 'while', init: 1, op: 'not', limit: 6, step: 3 }, note: '同一题，把 7 改成 6' },
  { id: 'c3', program: { kind: 'while', init: 9, op: '<', limit: 7, step: 1 }, note: '一开始条件就不成立' },
  { id: 'c4', program: { kind: 'repeat', init: 9, op: '>=', limit: 7, step: 1 }, note: '同样的起点，换成 repeat' },
];

const traces = new Map<string, Trace<LoopResult>>();
export function caseTrace(k: number): Trace<LoopResult> {
  const c = LOOP_CASES[k];
  let t = traces.get(c.id);
  if (!t) {
    t = loopTrace(c.program);
    traces.set(c.id, t);
  }
  return t;
}

const OPTIONS = [
  { value: '0', label: '0 次' },
  { value: '1', label: '1 次' },
  { value: '2', label: '2 次' },
  { value: '3', label: '3 次' },
  { value: '∞', label: '停不下来' },
];

export const LOOP_QUESTIONS: readonly QuizQuestion[] = LOOP_CASES.map((c, k) => ({
  id: c.id,
  prompt: `第 ${k + 1} 段（${c.note}）：循环体执行几次？`,
  kind: 'choice' as const,
  options: OPTIONS,
  expected: () => {
    const r = caseTrace(k).result;
    return r.halted ? String(r.bodyRuns) : '∞';
  },
  explain: () => {
    const r = caseTrace(k).result;
    if (!r.halted) return `Count 依次是 ${r.printed.slice(0, 4).join('、')}…，永远等不到条件变化，循环停不下来。`;
    if (c.program.kind === 'repeat') return `repeat 先做一遍循环体再判断，所以至少执行 1 次；这里执行了 ${r.bodyRuns} 次。`;
    return r.bodyRuns === 0 ? 'while 先判断：一上来条件就不成立，循环体一次也不执行。' : `打印 ${r.printed.join('、')}，然后 Count 变成 ${c.program.init + r.bodyRuns * c.program.step}，条件不再成立。`;
  },
}));

export interface LoopState {
  readonly quiz: Quiz;
  readonly caseIndex: number;
  readonly cursor: number;
  /** The player's own setting of the end mark and the stride; null while the course's loop runs. */
  readonly own: { readonly limit: number; readonly step: number } | null;
}

export type LoopAction =
  | { readonly type: 'case'; readonly index: number }
  | { readonly type: 'cursor'; readonly cursor: number }
  | { readonly type: 'own'; readonly limit?: number; readonly step?: number }
  | QuizAction;

/** The loop on the track: the course's, or the same one with the wheels turned by hand. */
export function liveProgram(s: LoopState): LoopProgram {
  const p = LOOP_CASES[s.caseIndex].program;
  return s.own ? { ...p, ...s.own } : p;
}
export function liveTrace(s: LoopState): Trace<LoopResult> {
  return s.own ? loopTrace(liveProgram(s)) : caseTrace(s.caseIndex);
}

export const loopUnlocked = (s: LoopState, k = s.caseIndex) => isRevealed(s.quiz, LOOP_CASES[k].id);

export function createLoopState(draft?: unknown): LoopState {
  const base: LoopState = { quiz: {}, caseIndex: 0, cursor: 0, own: null };
  if (!draft || typeof draft !== 'object') return base;
  const d = draft as Record<string, unknown>;
  const caseIndex = typeof d.caseIndex === 'number' && Number.isInteger(d.caseIndex) && d.caseIndex >= 0 && d.caseIndex < LOOP_CASES.length ? d.caseIndex : 0;
  return { quiz: sanitizeQuiz(d.quiz, LOOP_QUESTIONS), caseIndex, cursor: 0, own: null };
}

export const serializeLoopDraft = (s: LoopState): unknown => ({ quiz: s.quiz, caseIndex: s.caseIndex });

export function reduceLoop(state: LoopState, action: LoopAction): LoopState {
  if (isQuizAction(action)) {
    const quiz = reduceQuiz(state.quiz, action, LOOP_QUESTIONS);
    if (quiz === state.quiz) return state;
    const k = LOOP_CASES.findIndex((c) => c.id === action.id);
    // Working on a question brings its flowchart to the stage, and a second guess is about the
    // loop as the question has it, not about the player's own end mark and stride.
    return k !== state.caseIndex || action.type === 'retry' ? { quiz, caseIndex: k, cursor: 0, own: null } : { ...state, quiz };
  }
  switch (action.type) {
    case 'case':
      return action.index >= 0 && action.index < LOOP_CASES.length && (action.index !== state.caseIndex || state.own) ? { ...state, caseIndex: action.index, cursor: 0, own: null } : state;
    case 'cursor': {
      if (!loopUnlocked(state)) return state;
      const cursor = clampCursor(action.cursor, liveTrace(state).events.length);
      return cursor === state.cursor ? state : { ...state, cursor };
    }
    case 'own': {
      // only after the prediction: before it, turning a wheel would give the answer away
      if (!loopUnlocked(state)) return state;
      const now = liveProgram(state);
      const whole = (v: number | undefined, lo: number, fallback: number) => (v === undefined || !Number.isInteger(v) ? fallback : Math.max(lo, Math.min(9, v)));
      return { ...state, own: { limit: whole(action.limit, 0, now.limit), step: whole(action.step, 0, now.step) }, cursor: 0 };
    }
    default:
      return state;
  }
}

export function gradeLoop(state: LoopState): GradeResult {
  const checks = quizChecks(LOOP_QUESTIONS, state.quiz).map((c, k) => ({ ...c, label: `第 ${k + 1} 段循环（${LOOP_CASES[k].note}）` }));
  const passed = quizDone(LOOP_QUESTIONS, state.quiz);
  const firstBad = checks.findIndex((c) => !c.passed);
  return {
    passed,
    summary: passed ? '四段循环全部判断正确' : `${checks.filter((c) => c.passed).length} / 4 段判断正确`,
    checks,
    stars: passed ? starsFromMistakes(quizRetries(LOOP_QUESTIONS, state.quiz)) : undefined,
    focus: firstBad >= 0 ? { kind: 'case', index: firstBad } : undefined,
  };
}

export function loopDemo(state: LoopState): TimedAction<LoopAction>[] {
  const steps: TimedAction<LoopAction>[] = [];
  const wrap = (a: QuizAction): LoopAction => a;
  const say = ['先判断再执行：Count 从 1 开始，每次加 3，等到 7 就停。', '把 7 改成 6：Count 是 1、4、7、10…，永远不等于 6。', 'while 先判断：9 < 7 不成立，一次都不进去。', 'repeat 先执行再判断：不管条件怎样，循环体先做一遍。'];
  LOOP_CASES.forEach((c, k) => {
    steps.push({ action: { type: 'case', index: k }, delayMs: k === 0 ? 900 : 1400, caption: say[k] });
    steps.push(...answerSteps(LOOP_QUESTIONS[k], state.quiz, 1600, say[k], wrap));
    const n = Math.min(caseTrace(k).events.length, k === 1 ? 9 : 12);
    for (let i = 1; i <= n; i += 1) steps.push({ action: { type: 'cursor', cursor: i }, delayMs: i === 1 ? 600 : 420, caption: caseTrace(k).events[i - 1].note });
  });
  return steps;
}
