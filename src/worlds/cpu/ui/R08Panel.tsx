import { useEffect, useMemo } from 'react';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { CodeEditor } from '../../../platform/ui/CodeEditor.tsx';
import { Button, ChipPanel, Segmented, Slider, Stat } from '../../../platform/ui/kit.tsx';
import { mapAddress } from '../engine/cache.ts';
import { configLabel, pct, R08_BASE, R08_CONFIGS, R08_SOURCES, R08_TARGET, r08Cache, r08Run, type R08Action, type R08State, type WalkOrder } from '../levels/r08Runtime.ts';
import './cpu.css';

const bits = (n: number, w: number) => (w === 0 ? '' : n.toString(2).padStart(w, '0'));

export function R08Panel({ state, dispatch, autoPlaying }: LevelViewProps<R08State, R08Action>) {
  const run = r08Run(state.order);
  const cfg = R08_CONFIGS[state.config];
  const full = useMemo(() => r08Cache(state.order, state.config), [state.order, state.config]);
  const other = useMemo(() => r08Cache(state.order === 'row' ? 'col' : 'row', state.config), [state.order, state.config]);
  const events = full.events.slice(0, state.cursor);
  const last = events[events.length - 1] ?? null;
  const hitsSoFar = events.filter((e) => e.hit).length;
  const total = run.accesses.length;
  const execLine = last ? (run.program.addrToLine[last.access.pc] ?? null) : null;

  useEffect(() => {
    if (!state.playing) return undefined;
    const t = window.setInterval(() => dispatch({ type: 'step' }), 260);
    return () => window.clearInterval(t);
  }, [state.playing, dispatch]);

  const offBits = Math.log2(cfg.blockWords);
  const idxBits = Math.log2(cfg.lines);
  const addr = last?.access.addr ?? null;
  const m = addr !== null ? mapAddress(addr, cfg) : null;

  return (
    <div className="r08" data-testid="cpu-panel">
      <ChipPanel className="r08__top" bodyClassName="r08__controls">
        <div className="v8p__row">
          <span className="faint">遍历顺序</span>
          <Segmented
            aria-label="遍历顺序"
            value={state.order}
            onChange={(order: WalkOrder) => !autoPlaying && dispatch({ type: 'order', order })}
            options={[
              { value: 'col', label: '按列求和（地址 +8）', testId: 'r08-order-col' },
              { value: 'row', label: '按行求和（地址 +1）', testId: 'r08-order-row' },
            ]}
          />
        </div>
        <div className="v8p__row">
          <span className="faint">Cache 形状</span>
          <Segmented
            aria-label="Cache 形状"
            value={state.config}
            onChange={(index) => !autoPlaying && dispatch({ type: 'config', index })}
            options={R08_CONFIGS.map((c, i) => ({ value: i, label: configLabel(c), testId: `r08-config-${i}` }))}
          />
        </div>
        <div className="r07__stats">
          <Stat label={`命中率（目标 ${pct(R08_TARGET)}）`} value={pct(full.hitRate)} accent={full.hitRate >= R08_TARGET ? 'var(--green)' : 'var(--coral)'} testId="r08-rate" />
          <Stat label={state.order === 'row' ? '按列对照' : '按行对照'} value={pct(other.hitRate)} testId="r08-other-rate" />
          <Stat label="已回放" value={`${hitsSoFar} / ${events.length} 命中`} />
          <Stat label="输出" value={run.output.join(' ')} />
        </div>
      </ChipPanel>
      <ChipPanel className="r08__trace" title="64 次读内存" bodyClassName="r08__trace-body">
        <div className="row">
          <label className="field" style={{ flexDirection: 'row', alignItems: 'center' }}>
            数组位置
            <select value={addr === null ? '' : addr - R08_BASE} data-testid="r08-word" disabled={autoPlaying}
              onChange={e => dispatch({ type: 'locate', word: Number(e.target.value) })}>
              <option value="" disabled>选择元素</option>
              {Array.from({ length: total }, (_, k) => <option value={k} key={k}>{`a[${k >> 3}][${k % 8}]`}</option>)}
            </select>
          </label>
          <label className="field" style={{ flexDirection: 'row', alignItems: 'center' }}>
            跳至下次访问
            <select value="" data-testid="r08-line" disabled={autoPlaying}
              onChange={e => dispatch({ type: 'line', index: Number(e.target.value) })}>
              <option value="" disabled>选择缓存行</option>
              {Array.from({ length: cfg.lines }, (_, k) => <option value={k} key={k}>第 {k} 行</option>)}
            </select>
          </label>
        </div>
        <div className="r08__strip" data-testid="r08-strip">
          {full.events.map((e, i) => (
            <span key={i} className={i >= state.cursor ? 'is-future' : e.hit ? 'is-hit' : 'is-miss'} title={`${e.access.addr.toString(16).toUpperCase()} ${e.hit ? '命中' : '未命中'}`} />
          ))}
        </div>
        {m && addr !== null ? (
          <p className="r08__addr mono" data-testid="r08-addr">
            地址 {addr.toString(16).toUpperCase()} = <span className="r08__tag">{bits(m.tag, 12 - idxBits - offBits)}</span>
            <span className="r08__idx">{bits(m.index, idxBits)}</span>
            <span className="r08__off">{bits(m.offset, offBits)}</span>
            ：<span className="r08__tag">标记</span> {m.tag.toString(16).toUpperCase()} · <span className="r08__idx">行号</span> {m.index}
            {offBits > 0 ? (
              <>
                {' '}· <span className="r08__off">块内</span> {m.offset}
              </>
            ) : null}
            {' → '}
            <b className={last?.hit ? 'v8p__ok' : 'v8p__bad'}>{last?.hit ? '命中' : last?.evictedTag !== null && last?.evictedTag !== undefined ? '未命中，挤掉了原来的块' : '未命中，行是空的'}</b>
          </p>
        ) : (
          <p className="faint r08__addr">按「读一次」开始回放。地址被拆成 标记 | 行号 | 块内偏移 三段。</p>
        )}
      </ChipPanel>
      <ChipPanel className="asm__editor r08__code" title={state.order === 'row' ? '按行求和程序' : '按列求和程序'} bodyClassName="asm__editor-body">
        <CodeEditor value={R08_SOURCES[state.order]} onChange={() => undefined} language="asm" readOnly marks={{ exec: execLine }} ariaLabel="求和程序" testId="r08-code" />
      </ChipPanel>
      <ChipPanel className="r07__clock" bodyClassName="r07__clock-body">
        <Slider label="回放" value={state.cursor} min={0} max={total} onChange={(n) => dispatch({ type: 'cursor', n })} format={(v) => `${v} / ${total}`} disabled={autoPlaying} testId="r08-cursor" />
        <div className="asm__controls">
          <Button size="sm" onClick={() => dispatch({ type: 'step' })} disabled={autoPlaying} data-testid="r08-step">
            读一次
          </Button>
          <Button size="sm" onClick={() => dispatch({ type: 'play', on: !state.playing })} disabled={autoPlaying} data-testid="r08-play">
            {state.playing ? '暂停' : '连续回放'}
          </Button>
        </div>
      </ChipPanel>
    </div>
  );
}
