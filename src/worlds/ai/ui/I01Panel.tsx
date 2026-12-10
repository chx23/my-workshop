import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button, Slider } from '../../../platform/ui/kit.tsx';
import { formatBoard } from '../engine/search/puzzle.ts';
import { firstDeviation } from '../engine/search/treeSearch.ts';
import { focusRound } from '../levels/common.ts';
import {
  BFS_PICKS,
  DFS_PICKS,
  I01_ROUNDS,
  I01_START,
  MANUAL_DFS_LIMIT,
  RUN_BUDGET,
  STRATEGIES,
  STRATEGY_ZH,
  manualTree,
  referenceOrder,
  runOf,
  type BlindStrategy,
  type I01Action,
  type I01State,
} from '../levels/I01.runtime.ts';
import { AiDock, Choice, MiniBoard, Readout, RoundPicker } from './AiKit.tsx';

function roundState(s: I01State, i: number, failed: number | null): 'todo' | 'done' | 'fail' {
  if (failed === i) return 'fail';
  const done = [s.bfsPicks.length >= BFS_PICKS, s.dfsPicks.length >= DFS_PICKS, s.ran !== null][i];
  return done ? 'done' : 'todo';
}

function OpenList({ state, dispatch, autoPlaying, mode }: LevelViewProps<I01State, I01Action> & { mode: BlindStrategy }) {
  const tree = manualTree(state, mode);
  const picks = mode === 'bfs' ? state.bfsPicks : state.dfsPicks;
  const need = mode === 'bfs' ? BFS_PICKS : DFS_PICKS;
  const dev = firstDeviation(picks, referenceOrder(mode));
  const open = tree.open();
  // show the container in its real order: queue oldest first, stack newest first
  const shown = mode === 'bfs' ? open : [...open].reverse();
  return (
    <>
      <p className="ak-q">
        {mode === 'bfs' ? (
          <>
            像<strong>宽度优先</strong>那样展开 {need} 个节点：新生成的孩子排到队尾，每次展开<strong>队头</strong>。
          </>
        ) : (
          <>
            像<strong>深度优先</strong>那样展开 {need} 个节点：孩子按顺序压栈，第一个孩子在栈顶，最深到第 {MANUAL_DFS_LIMIT} 层。
          </>
        )}
      </p>
      <div className="ak-row ak-row--top">
        <div className="ak-group" style={{ flex: 1 }}>
          <span className="ak-group__label">
            {mode === 'bfs' ? '队列 open（左边是队头）' : '栈 open（左边是栈顶）'}，点一个展开，也可以点舞台上的节点
          </span>
          <div className="ak-chips" data-testid={`i01-open-${mode}`}>
            {shown.slice(0, 14).map((id) => {
              const n = tree.nodes[id];
              return (
                <button
                  key={id}
                  type="button"
                  className="ak-chip"
                  data-testid={`i01-node-${id}`}
                  disabled={autoPlaying || picks.length >= need}
                  onClick={() => dispatch({ type: 'expand', mode, id })}
                  title={formatBoard(n.board)}
                >
                  <MiniBoard board={n.board} />
                  <span className="mono">第 {n.depth} 层</span>
                </button>
              );
            })}
            {shown.length > 14 ? <span className="faint">还有 {shown.length - 14} 个</span> : null}
          </div>
        </div>
        <Readout label="已展开" tone={dev >= 0 ? 'coral' : picks.length >= need ? 'green' : 'gold'} testId={`i01-count-${mode}`}>
          {picks.length} / {need}
        </Readout>
        <Button size="sm" variant="quiet" disabled={autoPlaying || picks.length === 0} onClick={() => dispatch({ type: 'undo', mode })} data-testid={`i01-undo-${mode}`}>
          撤回一步
        </Button>
      </div>
      {dev >= 0 ? (
        <p className="ak-note" data-tone="coral">
          第 {dev + 1} 步展开的不是{mode === 'bfs' ? '队头' : '栈顶'}。撤回到那一步重新选。
        </p>
      ) : null}
    </>
  );
}

function RunRound({ state, dispatch, autoPlaying }: LevelViewProps<I01State, I01Action>) {
  const run = state.ran ? runOf(state.ran, 400) : null;
  return (
    <>
      <p className="ak-q">
        在 <strong>{RUN_BUDGET} 个节点</strong>以内找到最短解（起点 {formatBoard(I01_START)}）。选一种策略运行。
      </p>
      <div className="ak-row">
        <Choice
          label="搜索策略"
          testId="i01-strategy"
          value={state.strategy}
          disabled={autoPlaying}
          onChange={(strategy) => dispatch({ type: 'setStrategy', strategy })}
          options={STRATEGIES.map((s) => ({ value: s, label: STRATEGY_ZH[s] }))}
        />
        {state.strategy === 'dfs' ? (
          <div style={{ width: 200 }}>
            <Slider label="深度上限" value={state.depthLimit} min={1} max={12} disabled={autoPlaying} onChange={(limit) => dispatch({ type: 'setDepthLimit', limit })} testId="i01-depth" />
          </div>
        ) : null}
        <Button variant="primary" size="sm" disabled={autoPlaying} onClick={() => dispatch({ type: 'run' })} data-testid="i01-run">
          运行搜索
        </Button>
        {run ? (
          <>
            <Readout label="展开节点" tone={run.order.length <= RUN_BUDGET && run.goalId !== null ? 'green' : 'coral'} testId="i01-expanded">
              {run.order.length}
            </Readout>
            <Readout label="解的步数" tone="dim">
              {run.goalId === null ? '—' : run.path.length - 1}
            </Readout>
          </>
        ) : null}
      </div>
    </>
  );
}

export function I01Panel(props: LevelViewProps<I01State, I01Action>) {
  const { state, dispatch, autoPlaying, grade } = props;
  const failed = grade && !grade.passed ? focusRound(grade.focus) : null;
  return (
    <AiDock title="八数码搜索树" testId="ai-panel" actions={<span className="faint">open 放待展开的状态，展开过的进 closed</span>}>
      <RoundPicker
        testId="i01-rounds"
        value={state.round}
        disabled={autoPlaying}
        onChange={(index) => dispatch({ type: 'selectRound', index })}
        rounds={I01_ROUNDS.map((label, i) => ({ label, state: roundState(state, i, failed) }))}
      />
      {state.round === 0 ? <OpenList {...props} mode="bfs" /> : null}
      {state.round === 1 ? <OpenList {...props} mode="dfs" /> : null}
      {state.round === 2 ? <RunRound {...props} /> : null}
    </AiDock>
  );
}
