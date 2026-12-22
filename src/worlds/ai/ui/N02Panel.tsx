import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Slider, Toggle } from '../../../platform/ui/kit.tsx';
import { fmt } from '../levels/common.ts';
import { ACTIVATIONS, ACT_ZH, FOLDS, N02_QUESTIONS, PROBE_RANGE, type N02Action, type N02LevelState } from '../levels/N02.runtime.ts';
import { AiStrip, Choice } from './AiKit.tsx';

const SHORT = { saturatedFn: '0 到 1，慢慢变平', zeroGradientFn: '处处没有坡', nonSaturatingPosFn: '右边坡总是 1' } as const;

export function N02Panel({ state, dispatch, autoPlaying }: LevelViewProps<N02LevelState, N02Action>) {
  return (
    <AiStrip label="激活函数：精确控制">
      <div className="ak-row">
        <Slider label="滚珠 x" value={state.probeX} min={PROBE_RANGE[0]} max={PROBE_RANGE[1]} step={0.25} disabled={autoPlaying} onChange={(x) => dispatch({ type: 'setProbe', x })} format={(v) => fmt(v, 2)} testId="n02-probe" />
        <span className="ak-line">
          <span className="ak-note">两层中间垫</span>
          <Choice label="两层中间垫哪块模板" testId="n02-fold" value={state.fold} disabled={autoPlaying} onChange={(fold) => dispatch({ type: 'mount', fold })} options={FOLDS.map((f) => ({ value: f, label: f === 'none' ? '不垫' : ACT_ZH[f] }))} />
        </span>
        <span className="ak-line">
          {ACTIVATIONS.map((fn) => (
            <Toggle key={fn} checked={state.visibleActivations[fn]} onChange={() => !autoPlaying && dispatch({ type: 'toggleVisible', fn })} label={ACT_ZH[fn]} testId={`n02-show-${fn}`} />
          ))}
        </span>
      </div>
      <div className="ak-row">
        {N02_QUESTIONS.map((q) => (
          <span className="ak-line" key={q.key} title={q.text}>
            <span className="ak-note">{SHORT[q.key]}</span>
            <Choice label={q.text} testId={`n02-${q.key}`} value={state[q.key] || null} disabled={autoPlaying} onChange={(fn) => dispatch({ type: 'answer', question: q.key, fn })} options={ACTIVATIONS.map((fn) => ({ value: fn, label: ACT_ZH[fn] }))} />
          </span>
        ))}
      </div>
    </AiStrip>
  );
}
