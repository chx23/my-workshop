import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button, Segmented } from '../../../platform/ui/kit.tsx';
import { canStep, replay } from '../engine/interleave.ts';
import { focusRound } from '../levels/common.ts';
import { BUFFER, cfgKey, O06_ROUNDS, producerHeld, SEM_FIELDS, SEM_MAX, SYS0, verdictOf, WHO, type O06Action, type O06State } from '../levels/O06.runtime.ts';
import { CodeTrack, Trail } from './CodeTrack.tsx';
import { Note, OsDock, Readout, RoundPicker } from './OsKit.tsx';

const COLORS = ['var(--cyan)', 'var(--green)'];

export function O06Panel({ state, dispatch, autoPlaying, grade }: LevelViewProps<O06State, O06Action>) {
  const failed = grade && !grade.passed ? focusRound(grade.focus) : null;
  const fin = replay(SYS0, state.schedule).final;
  const checked = state.checked === cfgKey(state.cfg);
  const v = checked ? verdictOf(state.cfg) : null;
  const roundState = (i: number) => (failed === i ? 'fail' : (i === 0 ? producerHeld(state.schedule) : v?.ok) ? 'done' : 'todo');
  return (
    <OsDock title="生产者与消费者" testId="os-panel" actions={<span className="faint">P 减一，减不动就等；V 加一，叫醒等的人</span>}>
      <RoundPicker testId="o06-rounds" value={state.round} disabled={autoPlaying} onChange={(index) => dispatch({ type: 'selectRound', index })} rounds={O06_ROUNDS.map((r, i) => ({ label: r.label, state: roundState(i) }))} />
      {state.round === 0 ? (
        <>
          <p className="os-q">缓冲区 {BUFFER} 格，要做 4 项。点击进程或将它拖到同色缓冲槽，每次执行一条指令。让生产者在<strong>放满的缓冲区</strong>前被 P(empty) 挡住。</p>
          <div className="os-row os-row--top">
            <CodeTrack sys={SYS0} state={fin} proc={0} testId="o06-code-p" />
            <CodeTrack sys={SYS0} state={fin} proc={1} testId="o06-code-c" />
            <div className="os-dock__body" style={{ flex: 1, minWidth: 200 }}>
              <div className="os-row">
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
              </div>
              <Trail schedule={state.schedule} names={['产', '消']} colors={COLORS} />
              <div className="os-row">
                <Readout label="缓冲区" tone="gold" testId="o06-count">
                  {fin.vars.count}/{BUFFER}
                </Readout>
                {SEM_FIELDS.map((f) => (
                  <Readout key={f} label={f} tone={fin.vars[f] <= 0 ? 'coral' : 'dim'}>
                    {fin.vars[f]}
                  </Readout>
                ))}
              </div>
            </div>
          </div>
        </>
      ) : (
        <>
          <p className="os-q">点亮灯柱设置初值，点击底座归零。再选生产者两次 P 的顺序。引擎会穷举生产者、消费者所有可能的交错。</p>
          <div className="os-row">
            {SEM_FIELDS.map((f) => (
              <label key={f} className="os-row" style={{ gap: 6 }}>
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
          </div>
          {v ? (
            <Note tone={v.ok ? 'green' : 'coral'} testId="o06-verdict">
              {v.reason}
              {v.ok ? '' : '。舞台正在重演这条路径的终点。'}
            </Note>
          ) : (
            <Note>改好之后点“检查所有交错”。</Note>
          )}
        </>
      )}
    </OsDock>
  );
}
