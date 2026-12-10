import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button } from '../../../platform/ui/kit.tsx';
import { BLOCK_ZH, executeTransformerBlockGraph, type BlockNodeId, type N07State } from '../levels/neuralLevels.ts';
import { N07_CANDIDATES, hasEdge, isResidual, type N07Action } from '../levels/N07.runtime.ts';
import { AiDock, Readout } from './AiKit.tsx';

const zh = (id: string) => BLOCK_ZH[id as BlockNodeId] ?? id;

export function N07Panel({ state, dispatch, autoPlaying }: LevelViewProps<N07State, N07Action>) {
  const exec = executeTransformerBlockGraph(state.edges);
  const ok = exec.topologyValid && exec.maxAbsDiff < 1e-5;
  return (
    <AiDock title="Transformer 层" testId="ai-panel" actions={<span className="faint">金色是残差旁路：把输入原样加回去</span>}>
      <p className="ak-q">
        从下往上：层归一化 → 多头注意力 → 相加 → 层归一化 → 前馈网络 → 相加。接上缺的线，拆掉多余的线，让它算出和<strong>真实的层</strong>一样的结果。
      </p>
      <div className="ak-chips" data-testid="n07-edges">
        {N07_CANDIDATES.map((e) => {
          const on = hasEdge(state, e);
          return (
            <button key={`${e.source}-${e.target}`} type="button" className="ak-chip" aria-pressed={on} data-tone={isResidual(e) && on ? 'next' : undefined} style={{ paddingLeft: 8 }} disabled={autoPlaying} data-testid={`n07-edge-${e.source}-${e.target}`} onClick={() => dispatch({ type: 'toggleEdge', source: e.source, target: e.target })}>
              {zh(e.source)} → {zh(e.target)}
            </button>
          );
        })}
      </div>
      <div className="ak-row">
        <Button size="sm" variant="primary" disabled={autoPlaying} onClick={() => dispatch({ type: 'runAblation' })} data-testid="n07-ablation">
          叠 6 层比一比
        </Button>
        <span className="ak-note" data-tone={ok ? 'green' : 'coral'}>
          {ok ? '这一层装对了。' : exec.errors[0] ?? '连线还不完整。'}
        </span>
        <span className="ak-spacer" />
        <Readout label="与真实的层的最大误差" tone={ok ? 'green' : 'dim'} testId="n07-diff">
          {exec.userOutput ? exec.maxAbsDiff.toExponential(1) : '—'}
        </Readout>
      </div>
    </AiDock>
  );
}
