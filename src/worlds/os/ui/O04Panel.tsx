import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button, Slider } from '../../../platform/ui/kit.tsx';
import { POLICY_NAMES } from '../engine/scheduler.ts';
import { focusRound, num } from '../levels/common.ts';
import { O04_ROUNDS, prediction, queueAt, RACE_KINDS, raceOf, winners, WORKLOADS, type O04Action, type O04State } from '../levels/O04.runtime.ts';
import { ChoiceCards, Note, OsDock, PROC_CSS, Readout, RoundPicker } from './OsKit.tsx';

export function O04Panel({ state, dispatch, autoPlaying, grade }: LevelViewProps<O04State, O04Action>) {
  const failed = grade && !grade.passed ? focusRound(grade.focus) : null;
  const w = WORKLOADS[state.round];
  const raced = state.raced[state.round];
  const race = raced ? raceOf(w) : null;
  const best = raced ? winners(w) : [];
  const policy = state.inspect?.policy ?? state.picks[state.round] ?? 'sjf';
  const time = state.inspect?.time ?? 0;
  const queue = race && queueAt(race[policy], time);
  return (
    <OsDock title="调度算法赛跑" testId="os-panel" actions={<span className="faint">{raced ? '拖动赛道，检查 CPU 与就绪队列' : state.round < 2 ? '点击赛道预测，再开跑' : '填入平均等待时间，再开跑'}</span>}>
      <RoundPicker testId="o04-rounds" value={state.round} disabled={autoPlaying} onChange={(index) => dispatch({ type: 'selectRound', index })} rounds={O04_ROUNDS.map((r, i) => ({ label: r.label, state: failed === i ? 'fail' : state.raced[i] ? 'done' : 'todo' }))} />
      <div className="os-row os-row--top">
        <table className="os-table" data-testid="o04-jobs">
          <thead>
            <tr>
              <th>进程</th>
              <th>到达</th>
              <th>需要</th>
              {race ? <th>等待（先来/轮转/短作业）</th> : null}
            </tr>
          </thead>
          <tbody>
            {w.procs.map((p, i) => (
              <tr key={p.id}>
                <td>
                  <span className="os-swatch" style={{ background: PROC_CSS[i] }} />
                  <span className="mono">{p.id}</span>
                </td>
                <td className="mono">{p.arrival}</td>
                <td className="mono">{p.bursts[0]}</td>
                {race ? <td className="mono">{RACE_KINDS.map((k) => race[k].procs[i].waiting).join(' / ')}</td> : null}
              </tr>
            ))}
          </tbody>
        </table>
        <div className="os-dock__body" style={{ flex: 1, minWidth: 260 }}>
          {state.round < 2 ? (
            <>
              <p className="os-q">哪种调度让平均等待时间最短？（轮转的时间片 q = {w.quantum}）</p>
              <ChoiceCards testId="o04-pick" value={state.picks[state.round]} disabled={autoPlaying} onChange={(policy) => dispatch({ type: 'pick', policy })} options={RACE_KINDS.map((k) => ({ value: k, label: POLICY_NAMES[k] }))} />
            </>
          ) : (
            <>
              <p className="os-q">按短作业优先（不抢占）调度，平均等待时间是多少？</p>
              <input className="os-input" inputMode="decimal" aria-label="平均等待" placeholder="平均等待" value={state.answer} disabled={autoPlaying} data-testid="o04-answer" onChange={(e) => dispatch({ type: 'setAnswer', text: e.target.value })} />
            </>
          )}
          {race && queue && <div className="os-row">
            <select aria-label="检查调度策略" className="os-select" value={policy} disabled={autoPlaying}
              onChange={e => dispatch({type:'inspect', policy:e.target.value as typeof policy, time})}>
              {RACE_KINDS.map(k => <option key={k} value={k}>{POLICY_NAMES[k]}</option>)}
            </select>
            <Slider label="时刻" min={0} max={race[policy].makespan} value={time} disabled={autoPlaying}
              testId="o04-time" onChange={time => dispatch({type:'inspect', policy, time})} />
            <span data-testid="o04-queue">CPU {queue.active ?? '空闲'}，等待 {queue.waiting.join(' → ') || '无'}</span>
          </div>}
          <div className="os-row">
            <Button size="sm" disabled={autoPlaying || prediction(state, state.round) === null} data-testid="o04-race" onClick={() => dispatch({ type: 'race' })}>
              {raced ? '再跑一次' : '开跑'}
            </Button>
            {race ? (
              RACE_KINDS.map((k) => (
                <Readout key={k} label={POLICY_NAMES[k]} tone={best.includes(k) ? 'gold' : 'dim'} testId={`o04-avg-${k}`}>
                  {num(race[k].avgWaiting)}
                </Readout>
              ))
            ) : (
              <Note>等待时间 = 完成时刻 − 到达时刻 − 需要的时间。</Note>
            )}
          </div>
        </div>
      </div>
    </OsDock>
  );
}
