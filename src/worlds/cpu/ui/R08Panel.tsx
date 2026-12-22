import { useEffect, useMemo } from 'react';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button, Segmented, Slider } from '../../../platform/ui/kit.tsx';
import { mapAddress } from '../engine/cache.ts';
import { accessesOf, baseOf, configLabel, pct, R08_CONFIGS, R08_SOURCES, R08_TARGET, rateText, replayOf, type R08Action, type R08State, type WalkOrder } from '../levels/r08Runtime.ts';
import { Readout, Strip } from './Strip.tsx';

const bits = (n: number, w: number) => (w === 0 ? '' : n.toString(2).padStart(w, '0'));

/** Exact values and keyboard access; the two caches above show the same thing with trays. */
export function R08Panel({ state, dispatch, autoPlaying }: LevelViewProps<R08State, R08Action>) {
  const cfg = R08_CONFIGS[state.config];
  const replay = useMemo(() => replayOf(state), [state]);
  const other = useMemo(() => rateText({ ...state, order: state.order === 'row' ? 'col' : 'row' }), [state]);
  const last = state.cursor > 0 ? replay.events[state.cursor - 1] : null;
  const total = accessesOf(state).length;
  const done = state.cursor >= total;
  const side = state.own ? 16 : 8;

  useEffect(() => {
    if (!state.playing) return undefined;
    const t = window.setInterval(() => dispatch({ type: 'step' }), state.own ? 90 : 260);
    return () => window.clearInterval(t);
  }, [state.playing, state.own, dispatch]);

  const [off, idx] = [Math.log2(cfg.blockWords), Math.log2(cfg.lines)];
  const addr = last?.access.addr ?? null;
  const m = addr === null ? null : mapAddress(addr, cfg);
  return (
    <Strip label="缓存：精确控制">
      <div className="cs-row">
        <Segmented
          aria-label="遍历次序"
          value={state.order}
          onChange={(order: WalkOrder) => !autoPlaying && dispatch({ type: 'order', order })}
          options={[
            { value: 'row', label: `按${state.own ? '屏幕' : '数组'}的行，地址 +1`, testId: 'r08-order-row' },
            { value: 'col', label: `按${state.own ? '屏幕' : '数组'}的列，地址 +${side}`, testId: 'r08-order-col' },
          ]}
        />
        <Segmented
          aria-label="缓存分成几个缓存行"
          value={state.config}
          onChange={(index) => !autoPlaying && dispatch({ type: 'config', index })}
          options={R08_CONFIGS.map((c, i) => ({ value: i, label: configLabel(c), testId: `r08-config-${i}` }))}
        />
        <Readout label={`${done ? '命中率' : '命中几次'}，目标 ${pct(R08_TARGET)}`} tone={!done ? 'plain' : replay.hitRate >= R08_TARGET ? 'good' : 'bad'} testId="r08-rate">
          {rateText(state)}
        </Readout>
        <Readout label={state.order === 'row' ? '换成按列' : '换成按行'} testId="r08-other-rate">
          {other}
        </Readout>
      </div>
      <div className="cs-row">
        <label className="cs-select">
          看哪个数
          <select value={addr === null ? '' : addr - baseOf(state)} data-testid="r08-word" disabled={autoPlaying} onChange={(e) => dispatch({ type: 'locate', word: Number(e.target.value) })}>
            <option value="" disabled>
              选择
            </option>
            {Array.from({ length: total }, (_, k) => (
              <option value={k} key={k}>{`a[${Math.floor(k / side)}][${k % side}]`}</option>
            ))}
          </select>
        </label>
        <label className="cs-select">
          看哪个缓存行
          <select value="" data-testid="r08-line" disabled={autoPlaying} onChange={(e) => dispatch({ type: 'line', index: Number(e.target.value) })}>
            <option value="" disabled>
              选择
            </option>
            {Array.from({ length: cfg.lines }, (_, k) => (
              <option value={k} key={k}>
                缓存行 {k}
              </option>
            ))}
          </select>
        </label>
        {m && addr !== null ? (
          <p className="r08-addr mono" data-testid="r08-addr" aria-live="polite">
            地址 {addr.toString(16).toUpperCase()} = <span className="r08__tag">{bits(m.tag, 12 - idx - off)}</span> <span className="r08__idx">{bits(m.index, idx)}</span> <span className="r08__off">{bits(m.offset, off)}</span>{' '}
            <b className={last?.hit ? 'v8p__ok' : 'v8p__bad'}>{last?.hit ? '命中' : last?.evictedTag !== null ? '未命中，挤掉旧块' : '未命中，这个缓存行是空的'}</b>
          </p>
        ) : (
          <p className="faint r08-addr">还没有读。按「读一次」开始</p>
        )}
        <span className="cs-gap" />
        <Slider label="回放" value={state.cursor} min={0} max={total} onChange={(n) => dispatch({ type: 'cursor', n })} format={(v) => `${v} / ${total}`} disabled={autoPlaying} testId="r08-cursor" />
        <Button size="sm" onClick={() => dispatch({ type: 'step' })} disabled={autoPlaying} data-testid="r08-step">
          读一次
        </Button>
        <Button size="sm" onClick={() => dispatch({ type: 'play', on: !state.playing })} disabled={autoPlaying} data-testid="r08-play">
          {state.playing ? '暂停' : '连续'}
        </Button>
      </div>
      <p className="sr-only" data-testid="r08-strip">
        {replay.events
          .slice(0, state.cursor)
          .map((e) => (e.hit ? '命中' : '未命中'))
          .join('，')}
      </p>
      <pre className="sr-only" data-testid="r08-code">
        {R08_SOURCES[state.order]}
      </pre>
    </Strip>
  );
}
