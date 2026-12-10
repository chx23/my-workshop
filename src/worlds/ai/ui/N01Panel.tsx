import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button, Slider, Tabs } from '../../../platform/ui/kit.tsx';
import type { LogicGateId } from '../engine/datasets.ts';
import { fmt } from '../levels/common.ts';
import { evaluateMpGate, proveXorLinearInseparability } from '../levels/neuralLevels.ts';
import { B_RANGE, N01_GATES, N01_GATE_ZH, PARAM_STEP, W_RANGE, type N01Action, type N01LevelState, type ParamKey } from '../levels/N01.runtime.ts';
import { AiDock, Choice, Readout } from './AiKit.tsx';

export function N01Panel({ state, dispatch, autoPlaying }: LevelViewProps<N01LevelState, N01Action>) {
  const gate = state.activeGate;
  const p = state.params[gate];
  const res = evaluateMpGate(gate, p);
  const set = (key: ParamKey) => (value: number) => dispatch({ type: 'setParam', gate, key, value });
  return (
    <AiDock title="M-P 神经元" testId="ai-panel" actions={<span className="faint">z = w₁x₁ + w₂x₂ + 偏置，z &gt; 0 输出 1</span>}>
      <Tabs
        aria-label="逻辑门"
        value={gate}
        onChange={(g: LogicGateId) => !autoPlaying && dispatch({ type: 'setGate', gate: g })}
        tabs={N01_GATES.map((g) => ({ value: g, label: `${N01_GATE_ZH[g]}${evaluateMpGate(g, state.params[g]).passed ? ' ✓' : ''}`, testId: `n01-gate-${g}` }))}
      />
      <div className="ak-row ak-row--top">
        <div className="ak-sliders">
          <Slider label="w₁" value={p.w1} min={W_RANGE[0]} max={W_RANGE[1]} step={PARAM_STEP} disabled={autoPlaying} onChange={set('w1')} format={(v) => fmt(v, 1)} testId="n01-w1" />
          <Slider label="w₂" value={p.w2} min={W_RANGE[0]} max={W_RANGE[1]} step={PARAM_STEP} disabled={autoPlaying} onChange={set('w2')} format={(v) => fmt(v, 1)} testId="n01-w2" />
          <Slider label="偏置" value={p.b} min={B_RANGE[0]} max={B_RANGE[1]} step={PARAM_STEP} disabled={autoPlaying} onChange={set('b')} format={(v) => fmt(v, 1)} testId="n01-b" />
        </div>
        <table className="ak-table" data-testid="n01-table">
          <thead>
            <tr>
              <th>x₁ x₂</th>
              <th>z</th>
              <th>输出</th>
              <th>要</th>
            </tr>
          </thead>
          <tbody>
            {res.rows.map((r, i) => (
              <tr key={i} data-tone={r.correct ? 'green' : 'coral'}>
                <td className="mono">
                  {r.x1} {r.x2}
                </td>
                <td className="mono">{fmt(r.z, 1)}</td>
                <td className="mono">{r.predicted}</td>
                <td className="mono">{r.target}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <Readout label="分对" tone={res.passed ? 'green' : 'gold'} testId="n01-correct">
          {res.correctCount} / 4
        </Readout>
      </div>
      {gate === 'XOR' ? (
        <div className="ak-row">
          <span className="ak-note">一个神经元在异或上最多能分对几个点？</span>
          <Choice label="最多分对几个" testId="n01-guess" value={state.xorGuess} disabled={autoPlaying} onChange={(value) => dispatch({ type: 'setXorGuess', value })} options={[0, 1, 2, 3, 4].map((v) => ({ value: v, label: String(v) }))} />
          <Button size="sm" variant="primary" disabled={autoPlaying} onClick={() => dispatch({ type: 'testXor' })} data-testid="n01-test-xor">
            试遍所有组合
          </Button>
          {state.xorTested ? (
            <span className="ak-note" data-tone="coral">
              试了所有权重和偏置，最好只有 {proveXorLinearInseparability().maxAchievable} / 4。
            </span>
          ) : null}
        </div>
      ) : null}
    </AiDock>
  );
}
