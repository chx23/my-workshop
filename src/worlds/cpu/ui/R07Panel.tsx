import { useEffect, useMemo } from 'react';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button, ChipPanel, Slider, Stat, Toggle } from '../../../platform/ui/kit.tsx';
import { stageAt } from '../engine/pipeline.ts';
import { R07_BODY, R07_BUDGET, R07_DATA, R07_IDENTITY, r07Output, r07Schedule, type R07Action, type R07State } from '../levels/r07Runtime.ts';
import { instrColor } from '../scenes/PipelineScene.tsx';
import './cpu.css';

const SHORT: Record<string, string> = { IF: 'F', ID: 'D', EX: 'X', MEM: 'M', WB: 'W', stall: '·' };

export function R07Panel({ state, dispatch, autoPlaying }: LevelViewProps<R07State, R07Action>) {
  const sched = useMemo(() => r07Schedule(state), [state.order, state.forwarding]);
  const want = useMemo(() => r07Output(R07_IDENTITY, R07_DATA[0]), []);
  const got = useMemo(() => r07Output(state.order, R07_DATA[0]), [state.order]);
  const same = useMemo(() => R07_DATA.every((d) => (r07Output(state.order, d) ?? []).join() === (r07Output(R07_IDENTITY, d) ?? []).join()), [state.order]);
  const total = sched.totalCycles;
  const n = state.order.length;

  useEffect(() => {
    if (!state.playing) return undefined;
    const t = window.setInterval(() => dispatch({ type: 'clock' }), 420);
    return () => window.clearInterval(t);
  }, [state.playing, dispatch]);

  const cycles = Array.from({ length: total }, (_, k) => k + 1);
  return (
    <div className="r07" data-testid="cpu-panel">
      <ChipPanel className="r07__top" bodyClassName="r07__stats">
        <Stat label={`总周期（预算 ${R07_BUDGET}）`} value={`${total}`} accent={total <= R07_BUDGET ? 'var(--green)' : 'var(--coral)'} testId="r07-cycles" />
        <Stat label="CPI" value={sched.cpi.toFixed(2)} />
        <Stat label="停顿" value={`${sched.stallCycles} 拍`} />
        <Toggle checked={state.forwarding} onChange={(on) => !autoPlaying && dispatch({ type: 'forwarding', on })} label="旁路转发" testId="r07-forwarding" />
      </ChipPanel>
      <ChipPanel className="r07__table-wrap" title="指令顺序与时空图" bodyClassName="r07__table-body">
        <table className="r07__table mono" data-testid="r07-table">
          <thead>
            <tr>
              <th className="r07__mv" />
              <th className="r07__text">指令</th>
              {cycles.map((c) => (
                <th key={c} className={c === state.cycle ? 'is-now' : undefined}>
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sched.rows.map((row, i) => {
              const movable = i < n;
              return (
                <tr key={`${row.instr.pc}-${i}`} className={row.stalls > 0 ? 'has-stall' : undefined}>
                  <td className="r07__mv">
                    {movable ? (
                      <>
                        <button type="button" aria-label="上移" disabled={autoPlaying || i === 0} onClick={() => dispatch({ type: 'move', from: i, to: i - 1 })} data-testid={`r07-up-${i}`}>
                          ↑
                        </button>
                        <button type="button" aria-label="下移" disabled={autoPlaying || i === n - 1} onClick={() => dispatch({ type: 'move', from: i, to: i + 1 })} data-testid={`r07-down-${i}`}>
                          ↓
                        </button>
                      </>
                    ) : null}
                  </td>
                  <td className="r07__text" style={{ borderLeftColor: instrColor(i) }} title={movable ? R07_BODY[state.order[i]] : 'HLT'}>
                    {row.instr.text.split(';')[0].trim()}
                    {row.stalls > 0 ? <span className="r07__stall">停 {row.stalls}</span> : null}
                  </td>
                  {cycles.map((c) => {
                    const st = stageAt(row, c);
                    return (
                      <td key={c} className={[st ? `st-${st}` : '', c === state.cycle ? 'is-now' : ''].join(' ')} style={st && st !== 'stall' ? { color: instrColor(i) } : undefined}>
                        {st ? SHORT[st] : ''}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className={same ? 'v8p__ok' : 'v8p__bad'} data-testid="r07-result">
          {same ? `真机运行：输出 ${got?.join(' ')}，和原程序相同（3 组数据）` : `真机运行：输出 ${got?.join(' ') ?? '出错'}，原程序是 ${want?.join(' ')}。有指令跑到了它依赖的指令前面。`}
        </p>
        <ul className="r07__hazards" data-testid="r07-hazards">
          {sched.rows.flatMap((row) =>
            row.hazards
              .filter((h) => h.via !== 'regfile' || h.stalls > 0)
              .map((h) => {
                const prod = sched.rows[h.producer].instr.text.split(',')[0];
                const how = h.via === 'forward-ex' ? '从执行级转发' : h.via === 'forward-mem' ? '从访存级转发' : '等它写回寄存器';
                return (
                  <li key={`${row.instr.index}-${h.loc}`} className={h.stalls > 0 ? 'is-stall' : undefined}>
                    {row.instr.text.split(',')[0]} 要读 {h.loc}（{prod} 写的）：{how}
                    {h.stalls > 0 ? `，停 ${h.stalls} 拍` : '，不停'}
                  </li>
                );
              }),
          )}
        </ul>
        <p className="faint r07__legend">F 取指 · D 译码读寄存器 · X 执行 · M 访存 · W 写回 · 「·」停顿等待</p>
      </ChipPanel>
      <ChipPanel className="r07__clock" bodyClassName="r07__clock-body">
        <Slider label="时钟" value={state.cycle} min={0} max={total} onChange={(v) => dispatch({ type: 'cycle', n: v })} format={(v) => (v === 0 ? '未开始' : `第 ${v} 拍`)} disabled={autoPlaying} testId="r07-cycle" />
        <div className="asm__controls">
          <Button size="sm" onClick={() => dispatch({ type: 'clock' })} disabled={autoPlaying} data-testid="r07-clock">
            走一拍
          </Button>
          <Button size="sm" onClick={() => dispatch({ type: 'play', on: !state.playing })} disabled={autoPlaying} data-testid="r07-play">
            {state.playing ? '暂停' : '连续播放'}
          </Button>
        </div>
      </ChipPanel>
    </div>
  );
}
