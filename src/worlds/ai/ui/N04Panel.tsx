import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button, Slider } from '../../../platform/ui/kit.tsx';
import { evaluateMlp } from '../engine/autograd.ts';
import { lineLoss } from '../engine/descent.ts';
import { LOGIC_GATE_DATASETS } from '../engine/datasets.ts';
import { fmt, focusRound } from '../levels/common.ts';
import { BOWL_BUDGET, BOWL_TARGET, LR_RANGE, LR_STEP, MAX_TRAIL, MLP_BUDGET, MLP_CHUNK, MLP_LRS, N04_GUESSES, N04_ROUNDS, bowlTrail, type N04Action, type N04LevelState } from '../levels/N04.runtime.ts';
import { netOf } from '../scenes/marble/surfaces.ts';
import { AiStrip, Choice, Readout, RoundPicker } from './AiKit.tsx';

type Props = LevelViewProps<N04LevelState, N04Action>;

function BowlRound({ state, dispatch, autoPlaying }: Props) {
  const trail = bowlTrail(state);
  const loss = lineLoss(trail[trail.length - 1]);
  const steps = state.bowlLrs.length;
  const out = !Number.isFinite(loss) || loss > lineLoss(trail[0]);
  return (
    <>
      <Slider label="学习率" value={state.lr} min={LR_RANGE[0]} max={LR_RANGE[1]} step={LR_STEP} disabled={autoPlaying} onChange={(lr) => dispatch({ type: 'setLr', lr })} format={(v) => v.toFixed(2)} testId="n04-lr" />
      <Button size="sm" variant="primary" disabled={autoPlaying || steps >= MAX_TRAIL} onClick={() => dispatch({ type: 'step', count: 1 })} data-testid="n04-step">
        走一步
      </Button>
      <Button size="sm" disabled={autoPlaying || steps >= MAX_TRAIL} onClick={() => dispatch({ type: 'step', count: 5 })} data-testid="n04-step5">
        走 5 步
      </Button>
      <Button size="sm" variant="quiet" disabled={autoPlaying || steps === 0} onClick={() => dispatch({ type: 'resetBall' })} data-testid="n04-reset-ball">
        放回起点
      </Button>
      <span className="ak-line">
        <span className="ak-note">学习率最大会</span>
        <Choice label="先猜：学习率调到最大会怎样" testId="n04-guess" value={state.guess} disabled={autoPlaying} onChange={(guess) => dispatch({ type: 'setGuess', guess })} options={N04_GUESSES} />
      </span>
      <Readout label="步数" tone={steps > BOWL_BUDGET ? 'coral' : 'gold'} testId="n04-steps">
        {steps} / {BOWL_BUDGET}
      </Readout>
      <Readout label="误差" tone={out ? 'coral' : loss < BOWL_TARGET ? 'green' : 'dim'} testId="n04-loss">
        {out ? '飞出' : fmt(loss, 3)}
      </Readout>
      <Readout label="见过飞出" tone={state.divergedLr !== null ? 'green' : 'dim'} testId="n04-diverged">
        {state.divergedLr !== null ? state.divergedLr : '还没有'}
      </Readout>
    </>
  );
}

function NetRound({ state, dispatch, autoPlaying }: Props) {
  const net = netOf(state);
  const ev = evaluateMlp(net.params, LOGIC_GATE_DATASETS.XOR.points, 'tanh');
  return (
    <>
      <span className="ak-line">
        <span className="ak-note">学习率</span>
        <Choice label="网络学习率" testId="n04-mlp-lr" value={state.mlpLr} disabled={autoPlaying} onChange={(lr) => dispatch({ type: 'setMlpLr', lr })} options={MLP_LRS.map((v) => ({ value: v, label: String(v) }))} />
      </span>
      <Button size="sm" variant="primary" disabled={autoPlaying || net.step >= MLP_BUDGET} onClick={() => dispatch({ type: 'train' })} data-testid="n04-train">
        练 {MLP_CHUNK} 步
      </Button>
      <Button size="sm" variant="quiet" disabled={autoPlaying || state.segments.length === 0} onClick={() => dispatch({ type: 'resetNet' })} data-testid="n04-reset-net">
        重新来
      </Button>
      <Readout label="练了" tone="gold" testId="n04-net-steps">
        {net.step} / {MLP_BUDGET}
      </Readout>
      <Readout label="误差" tone={ev.loss < 0.05 ? 'green' : 'dim'} testId="n04-net-loss">
        {ev.loss.toFixed(4)}
      </Readout>
      <Readout label="分对" tone={ev.correctCount === 4 ? 'green' : 'dim'}>
        {ev.correctCount} / 4
      </Readout>
    </>
  );
}

export function N04Panel(props: Props) {
  const { state, dispatch, autoPlaying, grade } = props;
  const failed = grade && !grade.passed ? focusRound(grade.focus) : null;
  const done = [state.bowlLrs.length > 0 && state.divergedLr !== null, state.segments.length > 0];
  return (
    <AiStrip label="梯度下降：精确控制">
      <div className="ak-row">
        <RoundPicker testId="n04-rounds" value={state.round} disabled={autoPlaying} onChange={(index) => dispatch({ type: 'selectRound', index })} rounds={N04_ROUNDS.map((label, i) => ({ label, state: failed === i ? 'fail' : done[i] ? 'done' : 'todo' }))} />
        {state.round === 0 ? <BowlRound {...props} /> : <NetRound {...props} />}
      </div>
    </AiStrip>
  );
}
