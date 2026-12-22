import { useEffect, useMemo } from 'react';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button, Slider, Toggle } from '../../../platform/ui/kit.tsx';
import { stageAt } from '../engine/pipeline.ts';
import { STAGE_NAMES, TRAY_TINTS } from '../levels/beltView.ts';
import { beltSchedule, R07_BODY, R07_BUDGET, R07_DATA, R07_IDENTITY, r07Output, r07Schedule, type R07Action, type R07State } from '../levels/r07Runtime.ts';
import { Readout, Strip } from './Strip.tsx';

const STAGE: Record<string, string> = { IF: STAGE_NAMES[0], ID: STAGE_NAMES[1], EX: STAGE_NAMES[2], MEM: STAGE_NAMES[3], WB: STAGE_NAMES[4], stall: '等待' };
const HOW = { 'forward-ex': '从运算台转发', 'forward-mem': '从访存台转发', regfile: '等它写回寄存器' } as const;

/** The belt itself does the work; this strip gives exact values and a way in for the keyboard. */
export function R07Panel({ state, dispatch, autoPlaying }: LevelViewProps<R07State, R07Action>) {
  const sched = useMemo(() => r07Schedule(state), [state]);
  const belt = useMemo(() => beltSchedule(state), [state]);
  const want = useMemo(() => r07Output(R07_IDENTITY, R07_DATA[0]), []);
  const got = useMemo(() => r07Output(state.order, R07_DATA[0]), [state.order]);
  const same = useMemo(() => R07_DATA.every((d) => (r07Output(state.order, d) ?? []).join() === (r07Output(R07_IDENTITY, d) ?? []).join()), [state.order]);
  const n = state.order.length;

  useEffect(() => {
    if (!state.playing) return undefined;
    const t = window.setInterval(() => dispatch({ type: 'clock' }), state.own ? 130 : 420);
    return () => window.clearInterval(t);
  }, [state.playing, state.own, dispatch]);

  return (
    <Strip label="流水线：精确控制">
      <div className="cs-row">
        <ol className="r07-order" aria-label="指令顺序">
          {state.order.map((k, i) => (
            <li key={k} style={{ borderColor: TRAY_TINTS[k] }} data-stall={sched.rows[i].stalls > 0 || undefined}>
              <button type="button" aria-label={`第 ${i + 1} 条往前挪`} disabled={autoPlaying || i === 0} onClick={() => dispatch({ type: 'move', from: i, to: i - 1 })} data-testid={`r07-up-${i}`}>
                ‹
              </button>
              <span className="mono" title={R07_BODY[k]}>
                {sched.rows[i].instr.text.split(/[ ,]+/).slice(0, 2).join(' ')}
              </span>
              <button type="button" aria-label={`第 ${i + 1} 条往后挪`} disabled={autoPlaying || i === n - 1} onClick={() => dispatch({ type: 'move', from: i, to: i + 1 })} data-testid={`r07-down-${i}`}>
                ›
              </button>
            </li>
          ))}
        </ol>
      </div>
      <div className="cs-row">
        <Readout label={`总拍数，目标 ${R07_BUDGET}`} tone={sched.totalCycles <= R07_BUDGET ? 'good' : 'bad'} testId="r07-cycles">
          {sched.totalCycles}
        </Readout>
        <Toggle checked={state.forwarding} onChange={(on) => !autoPlaying && dispatch({ type: 'forwarding', on })} label="转发线" testId="r07-forwarding" />
        <p className={same ? 'v8p__ok' : 'v8p__bad'} data-testid="r07-result" aria-live="polite">
          {same ? `输出 ${got?.join(' ')}，和原来相同` : `输出 ${got?.join(' ') ?? '出错'}，原来是 ${want?.join(' ')}。有指令用了还没算好的数`}
        </p>
        <span className="cs-gap" />
        <Slider label="时钟" value={state.cycle} min={0} max={belt.totalCycles} onChange={(v) => dispatch({ type: 'cycle', n: v })} format={(v) => (v === 0 ? '未开始' : `第 ${v} 拍`)} disabled={autoPlaying} testId="r07-cycle" />
        <Button size="sm" onClick={() => dispatch({ type: 'clock' })} disabled={autoPlaying} data-testid="r07-clock">
          走一拍
        </Button>
        <Button size="sm" onClick={() => dispatch({ type: 'play', on: !state.playing })} disabled={autoPlaying} data-testid="r07-play">
          {state.playing ? '暂停' : '连续'}
        </Button>
      </div>
      <table className="sr-only" data-testid="r07-table">
        <caption>每条指令在每一拍的位置</caption>
        <tbody>
          {sched.rows.map((row, i) => (
            <tr key={i}>
              <th scope="row">{row.instr.text.split(';')[0].trim()}</th>
              {Array.from({ length: sched.totalCycles }, (_, k) => (
                <td key={k}>{STAGE[stageAt(row, k + 1) ?? ''] ?? ''}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="sr-only" data-testid="r07-hazards">
        {sched.rows.flatMap((row) =>
          row.hazards
            .filter((h) => h.via !== 'regfile' || h.stalls > 0)
            .map((h) => (
              <li key={`${row.instr.index}-${h.loc}`}>
                {row.instr.text.split(',')[0]} 要读 {h.loc}（{sched.rows[h.producer].instr.text.split(',')[0]} 写的）：{HOW[h.via]}
                {h.stalls > 0 ? `，停 ${h.stalls} 拍` : '，不停'}
              </li>
            ))
        )}
      </ul>
    </Strip>
  );
}
