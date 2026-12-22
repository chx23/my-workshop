import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button, Segmented, Slider } from '../../../platform/ui/kit.tsx';
import { POLICY_NAMES } from '../engine/scheduler.ts';
import { num, pct } from '../levels/common.ts';
import { FIELD_NAMES, FIELD_RANGE, MAX_PROCS, POLICIES, PROC_FIELDS, simOf, type SOSAction, type SOSState } from '../levels/SOS.runtime.ts';
import { OsDock, PROC_CSS, Readout } from './OsKit.tsx';

export function SOSPanel({ state, dispatch }: LevelViewProps<SOSState, SOSAction>) {
  const sim = simOf(state);
  return (
    <OsDock title="调度沙盒" testId="os-panel" actions={<span className="faint">读盘填 0 就是不读；读完盘还要再运行几格</span>}>
      <div className="os-row os-row--top">
        <table className="os-table" data-testid="sos-procs">
          <thead>
            <tr>
              <th>进程</th>
              {PROC_FIELDS.map((f) => (
                <th key={f}>{FIELD_NAMES[f]}</th>
              ))}
              <th>等待</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {state.procs.map((p, i) => (
              <tr key={i}>
                <td>
                  <span className="os-swatch" style={{ background: PROC_CSS[i] }} />
                  <span className="mono">P{i + 1}</span>
                </td>
                {PROC_FIELDS.map((f) => (
                  <td key={f}>
                    <input
                      className="os-input os-input--num"
                      type="number"
                      min={FIELD_RANGE[f][0]}
                      max={FIELD_RANGE[f][1]}
                      value={p[f]}
                      disabled={f === 'cpu2' && p.io === 0}
                      aria-label={`P${i + 1} ${FIELD_NAMES[f]}`}
                      data-testid={`sos-${i}-${f}`}
                      onChange={(e) => dispatch({ type: 'setField', index: i, field: f, value: Number(e.target.value) })}
                    />
                  </td>
                ))}
                <td className="mono">{sim.procs[i]?.waiting ?? ''}</td>
                <td>
                  <Button size="sm" variant="quiet" disabled={state.procs.length <= 1} aria-label={`删除 P${i + 1}`} onClick={() => dispatch({ type: 'removeProc', index: i })}>
                    ×
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="os-dock__body" style={{ flex: 1, minWidth: 240 }}>
          <Segmented aria-label="调度策略" value={state.policy} onChange={(policy) => dispatch({ type: 'setPolicy', policy })} options={POLICIES.map((k) => ({ value: k, label: POLICY_NAMES[k], testId: `sos-policy-${k}` }))} />
          <div className="os-row">
            <Slider label="时间片" value={state.quantum} min={1} max={10} disabled={state.policy !== 'rr'} onChange={(value) => dispatch({ type: 'setQuantum', value })} testId="sos-quantum" />
            <Slider label="切换开销" value={state.switchCost} min={0} max={3} onChange={(value) => dispatch({ type: 'setSwitch', value })} testId="sos-switch" />
          </div>
          <div className="os-row">
            <Button size="sm" disabled={state.procs.length >= MAX_PROCS} data-testid="sos-add" onClick={() => dispatch({ type: 'addProc' })}>
              加一个进程
            </Button>
            <Button size="sm" variant="quiet" data-testid="sos-replay" onClick={() => dispatch({ type: 'replay' })}>
              重放
            </Button>
            <Readout label="平均等待" tone="gold" testId="sos-wait">
              {num(sim.avgWaiting)}
            </Readout>
            <Readout label="平均周转" tone="dim">
              {num(sim.avgTurnaround)}
            </Readout>
            <Readout label="利用率" tone="cyan" testId="sos-util">
              {pct(sim.utilisation)}
            </Readout>
          </div>
        </div>
      </div>
    </OsDock>
  );
}
