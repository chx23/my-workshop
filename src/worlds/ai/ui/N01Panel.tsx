import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button, Slider } from '../../../platform/ui/kit.tsx';
import { fmt } from '../levels/common.ts';
import { evaluateMpGate, proveXorLinearInseparability } from '../levels/neuralLevels.ts';
import { B_RANGE, N01_GATES, N01_GATE_ZH, PARAM_STEP, W_RANGE, type N01Action, type N01LevelState, type ParamKey } from '../levels/N01.runtime.ts';
import { AiStrip, Choice, Readout } from './AiKit.tsx';

const DIALS: readonly { readonly key: ParamKey; readonly label: string; readonly range: readonly [number, number] }[] = [
  { key: 'w1', label: 'w₁', range: W_RANGE },
  { key: 'w2', label: 'w₂', range: W_RANGE },
  { key: 'b', label: '偏置', range: B_RANGE },
];

export function N01Panel({ state, dispatch, autoPlaying }: LevelViewProps<N01LevelState, N01Action>) {
  const gate = state.activeGate;
  const p = state.params[gate];
  const res = evaluateMpGate(gate, p);
  return (
    <AiStrip label="一个神经元：精确控制">
      <div className="ak-row">
        <Choice label="要做哪个门" testId="n01-gate" value={gate} disabled={autoPlaying} onChange={(g) => dispatch({ type: 'setGate', gate: g })} options={N01_GATES.map((g) => ({ value: g, label: N01_GATE_ZH[g] }))} />
        {DIALS.map((d) => (
          <Slider key={d.key} label={d.label} value={p[d.key]} min={d.range[0]} max={d.range[1]} step={PARAM_STEP} disabled={autoPlaying} onChange={(value) => dispatch({ type: 'setParam', gate, key: d.key, value })} format={(v) => fmt(v, 1)} testId={`n01-${d.key}`} />
        ))}
        <Readout label="分对" tone={res.passed ? 'green' : 'gold'} testId="n01-correct">
          {res.correctCount} / 4
        </Readout>
      </div>
      <div className="ak-row">
        <div className="ak-chips" data-testid="n01-table">
          {res.rows.map((r) => (
            <span key={`${r.x1}${r.x2}`} className="ak-note" data-tone={r.correct ? 'green' : 'coral'}>
              ({r.x1},{r.x2})：z = {fmt(r.z, 1)}，答 {r.predicted}，要 {r.target}
            </span>
          ))}
        </div>
        {gate === 'XOR' ? (
          <span className="ak-line">
            <span className="ak-note">最多分对几颗</span>
            <Choice label="最多分对几个" testId="n01-guess" value={state.xorGuess} disabled={autoPlaying} onChange={(value) => dispatch({ type: 'setXorGuess', value })} options={[0, 1, 2, 3, 4].map((v) => ({ value: v, label: String(v) }))} />
            <Button size="sm" variant="primary" disabled={autoPlaying} onClick={() => dispatch({ type: 'testXor' })} data-testid="n01-test-xor">
              让机器全试一遍
            </Button>
            {state.xorTested ? (
              <span className="ak-note" data-tone="coral">
                最好 {proveXorLinearInseparability().maxAchievable} / 4
              </span>
            ) : null}
          </span>
        ) : null}
      </div>
    </AiStrip>
  );
}
