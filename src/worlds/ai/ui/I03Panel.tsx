import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button } from '../../../platform/ui/kit.tsx';
import { bestUcbChild, recommendedMove, ucb1, type MctsPhase } from '../engine/search/mcts.ts';
import { CELL_NAMES, bestMoves } from '../engine/search/tictactoe.ts';
import { focusRound } from '../levels/common.ts';
import { I03_POSITION, I03_ROUNDS, ITERATION_OPTIONS, MANUAL_ITERATIONS, PHASE_ZH, manualIterations, mctsRun, pregrown, replayLog, type I03Action, type I03State } from '../levels/I03.runtime.ts';
import { AiDock, Readout, RoundPicker } from './AiKit.tsx';

const PHASES: readonly MctsPhase[] = ['select', 'expand', 'simulate', 'backprop'];
const PHASE_HELP: Readonly<Record<Exclude<MctsPhase, 'select'>, string>> = {
  expand: '这个节点还有没试过的走法：随机挑一个，长出一个新孩子。',
  simulate: '从新节点开始，双方随机落子一直下到分出胜负。',
  backprop: '把结果沿路径往上传：每个节点访问次数加 1，赢的一方加 1 分，平局各加 0.5。',
};

function ManualRound({ state, dispatch, autoPlaying }: LevelViewProps<I03State, I03Action>) {
  const t = replayLog(state.log) ?? pregrown();
  const done = manualIterations(t);
  const finished = done >= MANUAL_ITERATIONS;
  const parent = t.nodes[t.cursor];
  return (
    <>
      <p className="ak-q">
        亲手跑 {MANUAL_ITERATIONS} 轮蒙特卡洛树搜索。选择时，挑 <strong>UCB 最大</strong>的孩子：胜率高的要多走，访问少的也要去试。
      </p>
      <div className="ak-row">
        <ol className="ak-rounds" aria-label="四个步骤">
          {PHASES.map((p) => (
            <li key={p} className="ak-round" aria-current={!finished && p === t.phase ? 'step' : undefined} data-testid={`i03-phase-${p}`}>
              <span className="ak-round__dot" aria-hidden />
              {PHASE_ZH[p]}
            </li>
          ))}
        </ol>
        <span className="ak-spacer" />
        <Readout label="完成轮数" tone={finished ? 'green' : 'gold'} testId="i03-done">
          {Math.min(done, MANUAL_ITERATIONS)} / {MANUAL_ITERATIONS}
        </Readout>
        <Readout label="选错" tone={state.misses ? 'coral' : 'dim'}>
          {state.misses}
        </Readout>
      </div>
      {finished ? (
        <p className="ak-note" data-tone="green">
          三轮跑完了。切到下一题，让它自己跑几百轮。
        </p>
      ) : t.phase === 'select' ? (
        <div className="ak-chips" data-testid="i03-children">
          {parent.children.map((id) => {
            const c = t.nodes[id];
            return (
              <button key={id} type="button" className="ak-chip" data-tone={state.lastMiss === id ? 'bad' : undefined} data-testid={`i03-child-${id}`} disabled={autoPlaying} onClick={() => dispatch({ type: 'select', child: id })} style={{ paddingLeft: 8 }}>
                <span>{CELL_NAMES[c.move ?? 0]}</span>
                <span className="mono">
                  {Math.round(c.wins * 10) / 10}/{c.visits}
                </span>
                <span className="mono faint">UCB {ucb1(parent.visits, c).toFixed(2)}</span>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="ak-row">
          <Button variant="primary" size="sm" disabled={autoPlaying} onClick={() => dispatch({ type: t.phase as Exclude<MctsPhase, 'select'> })} data-testid={`i03-do-${t.phase}`}>
            {PHASE_ZH[t.phase]}
          </Button>
          <p className="ak-note">{PHASE_HELP[t.phase as Exclude<MctsPhase, 'select'>]}</p>
        </div>
      )}
      {state.lastMiss !== null && !finished && t.phase === 'select' ? (
        <p className="ak-note" data-tone="coral">
          {CELL_NAMES[t.nodes[state.lastMiss].move ?? 0]}的 UCB 不是最大，最大的是{CELL_NAMES[t.nodes[bestUcbChild(t) ?? 0].move ?? 0]}。
        </p>
      ) : null}
    </>
  );
}

function AutoRound({ state, dispatch, autoPlaying }: LevelViewProps<I03State, I03Action>) {
  const best = bestMoves(I03_POSITION);
  return (
    <>
      <p className="ak-q">
        X 已经在中线摆了两个，O 只有堵<strong>下中</strong>才不会输。让 MCTS 模拟多少次，它才会推荐这一步？
      </p>
      <div className="ak-row">
        {ITERATION_OPTIONS.map((n) => (
          <Button key={n} size="sm" variant={state.runs[state.runs.length - 1] === n ? 'primary' : 'default'} disabled={autoPlaying} onClick={() => dispatch({ type: 'runIterations', iterations: n })} data-testid={`i03-run-${n}`}>
            模拟 {n} 次
          </Button>
        ))}
      </div>
      {state.runs.length ? (
        <table className="ak-table" data-testid="i03-runs">
          <thead>
            <tr>
              <th>模拟次数</th>
              <th>推荐</th>
            </tr>
          </thead>
          <tbody>
            {state.runs.slice(-4).map((n, i) => {
              const m = recommendedMove(mctsRun(n));
              return (
                <tr key={i} data-tone={m !== null && best.includes(m) ? 'green' : 'coral'}>
                  <td className="mono">{n}</td>
                  <td>{m === null ? '—' : CELL_NAMES[m]}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : null}
    </>
  );
}

export function I03Panel(props: LevelViewProps<I03State, I03Action>) {
  const { state, dispatch, autoPlaying, grade } = props;
  const failed = grade && !grade.passed ? focusRound(grade.focus) : null;
  const t = replayLog(state.log);
  const done = [t !== null && manualIterations(t) >= MANUAL_ITERATIONS, state.runs.length > 0];
  return (
    <AiDock title="蒙特卡洛树搜索" testId="ai-panel" actions={<span className="faint">柱子越高访问越多，越暖胜率越高</span>}>
      <RoundPicker testId="i03-rounds" value={state.round} disabled={autoPlaying} onChange={(index) => dispatch({ type: 'selectRound', index })} rounds={I03_ROUNDS.map((label, i) => ({ label, state: failed === i ? 'fail' : done[i] ? 'done' : 'todo' }))} />
      {state.round === 0 ? <ManualRound {...props} /> : <AutoRound {...props} />}
    </AiDock>
  );
}
