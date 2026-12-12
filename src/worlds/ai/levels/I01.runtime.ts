import type { GradeCheck, GradeResult, TimedAction } from '../../../platform/contracts.ts';
import { COURSE_START, formatBoard } from '../engine/search/puzzle.ts';
import { firstDeviation, optimalSolutionLength, replayExpansions, runSearch, type SearchRun, type SearchTree } from '../engine/search/treeSearch.ts';
import { gradeFromChecks, isIntIn, isRecord, listOf, oneOf, scriptBuilder } from './common.ts';

/**
 * I01 八数码与状态空间: expand the course puzzle by hand the way BFS and DFS would, then pick a
 * strategy that finds a shortest solution inside a node budget.
 */

export const I01_START = COURSE_START;
export const BFS_PICKS = 7;
export const DFS_PICKS = 6;
export const MANUAL_DFS_LIMIT = 5;
export const RUN_BUDGET = 60;
export const I01_ROUNDS = ['当一次宽度优先', '当一次深度优先', '预算内找到最短解'] as const;
export type BlindStrategy = 'bfs' | 'dfs';
export const STRATEGIES: readonly BlindStrategy[] = ['bfs', 'dfs'];
export const STRATEGY_ZH: Readonly<Record<BlindStrategy, string>> = { bfs: '宽度优先 BFS', dfs: '深度优先 DFS' };

export interface I01Run {
  readonly strategy: BlindStrategy;
  readonly depthLimit: number;
}

export interface I01State {
  readonly round: number;
  readonly bfsPicks: readonly number[];
  readonly dfsPicks: readonly number[];
  readonly strategy: BlindStrategy;
  readonly depthLimit: number;
  readonly ran: I01Run | null;
  /** Bumps on every run so the scene restarts its bloom animation. */
  readonly runId: number;
}

export type I01Action =
  | { readonly type: 'selectRound'; readonly index: number }
  | { readonly type: 'expand'; readonly mode: BlindStrategy; readonly id: number }
  | { readonly type: 'undo'; readonly mode: BlindStrategy }
  | { readonly type: 'setStrategy'; readonly strategy: BlindStrategy }
  | { readonly type: 'setDepthLimit'; readonly limit: number }
  | { readonly type: 'run' };

const isId = (v: unknown): v is number => isIntIn(v, 0, 999);

export function createI01State(draft?: unknown): I01State {
  const base: I01State = { round: 0, bfsPicks: [], dfsPicks: [], strategy: 'bfs', depthLimit: 8, ran: null, runId: 0 };
  if (!isRecord(draft)) return base;
  const bfsPicks = listOf(draft.bfsPicks, BFS_PICKS, isId);
  const dfsPicks = listOf(draft.dfsPicks, DFS_PICKS, isId);
  const ranOk =
    draft.ran === null || (isRecord(draft.ran) && oneOf(draft.ran.strategy, STRATEGIES) && isIntIn(draft.ran.depthLimit, 1, 12));
  if (
    !isIntIn(draft.round, 0, 2) ||
    !bfsPicks ||
    !dfsPicks ||
    !oneOf(draft.strategy, STRATEGIES) ||
    !isIntIn(draft.depthLimit, 1, 12) ||
    !ranOk ||
    !replayExpansions(I01_START, bfsPicks) ||
    !replayExpansions(I01_START, dfsPicks, { depthLimit: MANUAL_DFS_LIMIT })
  ) {
    return base;
  }
  const ran = draft.ran as I01Run | null;
  return { ...base, round: draft.round, bfsPicks, dfsPicks, strategy: draft.strategy, depthLimit: draft.depthLimit, ran: ran ? { strategy: ran.strategy, depthLimit: ran.depthLimit } : null };
}

export function serializeI01(s: I01State): unknown {
  return { round: s.round, bfsPicks: s.bfsPicks, dfsPicks: s.dfsPicks, strategy: s.strategy, depthLimit: s.depthLimit, ran: s.ran };
}

export function manualTree(s: I01State, mode: BlindStrategy): SearchTree {
  const picks = mode === 'bfs' ? s.bfsPicks : s.dfsPicks;
  return replayExpansions(I01_START, picks, mode === 'dfs' ? { depthLimit: MANUAL_DFS_LIMIT } : {}) as SearchTree;
}

/** For DFS, each new sibling batch sits on the old stack in generation order. */
export function frontier(tree: SearchTree, mode: BlindStrategy): number[] {
  const open = tree.open();
  return mode === 'bfs' ? open : open.sort((a,b) => tree.nodes[b].bornAt - tree.nodes[a].bornAt || a - b);
}

/** The engine's own expansion order for the hand rounds. */
export function referenceOrder(mode: BlindStrategy): readonly number[] {
  return mode === 'bfs'
    ? runSearch(I01_START, 'bfs', { maxExpansions: BFS_PICKS }).order
    : runSearch(I01_START, 'dfs', { depthLimit: MANUAL_DFS_LIMIT, maxExpansions: DFS_PICKS }).order;
}

export function runOf(r: I01Run, maxExpansions = RUN_BUDGET): SearchRun {
  return runSearch(I01_START, r.strategy, { depthLimit: r.depthLimit, maxExpansions });
}

export function reduceI01(s: I01State, a: I01Action): I01State {
  switch (a.type) {
    case 'selectRound':
      return isIntIn(a.index, 0, 2) ? { ...s, round: a.index } : s;
    case 'expand': {
      const key = a.mode === 'bfs' ? 'bfsPicks' : 'dfsPicks';
      const need = a.mode === 'bfs' ? BFS_PICKS : DFS_PICKS;
      const picks = [...s[key], a.id];
      if (picks.length > need) return s;
      const ok = replayExpansions(I01_START, picks, a.mode === 'dfs' ? { depthLimit: MANUAL_DFS_LIMIT } : {});
      return ok ? { ...s, [key]: picks } : s;
    }
    case 'undo': {
      const key = a.mode === 'bfs' ? 'bfsPicks' : 'dfsPicks';
      return s[key].length ? { ...s, [key]: s[key].slice(0, -1) } : s;
    }
    case 'setStrategy':
      return oneOf(a.strategy, STRATEGIES) ? { ...s, strategy: a.strategy } : s;
    case 'setDepthLimit':
      return isIntIn(a.limit, 1, 12) ? { ...s, depthLimit: a.limit } : s;
    case 'run':
      return { ...s, ran: { strategy: s.strategy, depthLimit: s.depthLimit }, runId: s.runId + 1 };
    default:
      return s;
  }
}

function pickCheck(mode: BlindStrategy, picks: readonly number[]): GradeCheck {
  const need = mode === 'bfs' ? BFS_PICKS : DFS_PICKS;
  const order = referenceOrder(mode);
  const dev = firstDeviation(picks, order);
  const name = mode === 'bfs' ? '宽度优先' : `深度优先（深度上限 ${MANUAL_DFS_LIMIT}）`;
  const label = `按${name}的顺序展开 ${need} 个节点`;
  if (dev >= 0) {
    const tree = manualTree({ ...createI01State(), [mode === 'bfs' ? 'bfsPicks' : 'dfsPicks']: picks.slice(0, dev) } as I01State, mode);
    const want = tree.nodes[order[dev]];
    return {
      label,
      passed: false,
      detail: `第 ${dev + 1} 步应该展开 ${formatBoard(want.board)}（第 ${want.depth} 层）：${mode === 'bfs' ? '队列里最早进来的那个' : '栈顶，也就是刚生出来的第一个孩子'}`,
    };
  }
  if (picks.length < need) return { label, passed: false, detail: `顺序都对，还差 ${need - picks.length} 步` };
  return { label, passed: true, detail: mode === 'bfs' ? '一层展开完才进下一层' : '沿第一个孩子一路往下钻' };
}

export function gradeI01(s: I01State): GradeResult {
  const checks: GradeCheck[] = [pickCheck('bfs', s.bfsPicks), pickCheck('dfs', s.dfsPicks)];
  const optimal = optimalSolutionLength(I01_START) as number;
  const label = `${RUN_BUDGET} 个节点以内找到 ${optimal} 步的最短解`;
  if (!s.ran) {
    checks.push({ label, passed: false, detail: '选好策略后点「运行搜索」' });
  } else {
    const run = runOf(s.ran);
    const full = runOf(s.ran, 3000);
    const name = s.ran.strategy === 'bfs' ? 'BFS' : `DFS（上限 ${s.ran.depthLimit}）`;
    let detail: string;
    let passed = false;
    if (run.goalId !== null && run.path.length - 1 === optimal) {
      passed = true;
      detail = `${name} 展开 ${run.order.length} 个节点，找到 ${optimal} 步解`;
    } else if (full.goalId === null) {
      detail = `${name} 在深度上限内根本找不到目标（搜完 ${full.order.length} 个节点）`;
    } else if (full.path.length - 1 > optimal && full.order.length <= RUN_BUDGET) {
      detail = `${name} 找到的是 ${full.path.length - 1} 步解，不是最短的 ${optimal} 步`;
    } else {
      const longer = full.path.length - 1 > optimal ? `，找到的还是 ${full.path.length - 1} 步解` : '';
      detail = `${name} 要展开 ${full.order.length} 个节点才找到目标，超出预算 ${RUN_BUDGET}${longer}`;
    }
    checks.push({ label, passed, detail });
  }
  return gradeFromChecks(checks, [0, 1, 2], s.ran && checks[2].passed ? { metrics: [{ label: '展开节点', value: String(runOf(s.ran).order.length) }] } : {});
}

export function autoSolveI01(start: I01State): TimedAction<I01Action>[] {
  const b = scriptBuilder(start, reduceI01);
  for (const mode of STRATEGIES) {
    b.push({ type: 'selectRound', index: mode === 'bfs' ? 0 : 1 }, 600, mode === 'bfs' ? '宽度优先：新生成的节点排到队尾，每次展开队头。' : `深度优先：新节点压进栈，每次展开栈顶；最深只到第 ${MANUAL_DFS_LIMIT} 层。`);
    const key = mode === 'bfs' ? 'bfsPicks' : 'dfsPicks';
    const order = referenceOrder(mode);
    while (firstDeviation(b.state[key], order) >= 0) b.push({ type: 'undo', mode }, 350, '这一步顺序不对，先撤回。');
    for (let i = b.state[key].length; i < order.length; i += 1) {
      const node = manualTree(b.state, mode).nodes[order[i]];
      const caption =
        i === 0
          ? `先展开起点 ${formatBoard(node.board)}，生出 3 个孩子。`
          : mode === 'bfs'
            ? `队头是第 ${node.depth} 层的 ${formatBoard(node.board)}，展开它。`
            : `栈顶是第 ${node.depth} 层的 ${formatBoard(node.board)}，继续往下。`;
      b.push({ type: 'expand', mode, id: order[i] }, 1150, caption);
    }
  }
  b.push({ type: 'selectRound', index: 2 }, 800, `现在要在 ${RUN_BUDGET} 个节点内找到最短解。先试深度优先，上限放宽到 9。`);
  b.push({ type: 'setStrategy', strategy: 'dfs' }, 700, '选深度优先。');
  b.push({ type: 'setDepthLimit', limit: 9 }, 700, '深度上限 9。');
  b.push({ type: 'run' }, 1200, '它钻进一条很深的岔路：展开了 300 多个节点才碰到目标，还是条 9 步的绕路。');
  b.push({ type: 'setStrategy', strategy: 'bfs' }, 2600, '换成宽度优先：一层一层找，先碰到的就是最短解。');
  b.push({ type: 'run' }, 1200, `宽度优先展开 ${runOf({ strategy: 'bfs', depthLimit: 8 }).order.length} 个节点找到 5 步解，在预算内。`);
  return b.actions;
}
