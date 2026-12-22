import { useState } from 'react';
import { Button } from '../../../platform/ui/kit.tsx';
import { createId } from '../engine/id.ts';
import { getPorts } from '../engine/ports.ts';
import type { CircuitAction, CircuitState } from '../levels/circuitRuntime.ts';
import { fullLibrary } from '../levels/circuitRuntime.ts';
import { nodeTitle } from './GateNode.tsx';

/** Wiring without a pointer: name both ends, press the button. */
export function KeyboardPatch({ state, dispatch, disabled }: { state: CircuitState; dispatch: (action: CircuitAction) => void; disabled: boolean }) {
  const [src, setSrc] = useState('');
  const [dest, setDest] = useState('');
  const library = fullLibrary(state);
  const rows = state.circuit.nodes.map((node, index) => ({ node, index, ports: getPorts(node, library) }));
  const options = (side: 'inputs' | 'outputs') =>
    rows.flatMap(({ node, index, ports }) =>
      ports[side].map((p) => (
        <option key={node.id + ':' + p.id} value={node.id + ':' + p.id}>
          {index + 1} 号 {nodeTitle(node)} 的 {p.label} 脚{p.bits > 1 ? `，${p.bits} 位` : ''}
        </option>
      ))
    );
  const nodeAndPort = (key: string) => [key.slice(0, key.lastIndexOf(':')), key.slice(key.lastIndexOf(':') + 1)];
  const [source, sourceHandle] = nodeAndPort(src);
  const [target, targetHandle] = nodeAndPort(dest);
  const old = state.circuit.wires.find((w) => w.target === target && w.targetHandle === targetHandle);
  const ready =
    rows.some((r) => r.node.id === source && r.ports.outputs.some((p) => p.id === sourceHandle)) &&
    rows.some((r) => r.node.id === target && r.ports.inputs.some((p) => p.id === targetHandle));
  return (
    <div className="lg-patch">
      <select aria-label="输出焊盘" disabled={disabled} value={src} onChange={(e) => setSrc(e.target.value)}>
        <option value="">金色输出</option>
        {options('outputs')}
      </select>
      <select aria-label="输入焊盘" disabled={disabled} value={dest} onChange={(e) => setDest(e.target.value)}>
        <option value="">青色输入</option>
        {options('inputs')}
      </select>
      {old ? (
        <Button size="sm" disabled={disabled} onClick={() => dispatch({ type: 'remove', nodeIds: [], wireIds: [old.id] })}>
          拔线
        </Button>
      ) : (
        <Button
          size="sm"
          disabled={disabled || !ready}
          onClick={() => dispatch({ type: 'connect', id: createId('wire'), source, sourceHandle, target, targetHandle })}
        >
          接线
        </Button>
      )}
      {state.levelId === 'L04' && (
        <Button size="sm" disabled={disabled} variant="quiet" onClick={() => dispatch({ type: 'setInputs', inputs: { A: 15, B: 1, Cin: 0 } })}>
          试 15 + 1
        </Button>
      )}
    </div>
  );
}
