import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button } from '../../../platform/ui/kit.tsx';
import { describeEvent, PSTATE_NAMES, type PState } from '../engine/process.ts';
import { drillOf, O02_EVENTS, O02_PIDS, type O02Action, type O02State } from '../levels/O02.runtime.ts';
import { Note, OsStrip, PROC_CSS, Readout } from './OsKit.tsx';

const TARGETS: readonly PState[] = ['ready', 'running', 'waiting', 'terminated'];

export function O02Panel({ state, dispatch, autoPlaying }: LevelViewProps<O02State, O02Action>) {
  const drill = drillOf(state);
  const event = O02_EVENTS[drill.next];
  return (
    <OsStrip label="进程调度：精确控制" testId="os-panel">
      <div className="os-row">
        <Readout label="事件" tone="cyan" testId="o02-progress">
          {Math.min(drill.next + 1, O02_EVENTS.length)} / {O02_EVENTS.length}
        </Readout>
        <p className="os-q" data-testid="o02-event">
          {event ? describeEvent(drill, event) : '全部处理完了，可以提交判题。'}
        </p>
        <span className="os-spacer" />
        {state.lastError ? (
          <Note tone="coral" testId="o02-error">
            被拒绝：{state.lastError}
          </Note>
        ) : (
          <Note>已被拒绝 {state.rejects} 次</Note>
        )}
      </div>
      <div className="os-row" data-testid="o02-procs">
        {O02_PIDS.map((pid, i) => (
          <span key={pid} className="os-field">
            <span>
              <span className="os-swatch" style={{ background: PROC_CSS[i] }} />
              <span className="mono">{pid}</span> 在{PSTATE_NAMES[drill.states[pid]]}
            </span>
            <span className="os-keys">
              {TARGETS.map((to) => (
                <Button key={to} size="sm" variant="quiet" disabled={autoPlaying || drill.states[pid] === to || !event} data-testid={`o02-${pid}-${to}`} onClick={() => dispatch({ type: 'move', pid, to })}>
                  到{PSTATE_NAMES[to]}
                </Button>
              ))}
            </span>
          </span>
        ))}
      </div>
    </OsStrip>
  );
}
