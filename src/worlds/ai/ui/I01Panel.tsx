import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button, Slider } from '../../../platform/ui/kit.tsx';
import { formatBoard } from '../engine/search/puzzle.ts';
import { firstDeviation } from '../engine/search/treeSearch.ts';
import { focusRound } from '../levels/common.ts';
import { BFS_PICKS, DFS_PICKS, I01_ROUNDS, RUN_BUDGET, STRATEGIES, STRATEGY_ZH, frontier, manualTree, referenceOrder, runOf, type BlindStrategy, type I01Action, type I01State } from '../levels/I01.runtime.ts';
import { AiStrip, Choice, Readout, RoundPicker } from './AiKit.tsx';

type Props = LevelViewProps<I01State, I01Action>;

function OpenList({ state, dispatch, autoPlaying, mode }: Props & { mode: BlindStrategy }) {
  const tree = manualTree(state, mode);
  const picks = mode === 'bfs' ? state.bfsPicks : state.dfsPicks;
  const need = mode === 'bfs' ? BFS_PICKS : DFS_PICKS;
  const dev = firstDeviation(picks, referenceOrder(mode));
  return (
    <>
      <div className="ak-chips" role="group" aria-label={mode === 'bfs' ? '排队等着展开，左边是队头' : '叠着等展开，左边是最上面那张'} data-testid={`i01-open-${mode}`}>
        {frontier(tree, mode).map((id) => (
          <button key={id} type="button" className="ak-chip" data-testid={`i01-node-${id}`} disabled={autoPlaying || picks.length >= need} onClick={() => dispatch({ type: 'expand', mode, id })}>
            <span className="mono">{formatBoard(tree.nodes[id].board)}</span>
            <span className="faint">第 {tree.nodes[id].depth} 层</span>
          </button>
        ))}
      </div>
      {dev >= 0 ? (
        <span className="ak-note" data-tone="coral" role="status">
          第 {dev + 1} 步该展开的是{mode === 'bfs' ? '队头' : '最上面那张'}，撤回重选
        </span>
      ) : null}
      <Readout label="已展开" tone={dev >= 0 ? 'coral' : picks.length >= need ? 'green' : 'gold'} testId={`i01-count-${mode}`}>
        {picks.length} / {need}
      </Readout>
      <Button size="sm" variant="quiet" disabled={autoPlaying || picks.length === 0} onClick={() => dispatch({ type: 'undo', mode })} data-testid={`i01-undo-${mode}`}>
        撤回一步
      </Button>
    </>
  );
}

function RunRound({ state, dispatch, autoPlaying }: Props) {
  const run = state.ran ? runOf(state.ran, 400) : null;
  return (
    <>
      <Choice label="搜索策略" testId="i01-strategy" value={state.strategy} disabled={autoPlaying} onChange={(strategy) => dispatch({ type: 'setStrategy', strategy })} options={STRATEGIES.map((s) => ({ value: s, label: STRATEGY_ZH[s] }))} />
      {state.strategy === 'dfs' ? <Slider label="深度上限" value={state.depthLimit} min={1} max={12} disabled={autoPlaying} onChange={(limit) => dispatch({ type: 'setDepthLimit', limit })} testId="i01-depth" /> : null}
      <Button variant="primary" size="sm" disabled={autoPlaying} onClick={() => dispatch({ type: 'run' })} data-testid="i01-run">
        开始搜
      </Button>
      <span className="ak-spacer" />
      {run ? (
        <>
          <Readout label="展开" tone={run.order.length <= RUN_BUDGET && run.goalId !== null ? 'green' : 'coral'} testId="i01-expanded">
            {run.order.length}
          </Readout>
          <Readout label="走几步" tone="dim">
            {run.goalId === null ? '没找到' : run.path.length - 1}
          </Readout>
        </>
      ) : null}
    </>
  );
}

export function I01Panel(props: Props) {
  const { state, dispatch, autoPlaying, grade } = props;
  const failed = grade && !grade.passed ? focusRound(grade.focus) : null;
  const done = [state.bfsPicks.length >= BFS_PICKS, state.dfsPicks.length >= DFS_PICKS, state.ran !== null];
  return (
    <AiStrip label="搜索树：精确控制">
      <div className="ak-row">
        <RoundPicker testId="i01-rounds" value={state.round} disabled={autoPlaying} onChange={(index) => dispatch({ type: 'selectRound', index })} rounds={I01_ROUNDS.map((label, i) => ({ label, state: failed === i ? 'fail' : done[i] ? 'done' : 'todo' }))} />
        {state.round === 2 ? <RunRound {...props} /> : <OpenList {...props} mode={state.round === 0 ? 'bfs' : 'dfs'} />}
      </div>
    </AiStrip>
  );
}
