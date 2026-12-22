import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button } from '../../../platform/ui/kit.tsx';
import { BLOCK_ZH, executeTransformerBlockGraph, type BlockNodeId } from '../levels/neuralLevels.ts';
import { N07_CANDIDATES, N07_GUESSES, hasEdge, isResidual, type N07Action, type N07LevelState } from '../levels/N07.runtime.ts';
import { AiStrip, Choice, Readout } from './AiKit.tsx';

const zh = (id: string) => BLOCK_ZH[id as BlockNodeId] ?? id;

export function N07Panel({ state, dispatch, autoPlaying }: LevelViewProps<N07LevelState, N07Action>) {
  const exec = executeTransformerBlockGraph(state.edges);
  const ok = exec.topologyValid && exec.maxAbsDiff < 1e-5;
  return (
    <AiStrip label="一层 Transformer：精确控制">
      <div className="ak-chips" data-testid="n07-edges">
        {N07_CANDIDATES.map((e) => {
          const on = hasEdge(state, e);
          return (
            <button key={`${e.source}-${e.target}`} type="button" className="ak-chip" aria-pressed={on} data-tone={isResidual(e) && on ? 'next' : undefined} disabled={autoPlaying} data-testid={`n07-edge-${e.source}-${e.target}`} onClick={() => dispatch({ type: 'toggleEdge', source: e.source, target: e.target })}>
              {zh(e.source)} 接 {zh(e.target)}
            </button>
          );
        })}
      </div>
      <div className="ak-row">
        <span className="ak-line">
          <span className="ak-note">先猜：叠六层，哪一摞还留着原来的词</span>
          <Choice label="叠六层，哪一摞还留着原来的词" testId="n07-guess" value={state.guess} disabled={autoPlaying} onChange={(guess) => dispatch({ type: 'setGuess', guess })} options={N07_GUESSES} />
        </span>
        <Button size="sm" variant="primary" disabled={autoPlaying} onClick={() => dispatch({ type: 'runAblation' })} data-testid="n07-ablation">
          叠起来量
        </Button>
        <span className="ak-note" data-tone={ok ? 'green' : 'coral'}>
          {ok ? '这一层接对了。' : exec.errors[0]?.replaceAll(' → ', '到') ?? '线还没接完。'}
        </span>
        <Readout label="和真正的一层差" tone={ok ? 'green' : 'dim'} testId="n07-diff">
          {exec.userOutput ? exec.maxAbsDiff.toExponential(1) : '没算出来'}
        </Readout>
      </div>
    </AiStrip>
  );
}
