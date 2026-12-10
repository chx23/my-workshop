import type { LevelViewProps } from '../../../platform/contracts.ts';
import { ChipPanel, Segmented } from '../../../platform/ui/kit.tsx';
import { ALGO_NAME, ALGOS, inputOf, MAX_ITEMS, runOf, type SandboxAlgo, type SandboxAction, type SandboxState } from '../levels/sandboxRuntime.ts';
import { Replay } from './Replay.tsx';
import './algo.css';

/** S-ALGO dock: algorithm, data, target and the replay over the engine's event stream. */
export function SandboxPanel({ state, dispatch, autoPlaying }: LevelViewProps<SandboxState, SandboxAction>) {
  const run = runOf(state);
  const ev = state.cursor > 0 ? run.events[state.cursor - 1] : null;
  const search = state.algo !== 'insertion';
  return (
    <div className="ad" data-testid="algo-panel">
      <ChipPanel
        className="ad__main"
        title={
          <Segmented
            aria-label="算法"
            value={state.algo}
            onChange={(v) => !autoPlaying && dispatch({ type: 'algo', algo: v as SandboxAlgo })}
            options={ALGOS.map((a) => ({ value: a, label: ALGO_NAME[a], testId: `sandbox-algo-${a}` }))}
          />
        }
        actions={<span className="faint">{run.summary}</span>}
      >
        <div className="ad__col">
          <div className="ad__row">
            <label className="ad__row" style={{ flexWrap: 'nowrap' }}>
              数据
              <input
                className="aq__input"
                style={{ flex: '0 0 280px', maxWidth: 'none' }}
                value={state.text}
                disabled={autoPlaying}
                data-testid="sandbox-data"
                placeholder={`最多 ${MAX_ITEMS} 个 0–999 的整数`}
                onChange={(e) => dispatch({ type: 'text', text: e.target.value })}
              />
            </label>
            {search ? (
              <label className="ad__row" style={{ flexWrap: 'nowrap' }}>
                目标
                <input
                  className="aq__input"
                  style={{ flex: '0 0 80px', minWidth: 0 }}
                  type="number"
                  min={0}
                  max={999}
                  value={state.target}
                  disabled={autoPlaying}
                  data-testid="sandbox-target"
                  onChange={(e) => dispatch({ type: 'target', target: Number(e.target.value) })}
                />
              </label>
            ) : null}
          </div>
          {search ? <p className="ad__status faint">查找前会先把数据排好序：课件的两种查找都假设表是有序的。现在是 {inputOf(state).join(' ')}</p> : null}
          <Replay
            cursor={state.cursor}
            length={run.events.length}
            onSet={(cursor) => dispatch({ type: 'cursor', cursor })}
            caption={ev ? ev.note : '点「播放」逐步回放。'}
            disabled={autoPlaying}
            intervalMs={700}
            testId="sandbox-replay"
          />
        </div>
      </ChipPanel>
    </div>
  );
}
