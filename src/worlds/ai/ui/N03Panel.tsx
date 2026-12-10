import type { LevelViewProps } from '../../../platform/contracts.ts';
import { edgeKey, evaluateMlp } from '../engine/autograd.ts';
import { LOGIC_GATE_DATASETS } from '../engine/datasets.ts';
import { N03_CANONICAL_EDGES } from '../levels/neuralLevels.ts';
import { HIDDEN_ROLES, OUTPUT_ROLES, ROLE_ZH, edgeMask, n03Params, type N03Action, type N03LevelState } from '../levels/N03.runtime.ts';
import { AiDock, Choice, Readout } from './AiKit.tsx';

const NODE_ZH: Readonly<Record<string, string>> = { x0: 'x₁', x1: 'x₂', h0: 'h₁', h1: 'h₂', y0: 'y' };

export function N03Panel({ state, dispatch, autoPlaying }: LevelViewProps<N03LevelState, N03Action>) {
  const mask = edgeMask(state);
  const ev = evaluateMlp(n03Params(state), LOGIC_GATE_DATASETS.XOR.points.map((p) => ({ input: p.input, target: p.target })), 'sigmoid', mask);
  return (
    <AiDock title="多层感知机" testId="ai-panel" actions={<span className="faint">隐藏层每个神经元切一刀，输出把两刀合起来</span>}>
      <div className="ak-row">
        <div className="ak-group">
          <span className="ak-group__label">连线（点一下接上或断开，舞台上的小球也能点）</span>
          <div className="ak-chips" data-testid="n03-edges">
            {N03_CANONICAL_EDGES.map((e) => {
              const on = mask.has(edgeKey(e.source, e.target));
              return (
                <button key={`${e.source}${e.target}`} type="button" className="ak-chip" aria-pressed={on} style={{ paddingLeft: 8 }} disabled={autoPlaying} data-testid={`n03-edge-${e.source}-${e.target}`} onClick={() => dispatch({ type: 'toggleEdge', source: e.source, target: e.target })}>
                  {NODE_ZH[e.source]} → {NODE_ZH[e.target]}
                </button>
              );
            })}
          </div>
        </div>
      </div>
      <div className="ak-row">
        {[0, 1].map((i) => (
          <div className="ak-group" key={i}>
            <span className="ak-group__label">h{i === 0 ? '₁' : '₂'} 当</span>
            <Choice label={`h${i + 1} 的角色`} testId={`n03-hidden-${i}`} value={state.hidden[i]} disabled={autoPlaying} onChange={(role) => dispatch({ type: 'setHidden', index: i as 0 | 1, role })} options={HIDDEN_ROLES.map((r) => ({ value: r, label: ROLE_ZH[r] }))} />
          </div>
        ))}
        <div className="ak-group">
          <span className="ak-group__label">输出 y 当</span>
          <Choice label="输出的角色" testId="n03-output" value={state.output} disabled={autoPlaying} onChange={(role) => dispatch({ type: 'setOutput', role })} options={OUTPUT_ROLES.map((r) => ({ value: r, label: ROLE_ZH[r] }))} />
        </div>
        <span className="ak-spacer" />
        <Readout label="异或分对" tone={ev.correctCount === 4 ? 'green' : 'gold'} testId="n03-correct">
          {ev.correctCount} / 4
        </Readout>
        <Readout label="均方误差" tone={ev.loss < 0.05 ? 'green' : 'dim'} testId="n03-loss">
          {ev.loss.toFixed(3)}
        </Readout>
      </div>
    </AiDock>
  );
}
