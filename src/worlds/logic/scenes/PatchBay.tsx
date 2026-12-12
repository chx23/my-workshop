import { useMemo, useState } from 'react';
import { COLORS, GlowLine, InstancedCells, Label, type V3 } from '../../../platform/three/primitives.tsx';
import { usePatchCable } from '../../../platform/three/useBenchDrag.ts';
import { createId } from '../engine/id.ts';
import type { Circuit, Signal } from '../engine/contracts.ts';
import type { CircuitAction } from '../levels/circuitRuntime.ts';
import { nodeTitle } from '../ui/GateNode.tsx';
import type { Placed } from './ChipScene.tsx';

type Terminal = { node: string; handle: string; name: string; point: V3; bits: number; occupied: boolean };
interface PatchProps {
  placed: readonly Placed[];
  circuit: Circuit;
  scale: number;
  ports: Readonly<Record<string, Signal>> | null;
  dispatch: (action: CircuitAction) => void;
}

function terminals(parts: readonly Placed[], circuit: Circuit, outputs: boolean): Terminal[] {
  const used = new Set(circuit.wires.map((w) => w.target + ':' + w.targetHandle));
  return parts.flatMap((p) =>
    (outputs ? p.ports.outputs : p.ports.inputs).map((port) => {
      const point = (outputs ? p.outAt : p.inAt)[port.id];
      return {
        node: p.node.id,
        handle: port.id,
        name: nodeTitle(p.node) + ' · ' + port.label,
        point: [point[0], 0.105, point[2]] as V3,
        bits: port.bits,
        occupied: !outputs && used.has(p.node.id + ':' + port.id),
      };
    })
  );
}

/** The four carry lamps are the reference column addition. Only the supplied circuit drives the traces. */
function CarryStrip({ ports, dispatch }: Pick<PatchProps, 'ports' | 'dispatch'>) {
  const [a, b, cin] = ['A', 'B', 'Cin'].map((id) => ports?.[id + ':out']);
  if (typeof a !== 'number' || typeof b !== 'number' || typeof cin !== 'number') return null;
  let carry = cin;
  const carries = Array.from({ length: 4 }, (_, bit) => {
    carry = (((a >> bit) & 1) + ((b >> bit) & 1) + carry) >> 1;
    return carry;
  });
  return (
    <group position={[-3.25, 0.14, 0]}>
      <Label position={[0, 0.32, -2.9]} size="sm" tone="dim">
        竖式进位参考
      </Label>
      {carries.map((v, i) => (
        <group key={i} position={[0, 0, (i - 1.5) * 1.2]}>
          <mesh>
            <cylinderGeometry args={[0.16, 0.18, 0.16, 16]} />
            <meshStandardMaterial color={v ? COLORS.gold : COLORS.ink3} emissive={COLORS.gold} emissiveIntensity={v ? 1.6 : 0} />
          </mesh>
          <Label position={[0, 0.44, 0]} tone={v ? 'gold' : 'dim'} size="sm">
            C{i + 1} {v}
          </Label>
        </group>
      ))}
      <Label position={[0, 0.26, 3]} size="sm" tone="cyan" onClick={() => dispatch({ type: 'setInputs', inputs: { A: 15, B: 1, Cin: 0 } })}>
        试 15 + 1
      </Label>
    </group>
  );
}

export function PatchBay({ placed, circuit, scale, ports, dispatch }: PatchProps) {
  const outputs = useMemo(() => terminals(placed, circuit, true), [placed, circuit]);
  const inputs = useMemo(() => terminals(placed, circuit, false), [placed, circuit]);
  const { plug, wire } = usePatchCable<Terminal>(true, scale);
  const [hover, setHover] = useState<Terminal | null>(null);
  const from = wire && outputs.find((o) => o.point === wire.source);
  const target = wire?.target;
  const problem = target?.occupied ? '已占用' : target && target.bits !== from?.bits ? '位宽不匹配' : null;
  const label = target ?? (hover && (outputs.includes(hover) || inputs.includes(hover)) ? hover : null);
  const terminals3d = [...outputs, ...inputs];
  const cells = terminals3d.map((p, i) => ({
    position: p.point,
    scale: [1, 0.68, 1] as V3,
    color:
      p === target
        ? problem
          ? COLORS.coral
          : COLORS.green
        : p === hover
          ? COLORS.ink
          : i < outputs.length
            ? COLORS.gold
            : p.occupied
              ? COLORS.ink3
              : COLORS.cyan,
  }));
  return (
    <>
      <InstancedCells cells={cells} size={0.175} emissive={0.8} />
      {terminals3d.map((port, i) => (
        <mesh
          key={(i < outputs.length ? 'out:' : 'in:') + port.node + ':' + port.handle}
          position={port.point}
          onPointerOver={(e) => {
            e.stopPropagation();
            setHover(port);
          }}
          onPointerOut={() => setHover(null)}
          onPointerDown={
            i < outputs.length
              ? (e) =>
                  plug(e, port.point, inputs, 0.49, (to) =>
                    dispatch({
                      type: 'connect',
                      id: createId('wire'),
                      source: port.node,
                      sourceHandle: port.handle,
                      target: to.node,
                      targetHandle: to.handle,
                    })
                  )
              : undefined
          }
        >
          <boxGeometry args={[0.26, 0.21, 0.34]} />
          <meshBasicMaterial visible={false} />
        </mesh>
      ))}
      {wire && (
        <GlowLine
          color={problem ? COLORS.coral : target ? COLORS.green : COLORS.gold}
          width={3}
          points={[wire.source, [wire.source[0], 0.76, wire.source[2]], [wire.tip[0], 0.76, wire.tip[2]], wire.tip]}
        />
      )}
      {label && (
        <Label position={[label.point[0], 1.5, label.point[2]]} tone={problem ? 'coral' : 'gold'} size="sm">
          {label.name} · {label.bits} 位 {problem ?? (target ? '松开接线' : '')}
        </Label>
      )}
      {circuit.levelId === 'L04' && <CarryStrip ports={ports} dispatch={dispatch} />}
    </>
  );
}
