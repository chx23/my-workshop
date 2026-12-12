import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button } from '../../../platform/ui/kit.tsx';
import { manhattan, tileDistances } from '../engine/search/puzzle.ts';
import { focusRound } from '../levels/common.ts';
import {
  HEURISTICS,
  HEURISTIC_ZH,
  I02_BUDGET,
  I02_ROUNDS,
  MODES,
  MODE_ZH,
  SCORE_BOARDS,
  configName,
  runConfig,
  type I02Action,
  type I02State,
} from '../levels/I02.runtime.ts';
import { AiDock, Choice, Readout, RoundPicker } from './AiKit.tsx';

function ScoreRound({ state, dispatch, autoPlaying }: LevelViewProps<I02State, I02Action>) {
  return (
    <>
      <p className="ak-q">
        点选棋子查看距离。每块数字离它的目标格横着几格、竖着几格，全部加起来就是<strong>曼哈顿距离 h</strong>。目标是 123/456/78_。
      </p>
      <div className="ak-row">
        {SCORE_BOARDS.map((b, i) => {
          const v = state.scores[i];
          const set = (value: number) => dispatch({ type: 'setScore', index: i, value: Math.max(0, Math.min(40, value)) });
          return (
            <div key={i} className="ak-row" style={{ gap: 8 }}>
              <span className="ak-board" data-size="md">
                {b.map((v,j) => v ? <button key={j} className="ak-board__cell mono" data-home={v === j+1}
                  disabled={autoPlaying} aria-label={`棋盘 ${i+1} 的 ${v} 号棋子`}
                  aria-pressed={state.tile?.board === i && state.tile.index === j}
                  onClick={() => dispatch({type:'inspectTile',board:i,index:j})}>{v}</button> : <span key={j} />)}
              </span>
              <div className="ak-group">
                <span className="ak-group__label">h =</span>
                <div className="ak-row" style={{ gap: 4 }}>
                  <Button size="sm" variant="quiet" disabled={autoPlaying} onClick={() => set((v ?? 0) - 1)} data-testid={`i02-dec-${i}`} aria-label="减一">
                    −
                  </Button>
                  <Readout label="" tone={v === null ? 'dim' : v === manhattan(b) ? 'green' : 'gold'} testId={`i02-score-${i}`}>
                    {v ?? '?'}
                  </Readout>
                  <Button size="sm" variant="quiet" disabled={autoPlaying} onClick={() => set((v ?? 0) + 1)} data-testid={`i02-inc-${i}`} aria-label="加一">
                    +
                  </Button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      {state.tile && <span role="status" data-testid="i02-distance">
        棋盘 {state.tile.board + 1} 的 {SCORE_BOARDS[state.tile.board][state.tile.index]} 号棋子离目标 {tileDistances(SCORE_BOARDS[state.tile.board])[state.tile.index]} 格
      </span>}
    </>
  );
}

function RunRound({ state, dispatch, autoPlaying }: LevelViewProps<I02State, I02Action>) {
  return (
    <>
      <p className="ak-q">
        新题 136/_72/548 最短要 11 步。先跑 BFS 当对照，再找一种做法在 <strong>{I02_BUDGET} 个节点</strong>以内找到 11 步解。
      </p>
      <div className="ak-row">
        <div className="ak-group">
          <span className="ak-group__label">启发函数 h</span>
          <Choice label="启发函数" testId="i02-heuristic" value={state.heuristic} disabled={autoPlaying} onChange={(heuristic) => dispatch({ type: 'setHeuristic', heuristic })} options={HEURISTICS.map((h) => ({ value: h, label: HEURISTIC_ZH[h] }))} />
        </div>
        <div className="ak-group">
          <span className="ak-group__label">排队依据</span>
          <Choice label="排队依据" testId="i02-mode" value={state.heuristic === 'none' ? null : state.mode} disabled={autoPlaying || state.heuristic === 'none'} onChange={(mode) => dispatch({ type: 'setMode', mode })} options={MODES.map((m) => ({ value: m, label: MODE_ZH[m] }))} />
        </div>
        <Button variant="primary" size="sm" disabled={autoPlaying} onClick={() => dispatch({ type: 'run' })} data-testid="i02-run">
          运行
        </Button>
      </div>
      {state.runs.length > 0 ? (
        <table className="ak-table" data-testid="i02-runs">
          <thead>
            <tr>
              <th>做法</th>
              <th>展开节点</th>
              <th>解的步数</th>
            </tr>
          </thead>
          <tbody>
            {state.runs.slice(-4).map((c, i) => {
              const r = runConfig(c);
              const len = r.goalId === null ? null : r.path.length - 1;
              return (
                <tr key={i} data-tone={len === 11 && r.order.length <= I02_BUDGET ? 'green' : undefined}>
                  <td>{configName(c)}</td>
                  <td className="mono">{r.order.length}</td>
                  <td className="mono">{len ?? '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : null}
    </>
  );
}

export function I02Panel(props: LevelViewProps<I02State, I02Action>) {
  const { state, dispatch, autoPlaying, grade } = props;
  const failed = grade && !grade.passed ? focusRound(grade.focus) : null;
  const done = [state.scores.every((v, i) => v === manhattan(SCORE_BOARDS[i])), state.runs.length > 0];
  return (
    <AiDock title="启发式搜索" testId="ai-panel" actions={<span className="faint">h 估计离目标还有多远</span>}>
      <RoundPicker testId="i02-rounds" value={state.round} disabled={autoPlaying} onChange={(index) => dispatch({ type: 'selectRound', index })} rounds={I02_ROUNDS.map((label, i) => ({ label, state: failed === i ? 'fail' : done[i] ? 'done' : 'todo' }))} />
      {state.round === 0 ? <ScoreRound {...props} /> : <RunRound {...props} />}
    </AiDock>
  );
}
