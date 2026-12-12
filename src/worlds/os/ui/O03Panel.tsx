import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button, Slider } from '../../../platform/ui/kit.tsx';
import { slotsPerPeriod } from '../engine/scheduler.ts';
import { focusRound, pct } from '../levels/common.ts';
import { formatFraction, O03_ROUNDS, OPTIONS, parseSlots, revealed, SECOND_US, SIM_FULL, SIM_IO, SLICE_US, SWITCH_US, TUNE, tuneVerdict, type O03Action, type O03State } from '../levels/O03.runtime.ts';
import { ChoiceCards, Note, OsDock, Readout, RoundPicker } from './OsKit.tsx';

export function O03Panel({ state, dispatch, autoPlaying, grade }: LevelViewProps<O03State, O03Action>) {
  const failed = grade && !grade.passed ? focusRound(grade.focus) : null;
  const v = tuneVerdict(state.quantum);
  const roundState = (i: number) => (failed === i ? 'fail' : (i === 3 ? v.okU && v.okGap : revealed(state, i)) ? 'done' : 'todo');
  const exact = slotsPerPeriod(SLICE_US, SWITCH_US, SECOND_US);
  return (
    <OsDock title="时间片与利用率" testId="os-panel" actions={<span className="faint">利用率 = 有效运行 ÷（有效运行 + 切换开销）</span>}>
      <RoundPicker testId="o03-rounds" value={state.round} disabled={autoPlaying} onChange={(index) => dispatch({ type: 'selectRound', index })} rounds={O03_ROUNDS.map((r, i) => ({ label: r.label, state: roundState(i) }))} />
      {state.round === 0 ? (
        <>
          <p className="os-q">
            时间片 <strong>50 ms</strong>，每次上下文切换最多 <strong>1 µs</strong>。如果每个进程都用满时间片，1 秒钟里最多能给多少个进程各一个完整的时间片？
          </p>
          <div className="os-row">
            <input className="os-input" inputMode="decimal" aria-label="个数" placeholder="个数" value={state.slotsText} disabled={autoPlaying} data-testid="o03-slots" onChange={(e) => dispatch({ type: 'setSlots', text: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && dispatch({ type: 'commitSlots' })} />
            <Button size="sm" disabled={autoPlaying || parseSlots(state.slotsText) === null} data-testid="o03-commit" onClick={() => dispatch({ type: 'commitSlots' })}>
              揭晓
            </Button>
            {revealed(state, 0) ? <Note tone="gold">1 000 000 µs ÷ (50 000 + 1) µs = {exact.toFixed(4)}，约 20 个（课本答案：almost 20）</Note> : <Note>先估一个数，再揭晓。</Note>}
          </div>
        </>
      ) : null}
      {state.round === 1 || state.round === 2 ? (
        <>
          <p className="os-q">
            {state.round === 1 ? (
              <>每个进程都把 50 ms 时间片<strong>用满</strong>，切换 1 µs。CPU 真正在执行进程的时间占多少？</>
            ) : (
              <>
                现在每个进程只运行 <strong>1 µs</strong> 就发出读盘请求，时间片立刻结束、切换给下一个。CPU 真正在执行进程的时间占多少？
              </>
            )}
          </p>
          <ChoiceCards
            testId={`o03-pick-${state.round}`}
            value={state.picks[state.round]}
            disabled={autoPlaying}
            onChange={(id) => dispatch({ type: 'pick', round: state.round as 1 | 2, id })}
            options={OPTIONS[state.round as 1 | 2].map((o) => ({ value: o.id, label: formatFraction(o.value), note: revealed(state, state.round) ? o.note : undefined }))}
          />
          {revealed(state, state.round) ? (
            <Note tone="gold">
              调度器模拟：{state.round === 1 ? `4 个进程轮转，利用率 ${formatFraction({ num: SIM_FULL.busy, den: SIM_FULL.makespan })}，即 50 000 / 50 001（课本答案印作 5000 / 5001；按 50 ms = 50 000 µs 精确计算是前者）` : `3 个进程轮流读盘，CPU 从不空闲，利用率 ${pct(SIM_IO.utilisation, 0)}`}
            </Note>
          ) : (
            <Note>先选一个预测，塔边的利用率表才会揭晓。</Note>
          )}
        </>
      ) : null}
      {state.round === 3 ? (
        <>
          <p className="os-q">
            一台旧机器切换一次要 <strong>{TUNE.switchCost} ms</strong>，3 个进程各要算 {TUNE.cpu} ms。拖动钟面外环或滑块，选一个时间片。利用率至少 <strong>{pct(TUNE.targetU, 0)}</strong>，每个进程两次轮到之间最多等 <strong>{TUNE.maxGap} ms</strong>。
          </p>
          <div className="os-row">
            <div style={{ width: 260 }}>
              <Slider label="时间片" value={state.quantum} min={TUNE.min} max={TUNE.max} step={TUNE.step} format={(q) => `${q} ms`} disabled={autoPlaying} testId="o03-quantum" onChange={(quantum) => dispatch({ type: 'setQuantum', quantum })} />
            </div>
            <Readout label="利用率" tone={v.okU ? 'green' : 'coral'} testId="o03-util">
              {pct(v.u, 1)}
            </Readout>
            <Readout label="最长等待" tone={v.okGap ? 'green' : 'coral'} testId="o03-gap">
              {v.gap} ms
            </Readout>
          </div>
        </>
      ) : null}
    </OsDock>
  );
}
