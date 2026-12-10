import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button } from '../../../platform/ui/kit.tsx';
import { describeEvent, PSTATE_NAMES, type PState } from '../engine/process.ts';
import { drillOf, O02_EVENTS, O02_PIDS, type O02Action, type O02State } from '../levels/O02.runtime.ts';
import { Note, OsDock, PROC_CSS, Readout } from './OsKit.tsx';

const TARGETS: readonly PState[] = ['ready', 'running', 'waiting', 'terminated'];

export function O02Panel({ state, dispatch, autoPlaying }: LevelViewProps<O02State, O02Action>) {
  const drill = drillOf(state);
  const event = O02_EVENTS[drill.next];
  return (
    <OsDock title="你来当调度器" testId="os-panel" actions={<span className="faint">每件事，挑一个进程、点它的新状态</span>}>
      <div className="os-row">
        <Readout label="事件" tone="cyan" testId="o02-progress">
          {Math.min(drill.next + 1, O02_EVENTS.length)} / {O02_EVENTS.length}
        </Readout>
        <p className="os-q" data-testid="o02-event">
          {event ? describeEvent(drill, event) : '全部处理完了，可以提交判题。'}
        </p>
      </div>
      <table className="os-table" data-testid="o02-procs">
        <tbody>
          {O02_PIDS.map((pid, i) => (
            <tr key={pid}>
              <td>
                <span className="os-swatch" style={{ background: PROC_CSS[i] }} />
                <span className="mono">{pid}</span>
              </td>
              <td style={{ minWidth: 48 }}>{PSTATE_NAMES[drill.states[pid]]}</td>
              <td>
                <div className="os-row" style={{ gap: 4 }}>
                  {TARGETS.map((to) => (
                    <Button key={to} size="sm" variant="quiet" disabled={autoPlaying || drill.states[pid] === to || !event} data-testid={`o02-${pid}-${to}`} onClick={() => dispatch({ type: 'move', pid, to })}>
                      到{PSTATE_NAMES[to]}
                    </Button>
                  ))}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {state.lastError ? (
        <Note tone="coral" testId="o02-error">
          被拒绝：{state.lastError}
        </Note>
      ) : (
        <Note>已被拒绝 {state.rejects} 次。也可以在舞台上先点进程的小球，再点目标区域。</Note>
      )}
    </OsDock>
  );
}
