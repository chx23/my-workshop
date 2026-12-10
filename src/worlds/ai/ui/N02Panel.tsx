import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Slider, Toggle } from '../../../platform/ui/kit.tsx';
import { fmt } from '../levels/common.ts';
import type { N02State } from '../levels/neuralLevels.ts';
import { ACTIVATIONS, ACT_ZH, N02_QUESTIONS, PROBE_RANGE, SATURATION_X, type N02Action } from '../levels/N02.runtime.ts';
import { AiDock, Choice } from './AiKit.tsx';

export function N02Panel({ state, dispatch, autoPlaying }: LevelViewProps<N02State, N02Action>) {
  return (
    <AiDock title="激活函数" testId="ai-panel" actions={<span className="faint">粗带是函数，旁边红色细带是它的导数</span>}>
      <div className="ak-row">
        <div style={{ flex: 1, minWidth: 260 }}>
          <Slider
            label="探针 x"
            value={state.probeX}
            min={PROBE_RANGE[0]}
            max={PROBE_RANGE[1]}
            step={0.25}
            disabled={autoPlaying}
            onChange={(x) => dispatch({ type: 'setProbe', x })}
            format={(v) => fmt(v, 2)}
            testId="n02-probe"
          />
        </div>
        {ACTIVATIONS.map((fn) => (
          <Toggle key={fn} checked={state.visibleActivations[fn]} onChange={() => !autoPlaying && dispatch({ type: 'toggleVisible', fn })} label={ACT_ZH[fn]} testId={`n02-show-${fn}`} />
        ))}
      </div>
      {state.probeObservedSaturation ? (
        <p className="ak-note" data-tone="green">
          看到了：|x| ≥ {SATURATION_X} 时，Sigmoid 和 Tanh 的导数几乎贴着 0。
        </p>
      ) : (
        <p className="ak-note">把探针往两边拖到 |x| ≥ {SATURATION_X}，看导数带变成什么样。</p>
      )}
      {N02_QUESTIONS.map((q) => (
        <div className="ak-row" key={q.key} style={{ gap: 4 }}>
          <span className="ak-note" style={{ minWidth: 330 }}>
            {q.text}
          </span>
          <Choice label={q.text} testId={`n02-${q.key}`} value={state[q.key] || null} disabled={autoPlaying} onChange={(fn) => dispatch({ type: 'answer', question: q.key, fn })} options={ACTIVATIONS.map((fn) => ({ value: fn, label: ACT_ZH[fn] }))} />
        </div>
      ))}
    </AiDock>
  );
}
