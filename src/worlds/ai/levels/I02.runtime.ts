import type { GradeCheck, GradeResult, TimedAction } from '../../../platform/contracts.ts';
import { COURSE_HEURISTIC_EXAMPLE, COURSE_START, formatBoard, manhattan, parseBoard, tileDistances, type Board } from '../engine/search/puzzle.ts';
import { BIASES, runBiasedSearch, type EstimateBias } from '../engine/search/estimate.ts';
import { optimalSolutionLength, runSearch, type HeuristicId, type SearchRun } from '../engine/search/treeSearch.ts';
import { gradeFromChecks, isIntIn, isRecord, listOf, oneOf, scriptBuilder, setAt } from './common.ts';

/**
 * I02 启发式搜索: score boards with the Manhattan distance, then find a heuristic + evaluation
 * that reaches a shortest solution of a harder puzzle within a small node budget, against a
 * BFS baseline.
 */

export const I02_PUZZLE: Board = parseBoard('136/_72/548');
export const SCORE_BOARDS: readonly Board[] = [COURSE_HEURISTIC_EXAMPLE, COURSE_START, I02_PUZZLE];
export const I02_BUDGET = 30;
export const I02_ROUNDS = ['给状态打分', '少走冤枉路'] as const;
export type EvalMode = 'greedy' | 'astar';
export const HEURISTICS: readonly HeuristicId[] = ['none', 'misplaced', 'manhattan'];
export const MODES: readonly EvalMode[] = ['greedy', 'astar'];
/** What the keys on the desk say, and the name each choice goes by elsewhere. */
export const HEURISTIC_KEY: Readonly<Record<HeuristicId, string>> = { none: '不估计', misplaced: '数错位', manhattan: '数格子' };
export const HEURISTIC_ZH: Readonly<Record<HeuristicId, string>> = { none: 'BFS', misplaced: '错位块数', manhattan: '曼哈顿距离' };
export const MODE_KEY: Readonly<Record<EvalMode, string>> = { greedy: '只看估计', astar: '加上走过的' };
export const MODE_ZH: Readonly<Record<EvalMode, string>> = { greedy: '贪心', astar: 'A*' };
/** What the player may do to the estimate before the search gets to see it. */
export const BIAS_ZH: Readonly<Record<EstimateBias, string>> = { honest: '照实估', triple: '放大三倍', astray: '认错家' };

export interface I02Config {
  readonly heuristic: HeuristicId;
  readonly mode: EvalMode;
  /** Only present when the estimate was spoiled. */
  readonly bias?: EstimateBias;
}

/** Asked before the guided search: how few positions can it get by with? Not graded. */
export type I02Guess = 'hundreds' | 'tens' | 'teens';
export const I02_GUESSES: readonly { readonly value: I02Guess; readonly label: string }[] = [
  { value: 'hundreds', label: '几百个' },
  { value: 'tens', label: '几十个' },
  { value: 'teens', label: '十几个' },
];
const isGuess = (v: unknown): v is I02Guess => I02_GUESSES.some((g) => g.value === v);
/** The search that gets by with the fewest. */
export const THRIFTY: I02Config = { heuristic: 'manhattan', mode: 'astar' };

export interface I02State {
  readonly round: number;
  readonly tile?: { board: number; index: number };
  readonly scores: readonly (number | null)[];
  readonly heuristic: HeuristicId;
  readonly mode: EvalMode;
  readonly bias: EstimateBias;
  /** Every configuration run so far, oldest first (at most 8). */
  readonly runs: readonly I02Config[];
  readonly guess: I02Guess | null;
}

export type I02Action =
  | { readonly type: 'selectRound'; readonly index: number }
  | { readonly type: 'inspectTile'; readonly board: number; readonly index: number }
  | { readonly type: 'setScore'; readonly index: number; readonly value: number }
  | { readonly type: 'setHeuristic'; readonly heuristic: HeuristicId }
  | { readonly type: 'setMode'; readonly mode: EvalMode }
  | { readonly type: 'setBias'; readonly bias: EstimateBias }
  | { readonly type: 'setGuess'; readonly guess: I02Guess }
  | { readonly type: 'run' };

const isConfig = (v: unknown): v is I02Config => isRecord(v) && oneOf(v.heuristic, HEURISTICS) && oneOf(v.mode, MODES) && (v.bias === undefined || oneOf(v.bias, BIASES));
/** Plain searches keep the shape they always had. */
const config = (heuristic: HeuristicId, mode: EvalMode, bias?: EstimateBias): I02Config => (heuristic === 'none' || !bias || bias === 'honest' ? { heuristic, mode } : { heuristic, mode, bias });
const isScore = (v: unknown): v is number | null => v === null || isIntIn(v, 0, 40);

export function createI02State(draft?: unknown): I02State {
  const base: I02State = { round: 0, scores: SCORE_BOARDS.map(() => null), heuristic: 'none', mode: 'astar', bias: 'honest', runs: [], guess: null };
  if (!isRecord(draft)) return base;
  const scores = listOf(draft.scores, SCORE_BOARDS.length, isScore);
  const runs = listOf(draft.runs, 8, isConfig);
  if (!isIntIn(draft.round, 0, 1) || !scores || scores.length !== SCORE_BOARDS.length || !runs || !oneOf(draft.heuristic, HEURISTICS) || !oneOf(draft.mode, MODES)) return base;
  return { round: draft.round, scores, heuristic: draft.heuristic, mode: draft.mode, bias: oneOf(draft.bias, BIASES) ? draft.bias : 'honest', runs: runs.map((r) => config(r.heuristic, r.mode, r.bias)), guess: isGuess(draft.guess) ? draft.guess : null };
}

export function serializeI02(s: I02State): unknown {
  return { round: s.round, scores: s.scores, heuristic: s.heuristic, mode: s.mode, bias: s.bias, runs: s.runs, guess: s.guess };
}

export function reduceI02(s: I02State, a: I02Action): I02State {
  switch (a.type) {
    case 'selectRound':
      return isIntIn(a.index, 0, 1) ? { ...s, round: a.index } : s;
    case 'inspectTile':
      if (!isIntIn(a.board,0,SCORE_BOARDS.length-1) || !isIntIn(a.index,0,8) || !SCORE_BOARDS[a.board][a.index]) return s;
      return { ...s, tile: { board: a.board, index: a.index } };
    case 'setScore':
      return isIntIn(a.index, 0, SCORE_BOARDS.length - 1) && isIntIn(a.value, 0, 40) ? { ...s, scores: setAt(s.scores, a.index, a.value) } : s;
    case 'setHeuristic':
      return oneOf(a.heuristic, HEURISTICS) ? { ...s, heuristic: a.heuristic } : s;
    case 'setMode':
      return oneOf(a.mode, MODES) ? { ...s, mode: a.mode } : s;
    case 'setBias':
      return oneOf(a.bias, BIASES) ? { ...s, bias: a.bias } : s;
    case 'setGuess':
      return isGuess(a.guess) ? { ...s, guess: a.guess } : s;
    case 'run':
      return { ...s, runs: [...s.runs, config(s.heuristic, s.mode, s.bias)].slice(-8) };
    default:
      return s;
  }
}

const finished = new Map<string, SearchRun>();

/** One engine run of a configuration; `none` is plain BFS. The same question is only searched once. */
export function runConfig(c: I02Config, maxExpansions = 4000): SearchRun {
  const key = `${c.heuristic} ${c.mode} ${c.bias ?? ''} ${maxExpansions}`;
  let run = finished.get(key);
  if (!run) finished.set(key, (run = search(c, maxExpansions)));
  return run;
}

function search(c: I02Config, maxExpansions: number): SearchRun {
  if (c.heuristic !== 'none' && c.bias && c.bias !== 'honest') return runBiasedSearch(I02_PUZZLE, c.mode, c.heuristic, c.bias, maxExpansions);
  return c.heuristic === 'none' ? runSearch(I02_PUZZLE, 'bfs', { maxExpansions }) : runSearch(I02_PUZZLE, c.mode, { heuristic: c.heuristic, maxExpansions });
}

export function configName(c: I02Config): string {
  return c.heuristic === 'none' ? HEURISTIC_ZH.none : `${MODE_ZH[c.mode]} + ${HEURISTIC_ZH[c.heuristic]}${c.bias && c.bias !== 'honest' ? `（${BIAS_ZH[c.bias]}）` : ''}`;
}

export function lastRun(s: I02State): I02Config | null {
  return s.runs.length ? s.runs[s.runs.length - 1] : null;
}

/** How many positions the thriftiest search looks into, in the words of the question. */
export function fewest(): I02Guess {
  const n = runConfig(THRIFTY).order.length;
  return n >= 100 ? 'hundreds' : n >= 20 ? 'tens' : 'teens';
}

/** The answer, once the player has run that search. */
export function seenFewest(s: I02State): I02Guess | null {
  return s.runs.some((r) => configName(r) === configName(THRIFTY)) ? fewest() : null;
}

export function gradeI02(s: I02State): GradeResult {
  const checks: GradeCheck[] = [];
  const rounds: number[] = [];
  SCORE_BOARDS.forEach((b, i) => {
    const want = manhattan(b);
    const got = s.scores[i];
    const parts = tileDistances(b).filter((d) => d > 0);
    checks.push({
      label: `${formatBoard(b)} 的曼哈顿距离`,
      passed: got === want,
      detail: got === null ? '还没打分' : got === want ? `${parts.join(' + ')} = ${want}` : `填了 ${got}；逐块数横向加纵向的格数再相加`,
    });
    rounds.push(0);
  });
  const opt = optimalSolutionLength(I02_PUZZLE) as number;
  const hasBfs = s.runs.some((r) => r.heuristic === 'none');
  checks.push({
    label: '先不估计，跑一次宽度优先（BFS）作对照',
    passed: hasBfs,
    detail: hasBfs ? `BFS 要展开 ${runConfig({ heuristic: 'none', mode: 'astar' }).order.length} 个局面` : '选「不估计」，点「开始搜」',
  });
  rounds.push(1);
  const last = lastRun(s);
  const label = `最后一次搜索：展开不超过 ${I02_BUDGET} 个局面，找到 ${opt} 步的最短解`;
  if (!last || last.heuristic === 'none') {
    checks.push({ label, passed: false, detail: last ? `BFS 要展开 ${runConfig(last).order.length} 个，太多了；换一种估法` : '还没看着估计搜过' });
  } else {
    const r = runConfig(last);
    const len = r.goalId === null ? null : r.path.length - 1;
    const passed = len === opt && r.order.length <= I02_BUDGET;
    checks.push({
      label,
      passed,
      detail:
        len === null
          ? `${configName(last)} 没找到目标`
          : len !== opt
            ? `${configName(last)} 展开 ${r.order.length} 个，走了 ${len} 步，不是最短：${last.bias === 'triple' ? '估计放大以后，走过的步数就不算数了' : '只看估计，就忘了已经走过几步'}`
            : r.order.length > I02_BUDGET
              ? `${configName(last)} 找到最短解，但展开了 ${r.order.length} 个，超过 ${I02_BUDGET} 个：${last.bias === 'astray' ? '估计指错了方向，还不如不估' : '这种估法太粗'}`
              : `${configName(last)} 展开 ${r.order.length} 个局面，找到 ${opt} 步解`,
    });
  }
  rounds.push(1);
  const ok = last && checks[checks.length - 1].passed ? runConfig(last).order.length : null;
  return gradeFromChecks(checks, rounds, ok !== null ? { metrics: [{ label: '展开局面', value: String(ok) }, { label: 'BFS', value: String(runConfig({ heuristic: 'none', mode: 'astar' }).order.length) }] } : {});
}

export function autoSolveI02(start: I02State): TimedAction<I02Action>[] {
  const b = scriptBuilder(start, reduceI02);
  b.push({ type: 'selectRound', index: 0 }, 600, '曼哈顿距离：每块离目标格子横着几格加竖着几格，全部加起来。');
  SCORE_BOARDS.forEach((board, i) => {
    const parts = tileDistances(board).filter((d) => d > 0);
    b.push({ type: 'setScore', index: i, value: manhattan(board) }, 1500, `${formatBoard(board)}：${parts.join(' + ')} = ${manhattan(board)}。`);
  });
  b.push({ type: 'selectRound', index: 1 }, 900, `换一道更难的：最短要 ${optimalSolutionLength(I02_PUZZLE)} 步。先跑 BFS 当对照。`);
  if (b.state.bias !== 'honest') b.push({ type: 'setBias', bias: 'honest' }, 500, '先把估计调回「照实估」。');
  b.push({ type: 'setHeuristic', heuristic: 'none' }, 600, '不估计，就是宽度优先。');
  b.push({ type: 'run' }, 1100, `BFS 展开了 ${runConfig({ heuristic: 'none', mode: 'astar' }).order.length} 个局面，铜盘上铺得密密麻麻。`);
  const guess = I02_GUESSES.find((g) => g.value === fewest())!;
  b.push({ type: 'setGuess', guess: guess.value }, 1500, `先猜：看着估计搜，最省只要翻看${guess.label}。`);
  b.push({ type: 'setHeuristic', heuristic: 'manhattan' }, 2200, '换曼哈顿距离，先试课件的做法：每次展开估计最小的叶子。');
  b.push({ type: 'setMode', mode: 'greedy' }, 600, '只看估计，也就是贪心。');
  b.push({ type: 'run' }, 1100, '贪心很快，但走了一条更长的路：它不管已经走了几步。');
  b.push({ type: 'setMode', mode: 'astar' }, 2200, 'A* 按 g + h 排队：走过的步数 g 加上估计还剩的 h。');
  b.push({ type: 'setHeuristic', heuristic: 'misplaced' }, 600, '先用粗一点的估计：错位块数。');
  b.push({ type: 'run' }, 1100, '错位块数估得太低，A* 还是展开了太多局面。');
  b.push({ type: 'setHeuristic', heuristic: 'manhattan' }, 2200, '换成曼哈顿距离，估得更准，仍然不会高估。');
  b.push({ type: 'run' }, 1100, `A* + 曼哈顿距离只展开 ${runConfig({ heuristic: 'manhattan', mode: 'astar' }).order.length} 个局面，找到最短解。`);
  return b.actions;
}
