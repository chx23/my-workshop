import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button, Slider } from '../../../platform/ui/kit.tsx';
import { evaluateMlp } from '../engine/autograd.ts';
import { lineLoss, stabilityLimit } from '../engine/descent.ts';
import { LOGIC_GATE_DATASETS } from '../engine/datasets.ts';
import { fmt, focusRound } from '../levels/common.ts';
import { BOWL_BUDGET, BOWL_TARGET, LR_RANGE, LR_STEP, MAX_TRAIL, MLP_BUDGET, MLP_CHUNK, MLP_LRS, N04_ROUNDS, bowlTrail, trainedNet, type N04Action, type N04LevelState } from '../levels/N04.runtime.ts';
import { AiDock, Choice, Readout, RoundPicker } from './AiKit.tsx';

function BowlRound({ state, dispatch, autoPlaying }: LevelViewProps<N04LevelState, N04Action>) {
  const trail = bowlTrail(state);
  const loss = lineLoss(trail[trail.length - 1]);
  const steps = state.bowlLrs.length;
  const out = !Number.isFinite(loss) || loss > lineLoss(trail[0]);
  return (
    <>
      <p className="ak-q">
        碗的高度是拟合直线 ŷ = wx + b 的损失。每走一步：沿最陡的下坡走 <strong>学习率 η × 梯度</strong>。在 {BOWL_BUDGET} 步内把损失降到 {BOWL_TARGET} 以下，再找一个让小球飞出去的 η。
      </p>
      <div className="ak-row">
        <div style={{ width: 260 }}>
          <Slider label="学习率 η" value={state.lr} min={LR_RANGE[0]} max={LR_RANGE[1]} step={LR_STEP} disabled={autoPlaying} onChange={(lr) => dispatch({ type: 'setLr', lr })} format={(v) => v.toFixed(2)} testId="n04-lr" />
        </div>
        <Button size="sm" variant="primary" disabled={autoPlaying || steps >= MAX_TRAIL} onClick={() => dispatch({ type: 'step', count: 1 })} data-testid="n04-step">
          走一步
        </Button>
        <Button size="sm" disabled={autoPlaying || steps >= MAX_TRAIL} onClick={() => dispatch({ type: 'step', count: 5 })} data-testid="n04-step5">
          走 5 步
        </Button>
        <Button size="sm" variant="quiet" disabled={autoPlaying || steps === 0} onClick={() => dispatch({ type: 'resetBall' })} data-testid="n04-reset-ball">
          放回起点
        </Button>
        <span className="ak-spacer" />
        <Readout label="步数" tone={steps > BOWL_BUDGET ? 'coral' : 'gold'} testId="n04-steps">
          {steps} / {BOWL_BUDGET}
        </Readout>
        <Readout label="损失" tone={out ? 'coral' : loss < BOWL_TARGET ? 'green' : 'dim'} testId="n04-loss">
          {out ? '飞出' : fmt(loss, 3)}
        </Readout>
        <Readout label="见过飞出" tone={state.divergedLr !== null ? 'green' : 'dim'} testId="n04-diverged">
          {state.divergedLr !== null ? `η = ${state.divergedLr}` : '还没有'}
        </Readout>
      </div>
      {out ? (
        <p className="ak-note" data-tone="coral">
          η 超过约 {stabilityLimit().toFixed(2)} 时，每一步都跨过谷底落到对面更高处。
        </p>
      ) : null}
    </>
  );
}

function NetRound({ state, dispatch, autoPlaying }: LevelViewProps<N04LevelState, N04Action>) {
  const net = trainedNet(state);
  const ev = evaluateMlp(net.params, LOGIC_GATE_DATASETS.XOR.points, 'tanh');
  return (
    <>
      <p className="ak-q">
        同样的下山规则训练一个真网络（2 → 4 → 1）学异或：反向传播算出 17 个参数的梯度，一起走一步。{MLP_BUDGET} 步内让损失低于 0.05。
      </p>
      <div className="ak-row">
        <div className="ak-group">
          <span className="ak-group__label">学习率</span>
          <Choice label="网络学习率" testId="n04-mlp-lr" value={state.mlpLr} disabled={autoPlaying} onChange={(lr) => dispatch({ type: 'setMlpLr', lr })} options={MLP_LRS.map((v) => ({ value: v, label: String(v) }))} />
        </div>
        <Button size="sm" variant="primary" disabled={autoPlaying || net.step >= MLP_BUDGET} onClick={() => dispatch({ type: 'train' })} data-testid="n04-train">
          训练 {MLP_CHUNK} 步
        </Button>
        <Button size="sm" variant="quiet" disabled={autoPlaying || state.segments.length === 0} onClick={() => dispatch({ type: 'resetNet' })} data-testid="n04-reset-net">
          恢复随机初值
        </Button>
        <span className="ak-spacer" />
        <Readout label="已训练" tone="gold" testId="n04-net-steps">
          {net.step} / {MLP_BUDGET}
        </Readout>
        <Readout label="损失" tone={ev.loss < 0.05 ? 'green' : 'dim'} testId="n04-net-loss">
          {ev.loss.toFixed(4)}
        </Readout>
        <Readout label="分对" tone={ev.correctCount === 4 ? 'green' : 'dim'}>
          {ev.correctCount} / 4
        </Readout>
      </div>
    </>
  );
}

export function N04Panel(props: LevelViewProps<N04LevelState, N04Action>) {
  const { state, dispatch, autoPlaying, grade } = props;
  const failed = grade && !grade.passed ? focusRound(grade.focus) : null;
  const done = [state.bowlLrs.length > 0 && state.divergedLr !== null, state.segments.length > 0];
  return (
    <AiDock title="梯度下降" testId="ai-panel" actions={<span className="faint">学习率决定每一步迈多远</span>}>
      <RoundPicker testId="n04-rounds" value={state.round} disabled={autoPlaying} onChange={(index) => dispatch({ type: 'selectRound', index })} rounds={N04_ROUNDS.map((label, i) => ({ label, state: failed === i ? 'fail' : done[i] ? 'done' : 'todo' }))} />
      {state.round === 0 ? <BowlRound {...props} /> : <NetRound {...props} />}
    </AiDock>
  );
}
