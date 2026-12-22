import type { LevelViewProps } from '../../../platform/contracts.ts';
import { ChipPanel, Segmented } from '../../../platform/ui/kit.tsx';
import { ALGO_NAME, ALGOS, MAX_ITEMS, inputOf, runOf, type SandboxAlgo, type SandboxAction, type SandboxState } from '../levels/sandboxRuntime.ts';
import { Replay } from './Replay.tsx';
import './algo.css';

/** Algorithm, data, target, and the replay over the engine's event stream. */
export function SandboxPanel({ state, dispatch, autoPlaying }: LevelViewProps<SandboxState, SandboxAction>) {
  const run = runOf(state);
  const ev = state.cursor > 0 ? run.events[state.cursor - 1] : null;
  const search = state.algo !== 'insertion';
  return (
    <ChipPanel className="ad" aria-label="算法沙盒" data-testid="algo-panel">
      <div className="ad__row">
        <Segmented aria-label="算法" value={state.algo} onChange={(v) => !autoPlaying && dispatch({ type: 'algo', algo: v as SandboxAlgo })} options={ALGOS.map((a) => ({ value: a, label: ALGO_NAME[a], testId: `sandbox-algo-${a}` }))} />
        <label className="ad__field ad__field--wide">
          数据
          <input className="aq__input" value={state.text} disabled={autoPlaying} data-testid="sandbox-data" placeholder={`最多 ${MAX_ITEMS} 个 0–999 的整数`} onChange={(e) => dispatch({ type: 'text', text: e.target.value })} />
        </label>
        {search ? (
          <label className="ad__field">
            目标
            <input className="aq__input" type="number" min={0} max={999} value={state.target} disabled={autoPlaying} data-testid="sandbox-target" onChange={(e) => dispatch({ type: 'target', target: Number(e.target.value) })} />
          </label>
        ) : null}
        <span className="mono">{run.summary}</span>
      </div>
      <div className="ad__row">
        <Replay cursor={state.cursor} length={run.events.length} onSet={(cursor) => dispatch({ type: 'cursor', cursor })} caption={ev ? ev.note : '按播放，逐步回放。'} disabled={autoPlaying} intervalMs={700} testId="sandbox-replay" />
        {search ? <span className="faint">查找前先排好序：两种查找都假设表是有序的。现在是 {inputOf(state).join(' ')}</span> : null}
      </div>
    </ChipPanel>
  );
}
