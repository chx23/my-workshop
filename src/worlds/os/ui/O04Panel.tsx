import { useEffect, useState } from 'react';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { stageBridge } from '../../../platform/three/stageBridge.ts';
import { Button, Slider } from '../../../platform/ui/kit.tsx';
import { POLICY_NAMES } from '../engine/scheduler.ts';
import { focusRound, num } from '../levels/common.ts';
import { loadOf, O04_ROUNDS, prediction, queueAt, RACE_KINDS, raceOf, RUSH_LOAD, winners, WORKLOADS, type O04Action, type O04State } from '../levels/O04.runtime.ts';
import { RACE_S } from '../scenes/clock/clockMath.ts';
import { ChoiceCards, Note, OsStrip, PROC_CSS, Readout, RoundPicker } from './OsKit.tsx';

export function O04Panel({ state, dispatch, autoPlaying, grade }: LevelViewProps<O04State, O04Action>) {
  const failed = grade && !grade.passed ? focusRound(grade.focus) : null;
  const w = loadOf(state);
  const raced = state.raced[state.round];
  // the result waits until the shafts on the stage have stopped
  const [told, setTold] = useState(state.raceTick);
  useEffect(() => {
    const id = window.setTimeout(() => setTold(state.raceTick), stageBridge.motionReduced() ? 0 : RACE_S * 1000);
    return () => window.clearTimeout(id);
  }, [state.raceTick]);
  const race = raced && told === state.raceTick ? raceOf(w) : null;
  const best = race ? winners(w) : [];
  const policy = state.inspect?.policy ?? state.picks[state.round] ?? 'sjf';
  const time = state.inspect?.time ?? 0;
  const queue = race && queueAt(race[policy], time);
  return (
    <OsStrip label="调度算法赛跑：精确控制" testId="os-panel">
      <div className="os-row">
        <RoundPicker testId="o04-rounds" value={state.round} disabled={autoPlaying} onChange={(index) => dispatch({ type: 'selectRound', index })} rounds={O04_ROUNDS.map((r, i) => ({ label: r.label, state: failed === i ? 'fail' : state.raced[i] ? 'done' : 'todo' }))} />
        <span className="os-row" data-testid="o04-jobs">
          {w.procs.map((p, i) => (
            <span key={p.id} className="os-field">
              <span>
                <span className="os-swatch" style={{ background: PROC_CSS[i] }} />
                <span className="mono">{p.id}</span> {p.bursts[0]} 格{p.arrival ? `，${p.arrival} 时到` : ''}{race ? `，等 ${RACE_KINDS.map((k) => race[k].procs[i].waiting).join('/')}` : ''}
              </span>
            </span>
          ))}
        </span>
        <span className="os-spacer" />
        {race ? (
          RACE_KINDS.map((k) => (
            <Readout key={k} label={POLICY_NAMES[k]} tone={best.includes(k) ? 'gold' : 'dim'} testId={`o04-avg-${k}`}>
              {num(race[k].avgWaiting)}
            </Readout>
          ))
        ) : (
          <Note>{raced ? '正在跑……' : '等待 = 完成时刻 − 到达时刻 − 需要的时间'}</Note>
        )}
      </div>
      <div className="os-row">
        {state.round < 2 ? (
          <>
            <p className="os-q">谁的平均等待最短？</p>
            <ChoiceCards testId="o04-pick" value={state.picks[state.round]} disabled={autoPlaying} onChange={(kind) => dispatch({ type: 'pick', policy: kind })} options={RACE_KINDS.map((k) => ({ value: k, label: POLICY_NAMES[k] }))} />
          </>
        ) : state.rush ? (
          <p className="os-q" data-testid="o04-rush-note">
            P1 变成 {RUSH_LOAD.procs[0].bursts[0]} 格，还排第一。{race ? `平均等待：${(['fcfs', 'sjf'] as const).map((k) => `${POLICY_NAMES[k]}从 ${num(raceOf(WORKLOADS[2])[k].avgWaiting)} 变成 ${num(race[k].avgWaiting)}`).join('，')}` : '后面三个要等多久？'}
          </p>
        ) : (
          <>
            <p className="os-q">短作业优先，不抢占。平均等几格？</p>
            <input className="os-input os-input--num" inputMode="decimal" aria-label="平均等待" placeholder="几格" value={state.answer} disabled={autoPlaying} data-testid="o04-answer" onChange={(e) => dispatch({ type: 'setAnswer', text: e.target.value })} />
          </>
        )}
        <Button size="sm" disabled={autoPlaying || prediction(state, state.round) === null} data-testid="o04-race" onClick={() => dispatch({ type: 'race' })}>
          {raced ? '再跑一次' : '开跑'}
        </Button>
        {state.round === 2 && raced ? (
          <Button size="sm" variant="quiet" disabled={autoPlaying} data-testid="o04-rush" onClick={() => dispatch({ type: 'rush', on: !state.rush })}>
            {state.rush ? `P1 换回 ${WORKLOADS[2].procs[0].bursts[0]} 格` : `P1 换成 ${RUSH_LOAD.procs[0].bursts[0]} 格`}
          </Button>
        ) : null}
        {race && queue ? (
          <>
            <span className="os-spacer" />
            <select aria-label="检查调度策略" className="os-select" value={policy} disabled={autoPlaying} onChange={(e) => dispatch({ type: 'inspect', policy: e.target.value as typeof policy, time })}>
              {RACE_KINDS.map((k) => (
                <option key={k} value={k}>
                  {POLICY_NAMES[k]}
                </option>
              ))}
            </select>
            <div style={{ width: 210 }}>
              <Slider label="时刻" min={0} max={race[policy].makespan} value={time} disabled={autoPlaying} testId="o04-time" onChange={(t) => dispatch({ type: 'inspect', policy, time: t })} />
            </div>
            <span data-testid="o04-queue">
              CPU {queue.active ?? '空闲'}，等待 {queue.waiting.join(' → ') || '无'}
            </span>
          </>
        ) : null}
      </div>
    </OsStrip>
  );
}
