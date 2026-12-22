import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button, Slider } from '../../../platform/ui/kit.tsx';
import { slotsPerPeriod } from '../engine/scheduler.ts';
import { focusRound, pct } from '../levels/common.ts';
import { formatFraction, O03_ROUNDS, OPTIONS, parseSlots, revealed, SECOND_US, SIM_FULL, SIM_IO, SLICE_US, SWITCH_US, TUNE, tuneVerdict, type O03Action, type O03State } from '../levels/O03.runtime.ts';
import { ChoiceCards, Note, OsStrip, Readout, RoundPicker } from './OsKit.tsx';

const QUESTIONS = [
  '时间片 50 ms，换一次进程要 1 µs。每人都用满一片，1 秒最多排几片？',
  '每个进程都把 50 ms 用满，再花 1 µs 换人。CPU 干活的时间占多少？',
  '每个进程只跑 1 µs 就去读盘，马上又要换人。CPU 干活的时间占多少？',
  `旧机器换一次人要 ${TUNE.switchCost} ms。让利用率至少 ${pct(TUNE.targetU, 0)}，每人最多等 ${TUNE.maxGap} ms。`,
] as const;

export function O03Panel({ state, dispatch, autoPlaying, grade }: LevelViewProps<O03State, O03Action>) {
  const failed = grade && !grade.passed ? focusRound(grade.focus) : null;
  const v = tuneVerdict(state.quantum);
  const roundState = (i: number) => (failed === i ? 'fail' : (i === 3 ? v.okU && v.okGap : revealed(state, i)) ? 'done' : 'todo');
  const round = state.round as 0 | 1 | 2 | 3;
  const open = revealed(state, round);
  const picked = round === 1 || round === 2 ? OPTIONS[round].find((o) => o.id === state.picks[round]) : undefined;
  return (
    <OsStrip label="时间片与利用率：精确控制" testId="os-panel">
      <div className="os-row">
        <RoundPicker testId="o03-rounds" value={round} disabled={autoPlaying} onChange={(index) => dispatch({ type: 'selectRound', index })} rounds={O03_ROUNDS.map((r, i) => ({ label: r.label, state: roundState(i) }))} />
        <p className="os-q">{QUESTIONS[round]}</p>
      </div>
      <div className="os-row">
        {round === 0 ? (
          <>
            <input className="os-input os-input--num" inputMode="decimal" aria-label="个数" placeholder="几片" value={state.slotsText} disabled={autoPlaying} data-testid="o03-slots" onChange={(e) => dispatch({ type: 'setSlots', text: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && dispatch({ type: 'commitSlots' })} />
            <Button size="sm" disabled={autoPlaying || parseSlots(state.slotsText) === null} data-testid="o03-commit" onClick={() => dispatch({ type: 'commitSlots' })}>
              揭晓
            </Button>
            {open ? <Note tone="gold">1 000 000 µs ÷ (50 000 + 1) µs = {slotsPerPeriod(SLICE_US, SWITCH_US, SECOND_US).toFixed(4)}，约 20 片。课本答案：almost 20。</Note> : <Note>先估一个数，再揭晓。</Note>}
          </>
        ) : null}
        {round === 1 || round === 2 ? (
          <>
            <ChoiceCards testId={`o03-pick-${round}`} value={state.picks[round]} disabled={autoPlaying} onChange={(id) => dispatch({ type: 'pick', round, id })} options={OPTIONS[round].map((o) => ({ value: o.id, label: formatFraction(o.value) }))} />
            {!open ? (
              <Note>先选一个，再看墙边那根管子。</Note>
            ) : round === 1 ? (
              <Note tone="gold">你选的是「{picked?.note}」。算出来 {formatFraction({ num: SIM_FULL.busy, den: SIM_FULL.makespan })}，就是 50 000 / 50 001。课本印作 5000 / 5001。</Note>
            ) : (
              <Note tone="gold">你选的是「{picked?.note}」。算出来 {pct(SIM_IO.utilisation, 0)}：CPU 从不空闲，却有一半时间在换人。</Note>
            )}
          </>
        ) : null}
        {round === 3 ? (
          <>
            <div style={{ width: 300 }}>
              <Slider label="时间片" value={state.quantum} min={TUNE.min} max={TUNE.max} step={TUNE.step} format={(q) => `${q} ms`} disabled={autoPlaying} testId="o03-quantum" onChange={(quantum) => dispatch({ type: 'setQuantum', quantum })} />
            </div>
            <Readout label="利用率" tone={v.okU ? 'green' : 'coral'} testId="o03-util">
              {pct(v.u, 1)}
            </Readout>
            <Readout label="最长等待" tone={v.okGap ? 'green' : 'coral'} testId="o03-gap">
              {v.gap} ms
            </Readout>
            <Note>顺便算（不计分）：5 个进程都一直要算，一片 50 ms，用完一片要等另外 4 个，4 × 50 = 200 ms。2026 年作业 4 第 3 题问过。</Note>
          </>
        ) : null}
      </div>
    </OsStrip>
  );
}
