import type { LevelViewProps } from '../../../platform/contracts.ts';
import { edgeKey, evaluateMlp } from '../engine/autograd.ts';
import { LOGIC_GATE_DATASETS } from '../engine/datasets.ts';
import { N03_CANONICAL_EDGES } from '../levels/neuralLevels.ts';
import { HIDDEN_ROLES, N03_GUESSES, OUTPUT_ROLES, ROLE_ZH, edgeMask, n03Params, type N03Action, type N03LevelState } from '../levels/N03.runtime.ts';
import { AiStrip, Choice, Readout } from './AiKit.tsx';

const NODE_ZH: Readonly<Record<string, string>> = { x0: 'x₁', x1: 'x₂', h0: '第一刀', h1: '第二刀', y0: '合起来' };

export function N03Panel({ state, dispatch, autoPlaying }: LevelViewProps<N03LevelState, N03Action>) {
  const mask = edgeMask(state);
  const ev = evaluateMlp(n03Params(state), LOGIC_GATE_DATASETS.XOR.points, 'sigmoid', mask);
  return (
    <AiStrip label="两层神经元：精确控制">
      <div className="ak-row">
        <div className="ak-chips" data-testid="n03-edges">
          {N03_CANONICAL_EDGES.map((e) => (
            <button key={`${e.source}${e.target}`} type="button" className="ak-chip" aria-pressed={mask.has(edgeKey(e.source, e.target))} disabled={autoPlaying} data-testid={`n03-edge-${e.source}-${e.target}`} onClick={() => dispatch({ type: 'toggleEdge', source: e.source, target: e.target })}>
              {NODE_ZH[e.source]} 接 {NODE_ZH[e.target]}
            </button>
          ))}
        </div>
        <span className="ak-line">
          <span className="ak-note">两刀够吗</span>
          <Choice label="先猜：两刀够分开异或吗" testId="n03-guess" value={state.guess} disabled={autoPlaying} onChange={(guess) => dispatch({ type: 'setGuess', guess })} options={N03_GUESSES} />
        </span>
      </div>
      <div className="ak-row">
        {([0, 1] as const).map((i) => (
          <span className="ak-line" key={i}>
            <span className="ak-note">{NODE_ZH[`h${i}`]}</span>
            <Choice label={`${NODE_ZH[`h${i}`]}怎么切`} testId={`n03-hidden-${i}`} value={state.hidden[i]} disabled={autoPlaying} onChange={(role) => dispatch({ type: 'setHidden', index: i, role })} options={HIDDEN_ROLES.map((r) => ({ value: r, label: ROLE_ZH[r] }))} />
          </span>
        ))}
        <span className="ak-line">
          <span className="ak-note">合起来</span>
          <Choice label="输出怎么合" testId="n03-output" value={state.output} disabled={autoPlaying} onChange={(role) => dispatch({ type: 'setOutput', role })} options={OUTPUT_ROLES.map((r) => ({ value: r, label: ROLE_ZH[r] }))} />
        </span>
        <Readout label="分对" tone={ev.correctCount === 4 ? 'green' : 'gold'} testId="n03-correct">
          {ev.correctCount} / 4
        </Readout>
        <Readout label="均方误差" tone={ev.loss < 0.05 ? 'green' : 'dim'} testId="n03-loss">
          {ev.loss.toFixed(3)}
        </Readout>
      </div>
    </AiStrip>
  );
}
