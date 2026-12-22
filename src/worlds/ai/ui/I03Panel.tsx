import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button } from '../../../platform/ui/kit.tsx';
import { bestUcbChild, recommendedMove, ucb1, type MctsPhase } from '../engine/search/mcts.ts';
import { CELL_NAMES, bestMoves } from '../engine/search/tictactoe.ts';
import { focusRound } from '../levels/common.ts';
import { DOUBTED, I03_GUESSES, I03_POSITION, I03_ROUNDS, ITERATION_OPTIONS, MANUAL_ITERATIONS, PHASE_ZH, manualIterations, mctsRun, pregrown, replayLog, type I03Action, type I03State } from '../levels/I03.runtime.ts';
import { AiStrip, Choice, Readout, RoundPicker } from './AiKit.tsx';

type Props = LevelViewProps<I03State, I03Action>;
type Step = Exclude<MctsPhase, 'select'>;

const PHASE_HELP: Readonly<Record<Step, string>> = {
  expand: '这里还有没试过的走法，随机挑一个，长出一根新枝',
  simulate: '从新枝开始双方随手乱下，一直下到分出胜负',
  backprop: '沿原路往回记：每一节多记一局，赢的一方多记一分',
};

function ManualRound({ state, dispatch, autoPlaying }: Props) {
  const t = replayLog(state.log) ?? pregrown();
  const done = manualIterations(t);
  const finished = done >= MANUAL_ITERATIONS;
  const parent = t.nodes[t.cursor];
  const name = (id: number | null) => CELL_NAMES[t.nodes[id ?? 0].move ?? 0];
  return (
    <>
      {finished ? (
        <span className="ak-note" data-tone="green">
          三轮跑完了，去下一题让它自己跑几百局
        </span>
      ) : t.phase === 'select' ? (
        <div className="ak-chips" data-testid="i03-children">
          {parent.children.map((id) => {
            const c = t.nodes[id];
            return (
              <button key={id} type="button" className="ak-chip" data-tone={state.lastMiss === id ? 'bad' : undefined} data-testid={`i03-child-${id}`} disabled={autoPlaying} onClick={() => dispatch({ type: 'select', child: id })}>
                <span>{name(id)}</span>
                <span className="mono">
                  {Math.round(c.wins * 10) / 10}/{c.visits}
                </span>
                <span className="mono faint">上界 {ucb1(parent.visits, c).toFixed(2)}</span>
              </button>
            );
          })}
        </div>
      ) : (
        <>
          <Button variant="primary" size="sm" disabled={autoPlaying} onClick={() => dispatch({ type: t.phase as Step })} data-testid={`i03-do-${t.phase}`}>
            {PHASE_ZH[t.phase]}
          </Button>
          <span className="ak-note">{PHASE_HELP[t.phase as Step]}</span>
          <span className="ak-spacer" />
        </>
      )}
      {state.lastMiss !== null && !finished && t.phase === 'select' ? (
        <span className="ak-note" data-tone="coral" role="status">
          {name(state.lastMiss)}的上界不是最大，最大的是{name(bestUcbChild(t))}
        </span>
      ) : null}
      <Readout label="完成轮数" tone={finished ? 'green' : 'gold'} testId="i03-done">
        {Math.min(done, MANUAL_ITERATIONS)} / {MANUAL_ITERATIONS}
      </Readout>
    </>
  );
}

function AutoRound({ state, dispatch, autoPlaying }: Props) {
  const best = bestMoves(I03_POSITION);
  return (
    <>
      <span className="ak-line">
        <span className="ak-note">先猜：下 {DOUBTED} 局够吗</span>
        <Choice label={`先猜：下 ${DOUBTED} 局，它能看出该堵哪儿吗`} testId="i03-guess" value={state.guess} disabled={autoPlaying} onChange={(guess) => dispatch({ type: 'setGuess', guess })} options={I03_GUESSES} />
      </span>
      <span className="ak-line">
        {ITERATION_OPTIONS.map((n) => (
          <Button key={n} size="sm" variant={state.runs[state.runs.length - 1] === n ? 'primary' : 'default'} disabled={autoPlaying} onClick={() => dispatch({ type: 'runIterations', iterations: n })} data-testid={`i03-run-${n}`}>
            下 {n} 局
          </Button>
        ))}
      </span>
      {state.runs.length ? (
        <div className="ak-chips" data-testid="i03-runs">
          {state.runs.slice(-4).map((n, i) => {
            const m = recommendedMove(mctsRun(n));
            return (
              <span key={i} className="ak-note" data-tone={m !== null && best.includes(m) ? 'green' : 'coral'}>
                {n} 局：推荐{m === null ? '不出来' : CELL_NAMES[m]}
              </span>
            );
          })}
        </div>
      ) : (
        <span className="ak-note">X 在中线摆了两个，轮到 O。哪一步才不输？</span>
      )}
    </>
  );
}

export function I03Panel(props: Props) {
  const { state, dispatch, autoPlaying, grade } = props;
  const failed = grade && !grade.passed ? focusRound(grade.focus) : null;
  const t = replayLog(state.log);
  const done = [t !== null && manualIterations(t) >= MANUAL_ITERATIONS, state.runs.length > 0];
  return (
    <AiStrip label="抽样下棋：精确控制">
      <div className="ak-row">
        <RoundPicker testId="i03-rounds" value={state.round} disabled={autoPlaying} onChange={(index) => dispatch({ type: 'selectRound', index })} rounds={I03_ROUNDS.map((label, i) => ({ label, state: failed === i ? 'fail' : done[i] ? 'done' : 'todo' }))} />
        {state.round === 0 ? <ManualRound {...props} /> : <AutoRound {...props} />}
      </div>
    </AiStrip>
  );
}
