import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button, Segmented } from '../../../platform/ui/kit.tsx';
import { canStep, replay } from '../engine/interleave.ts';
import { pcSystem } from '../engine/programs.ts';
import { focusRound } from '../levels/common.ts';
import { BUFFER, cfgKey, O06_ROUNDS, producerHeld, SEM_FIELDS, SEM_MAX, SYS0, verdictOf, WHO, type O06Action, type O06State } from '../levels/O06.runtime.ts';
import { CodeTrack } from './CodeTrack.tsx';
import { Note, OsStrip, Readout, RoundPicker } from './OsKit.tsx';

export function O06Panel({ state, dispatch, autoPlaying, grade }: LevelViewProps<O06State, O06Action>) {
  const failed = grade && !grade.passed ? focusRound(grade.focus) : null;
  const fin = replay(SYS0, state.schedule).final;
  const checked = state.checked === cfgKey(state.cfg);
  const v = checked ? verdictOf(state.cfg) : null;
  const roundState = (i: number) => (failed === i ? 'fail' : (i === 0 ? producerHeld(state.schedule) : v?.ok) ? 'done' : 'todo');
  const setting = state.round === 1;
  const live = setting && v ? replay(pcSystem(state.cfg), v.witness).final : setting ? replay(pcSystem(state.cfg), []).final : fin;
  return (
    <OsStrip label="生产者与消费者：精确控制" testId="os-panel">
      <div className="os-row">
        <RoundPicker testId="o06-rounds" value={state.round} disabled={autoPlaying} onChange={(index) => dispatch({ type: 'selectRound', index })} rounds={O06_ROUNDS.map((r, i) => ({ label: r.label, state: roundState(i) }))} />
        {setting ? (
          <>
            {SEM_FIELDS.map((f) => (
              <label key={f} className="os-field">
                <span className="mono">{f}</span>
                <select className="os-select" value={state.cfg[f]} disabled={autoPlaying} data-testid={`o06-${f}`} onChange={(e) => dispatch({ type: 'setSem', field: f, value: Number(e.target.value) })}>
                  {Array.from({ length: SEM_MAX + 1 }, (_, k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </select>
              </label>
            ))}
            <Segmented
              aria-label="生产者的 P 次序"
              value={state.cfg.producerOrder}
              onChange={(order) => !autoPlaying && dispatch({ type: 'setOrder', order })}
              options={[
                { value: 'emptyFirst', label: '先 P(empty) 再 P(mutex)', testId: 'o06-order-emptyFirst' },
                { value: 'mutexFirst', label: '先 P(mutex) 再 P(empty)', testId: 'o06-order-mutexFirst' },
              ]}
            />
            <Button size="sm" disabled={autoPlaying || checked} data-testid="o06-check" onClick={() => dispatch({ type: 'check' })}>
              检查所有交错
            </Button>
          </>
        ) : (
          <>
            {WHO.map((name, p) => (
              <Button key={name} size="sm" disabled={autoPlaying || !canStep(SYS0, fin, p)} data-testid={`o06-step-${p}`} onClick={() => dispatch({ type: 'step', proc: p })}>
                {name}走一步
              </Button>
            ))}
            <Button size="sm" variant="quiet" disabled={autoPlaying || state.schedule.length === 0} data-testid="o06-undo" onClick={() => dispatch({ type: 'undo' })}>
              撤销
            </Button>
            <Button size="sm" variant="quiet" disabled={autoPlaying || state.schedule.length === 0} data-testid="o06-clear" onClick={() => dispatch({ type: 'clear' })}>
              清空
            </Button>
          </>
        )}
        <span className="os-spacer" />
        <Readout label="缓冲区" tone="gold" testId="o06-count">
          {live.vars.count}/{BUFFER}
        </Readout>
        {SEM_FIELDS.map((f) => (
          <Readout key={f} label={f} tone={live.vars[f] <= 0 ? 'coral' : 'dim'}>
            {live.vars[f]}
          </Readout>
        ))}
      </div>
      {setting ? (
        <div className="os-row">
          {v ? (
            <Note tone={v.ok ? 'green' : 'coral'} testId="o06-verdict">
              {v.reason}。{v.ok ? '' : '上面的人正在把这条路走一遍。'}
            </Note>
          ) : (
            <Note>牌数和先后配好以后，引擎把所有交错都试一遍。P 减一，减不动就等；V 加一，叫醒等的人。</Note>
          )}
        </div>
      ) : (
        <div className="os-row os-codes">
          <CodeTrack sys={SYS0} state={fin} proc={0} testId="o06-code-p" />
          <CodeTrack sys={SYS0} state={fin} proc={1} testId="o06-code-c" />
        </div>
      )}
    </OsStrip>
  );
}
