import type { GradeCheck, GradeResult, TimedAction } from '../../../platform/contracts.ts';
import { COURSE_HEURISTIC_EXAMPLE, COURSE_START, formatBoard, manhattan, parseBoard, tileDistances, type Board } from '../engine/search/puzzle.ts';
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
export const HEURISTIC_ZH: Readonly<Record<HeuristicId, string>> = { none: '不用启发（BFS）', misplaced: '错位块数', manhattan: '曼哈顿距离' };
export const MODE_ZH: Readonly<Record<EvalMode, string>> = { greedy: '只看 h（贪心）', astar: 'g + h（A*）' };

export interface I02Config {
  readonly heuristic: HeuristicId;
  readonly mode: EvalMode;
}

export interface I02State {
  readonly round: number;
  readonly tile?: { board: number; index: number };
  readonly scores: readonly (number | null)[];
  readonly heuristic: HeuristicId;
  readonly mode: EvalMode;
  /** Every configuration run so far, oldest first (at most 8). */
  readonly runs: readonly I02Config[];
}

export type I02Action =
  | { readonly type: 'selectRound'; readonly index: number }
  | { readonly type: 'inspectTile'; readonly board: number; readonly index: number }
  | { readonly type: 'setScore'; readonly index: number; readonly value: number }
  | { readonly type: 'setHeuristic'; readonly heuristic: HeuristicId }
  | { readonly type: 'setMode'; readonly mode: EvalMode }
  | { readonly type: 'run' };

const isConfig = (v: unknown): v is I02Config => isRecord(v) && oneOf(v.heuristic, HEURISTICS) && oneOf(v.mode, MODES);
const isScore = (v: unknown): v is number | null => v === null || isIntIn(v, 0, 40);

export function createI02State(draft?: unknown): I02State {
  const base: I02State = { round: 0, scores: SCORE_BOARDS.map(() => null), heuristic: 'none', mode: 'astar', runs: [] };
  if (!isRecord(draft)) return base;
  const scores = listOf(draft.scores, SCORE_BOARDS.length, isScore);
  const runs = listOf(draft.runs, 8, isConfig);
  if (!isIntIn(draft.round, 0, 1) || !scores || scores.length !== SCORE_BOARDS.length || !runs || !oneOf(draft.heuristic, HEURISTICS) || !oneOf(draft.mode, MODES)) return base;
  return { round: draft.round, scores, heuristic: draft.heuristic, mode: draft.mode, runs: runs.map((r) => ({ heuristic: r.heuristic, mode: r.mode })) };
}

export function serializeI02(s: I02State): unknown {
  return { round: s.round, scores: s.scores, heuristic: s.heuristic, mode: s.mode, runs: s.runs };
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
    case 'run':
      return { ...s, runs: [...s.runs, { heuristic: s.heuristic, mode: s.mode }].slice(-8) };
    default:
      return s;
  }
}

/** One engine run of a configuration; `none` is plain BFS. */
export function runConfig(c: I02Config, maxExpansions = 4000): SearchRun {
  return c.heuristic === 'none' ? runSearch(I02_PUZZLE, 'bfs', { maxExpansions }) : runSearch(I02_PUZZLE, c.mode, { heuristic: c.heuristic, maxExpansions });
}

export function configName(c: I02Config): string {
  return c.heuristic === 'none' ? 'BFS' : `${c.mode === 'astar' ? 'A*' : '贪心'} + ${HEURISTIC_ZH[c.heuristic]}`;
}

export function lastRun(s: I02State): I02Config | null {
  return s.runs.length ? s.runs[s.runs.length - 1] : null;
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
    label: '先跑一次不用启发的 BFS 作对照',
    passed: hasBfs,
    detail: hasBfs ? `BFS 要展开 ${runConfig({ heuristic: 'none', mode: 'astar' }).order.length} 个节点` : '把启发函数选成「不用启发」跑一次',
  });
  rounds.push(1);
  const last = lastRun(s);
  const label = `最后一次运行：${I02_BUDGET} 个节点内找到 ${opt} 步最短解`;
  if (!last || last.heuristic === 'none') {
    checks.push({ label, passed: false, detail: last ? `BFS 要展开 ${runConfig(last).order.length} 个，远超预算；换一个启发函数` : '还没运行' });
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
            ? `${configName(last)} 只展开 ${r.order.length} 个，但走了 ${len} 步，不是最短：只看 h 会忽略已经走过的路`
            : r.order.length > I02_BUDGET
              ? `${configName(last)} 找到最短解，但展开了 ${r.order.length} 个，超出预算：这个启发函数估得太粗`
              : `${configName(last)} 展开 ${r.order.length} 个节点找到 ${opt} 步解`,
    });
  }
  rounds.push(1);
  const ok = last && checks[checks.length - 1].passed ? runConfig(last).order.length : null;
  return gradeFromChecks(checks, rounds, ok !== null ? { metrics: [{ label: '展开节点', value: String(ok) }, { label: 'BFS', value: String(runConfig({ heuristic: 'none', mode: 'astar' }).order.length) }] } : {});
}

export function autoSolveI02(start: I02State): TimedAction<I02Action>[] {
  const b = scriptBuilder(start, reduceI02);
  b.push({ type: 'selectRound', index: 0 }, 600, '曼哈顿距离：每块离目标格子横着几格加竖着几格，全部加起来。');
  SCORE_BOARDS.forEach((board, i) => {
    const parts = tileDistances(board).filter((d) => d > 0);
    b.push({ type: 'setScore', index: i, value: manhattan(board) }, 1500, `${formatBoard(board)}：${parts.join(' + ')} = ${manhattan(board)}。`);
  });
  b.push({ type: 'selectRound', index: 1 }, 900, `换一道更难的：最短要 ${optimalSolutionLength(I02_PUZZLE)} 步。先跑 BFS 当对照。`);
  b.push({ type: 'setHeuristic', heuristic: 'none' }, 600, '不用启发，就是宽度优先。');
  b.push({ type: 'run' }, 1100, `BFS 展开了 ${runConfig({ heuristic: 'none', mode: 'astar' }).order.length} 个节点，左边那团就是它的搜索树。`);
  b.push({ type: 'setHeuristic', heuristic: 'manhattan' }, 2200, '换曼哈顿距离，先试课本的做法：每次展开 h 最小的叶子。');
  b.push({ type: 'setMode', mode: 'greedy' }, 600, '只看 h，也就是贪心。');
  b.push({ type: 'run' }, 1100, '贪心很快，但走了一条更长的路：它不管已经走了几步。');
  b.push({ type: 'setMode', mode: 'astar' }, 2200, 'A* 按 g + h 排队：走过的步数 g 加上估计还剩的 h。');
  b.push({ type: 'setHeuristic', heuristic: 'misplaced' }, 600, '先用粗一点的估计：错位块数。');
  b.push({ type: 'run' }, 1100, '错位块数估得太低，A* 还是展开了太多节点。');
  b.push({ type: 'setHeuristic', heuristic: 'manhattan' }, 2200, '换成曼哈顿距离，估得更准，仍然不会高估。');
  b.push({ type: 'run' }, 1100, `A* + 曼哈顿距离只展开 ${runConfig({ heuristic: 'manhattan', mode: 'astar' }).order.length} 个节点，找到最短解。`);
  return b.actions;
}
