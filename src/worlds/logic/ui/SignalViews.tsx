import { useMemo } from 'react';
import type { Inputs, Port, Signal } from '../engine/contracts.ts';
import { testInputs, type LogicLevelSpec } from '../levels/catalog.ts';
import { fullLibrary, probeOf, type CircuitAction, type CircuitState, type LogicFocus, type WaveFrame } from '../levels/circuitRuntime.ts';
import { showValue, signalTone } from './GateNode.tsx';

const FULL_TABLE_BITS = 5;
const SAMPLE_ROWS = 10;

function rowsFor(spec: LogicLevelSpec): Inputs[] {
  const totalBits = spec.inputPorts.reduce((s, p) => s + p.bits, 0);
  const all = testInputs(spec.id);
  if (totalBits <= FULL_TABLE_BITS) return all;
  const step = Math.max(1, Math.floor(all.length / SAMPLE_ROWS));
  const picked: Inputs[] = [];
  for (let i = 0; i < all.length && picked.length < SAMPLE_ROWS; i += step) picked.push(all[i]);
  return picked;
}

const same = (a: Inputs, b: Inputs) => Object.keys(a).every((k) => (a[k] ?? 0) === (b[k] ?? 0));

/** Truth table: what each row should give (the spec) next to what the board gives now. */
export function TruthTable({ state, spec, focus, dispatch, disabled }: { state: CircuitState; spec: LogicLevelSpec; focus: LogicFocus | null; dispatch: (a: CircuitAction) => void; disabled: boolean }) {
  const lib = fullLibrary(state);
  const { probe } = probeOf(state.circuit, lib);
  const rows = useMemo(() => {
    const base = rowsFor(spec);
    const extra: Inputs[] = [];
    if (focus?.kind === 'row' && !base.some((r) => same(r, focus.inputs))) extra.push(focus.inputs);
    if (!base.some((r) => same(r, state.inputs)) && !extra.some((r) => same(r, state.inputs))) extra.push({ ...state.inputs });
    return [...extra, ...base];
  }, [spec, focus, state.inputs]);
  const actual = useMemo(() => rows.map((r) => (probe ? probe.evaluate(r, null).outputs : null)), [rows, probe]);
  const full = spec.inputPorts.reduce((s, p) => s + p.bits, 0) <= FULL_TABLE_BITS;

  return (
    <div className="lg-table-wrap" data-testid="logic-truth-table">
      <table className="lg-table mono">
        <thead>
          <tr>
            {spec.inputPorts.map((p) => (
              <th key={p.id} scope="col">
                {p.id}
              </th>
            ))}
            {spec.outputPorts.map((p) => (
              <th key={p.id} scope="col" className="lg-table__out">
                {p.id}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const exp = spec.expectedOutputs(r);
            const act = actual[i];
            const isNow = same(r, state.inputs);
            const isFocus = focus?.kind === 'row' && same(r, focus.inputs);
            return (
              <tr key={i} data-now={isNow || undefined} data-focus={isFocus || undefined} onClick={() => !disabled && dispatch({ type: 'setInputs', inputs: r })} title="点一下，把这一行的输入送进电路">
                {spec.inputPorts.map((p) => (
                  <td key={p.id}>{r[p.id] ?? 0}</td>
                ))}
                {spec.outputPorts.map((p) => {
                  const a = act?.[p.id];
                  const ok = a === exp[p.id];
                  return (
                    <td key={p.id} className="lg-table__out" data-ok={act ? ok : undefined}>
                      <span className="lg-table__exp">{exp[p.id]}</span>
                      {act && !ok ? <span className="lg-table__act">{showValue(a, p.bits)}</span> : null}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="lg-table__note faint">{full ? '完整真值表。' : `共 ${testInputs(spec.id).length} 组输入，这里抽了 ${rows.length} 组。`}每格大字是应有的值，红字是电路现在给出的值。点一行把它送进电路。</p>
    </div>
  );
}

function Lane({ port, frames, kind }: { port: Port; frames: readonly WaveFrame[]; kind: 'in' | 'out' }) {
  return (
    <div className="lg-wave__lane" data-kind={kind}>
      <span className="lg-wave__name mono">{port.id}</span>
      <div className="lg-wave__cells">
        {frames.map((f, i) => {
          const v: Signal | undefined = kind === 'in' ? f.inputs[port.id] : f.outputs[port.id];
          const prev: Signal | undefined = i > 0 ? (kind === 'in' ? frames[i - 1].inputs[port.id] : frames[i - 1].outputs[port.id]) : undefined;
          return port.bits === 1 ? (
            <span key={i} className="lg-wave__bit" data-tone={signalTone(v)} data-edge={prev !== undefined && prev !== v ? 'yes' : undefined} />
          ) : (
            <span key={i} className="lg-wave__bus mono" data-tone={signalTone(v)} data-change={prev !== v || undefined}>
              {prev !== v ? showValue(v, port.bits) : ''}
            </span>
          );
        })}
      </div>
    </div>
  );
}

/** Waveform of the clock edges applied so far (inputs at the edge, outputs right after). */
export function Waveform({ state, spec }: { state: CircuitState; spec: LogicLevelSpec }) {
  const frames = state.trace;
  if (frames.length === 0) {
    return (
      <p className="lg-empty faint" data-testid="logic-waveform">
        还没有时钟沿。拨好输入后点「打一拍」，这里会画出每一拍前后的信号。
      </p>
    );
  }
  const outs = spec.outputPorts.length > 6 ? spec.outputPorts.slice(0, 6) : spec.outputPorts;
  return (
    <div className="lg-wave" data-testid="logic-waveform">
      <div className="lg-wave__lane lg-wave__axis">
        <span className="lg-wave__name faint">拍</span>
        <div className="lg-wave__cells">
          {frames.map((f, i) => (
            <span key={i} className="lg-wave__tick mono">
              {f.cycle}
            </span>
          ))}
        </div>
      </div>
      {spec.inputPorts.map((p) => (
        <Lane key={`i-${p.id}`} port={p} frames={frames} kind="in" />
      ))}
      {outs.map((p) => (
        <Lane key={`o-${p.id}`} port={p} frames={frames} kind="out" />
      ))}
    </div>
  );
}
