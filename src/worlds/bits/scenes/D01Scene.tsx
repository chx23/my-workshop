import { useMemo, useRef } from 'react';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { COLORS, DieFloor, InstancedCells, Label, PulseRing, lerpColor, type CellSpec } from '../../../platform/three/primitives.tsx';
import { motionReduced } from './stageKit.tsx';
import { useFrame } from '@react-three/fiber';
import type * as THREE from 'three';
import { D01_BITS, D01_TARGETS, patternValue, type D01Action, type D01State } from '../levels/D01.runtime.ts';
import { SwitchBank } from './SwitchBank.tsx';

const SPACING = 1.25;
const CUBE = 0.19;
const BLOCK_Z = -1.55;

/** Behind every switch, a block of 2^bit little cubes: the weight you add by switching it on. */
function WeightBlocks({ pattern }: { pattern: number }) {
  const cells = useMemo<CellSpec[]>(() => {
    const out: CellSpec[] = [];
    const x0 = -((D01_BITS - 1) * SPACING) / 2;
    for (let pos = 0; pos < D01_BITS; pos += 1) {
      const bit = D01_BITS - 1 - pos;
      const on = ((pattern >> bit) & 1) === 1;
      const weight = 2 ** bit;
      const color = on ? lerpColor(COLORS.gold, '#fff3c4', 0.15) : lerpColor(COLORS.bit0, COLORS.ink3, 0.25);
      for (let k = 0; k < weight; k += 1) {
        const layer = Math.floor(k / 16);
        const ix = k % 4;
        const iz = Math.floor((k % 16) / 4);
        out.push({
          position: [x0 + pos * SPACING + (ix - 1.5) * CUBE, 0.05 + CUBE / 2 + layer * CUBE, BLOCK_Z + (iz - 1.5) * CUBE],
          color,
        });
      }
    }
    return out;
  }, [pattern]);
  return (
    <>
      <InstancedCells cells={cells} size={CUBE * 0.84} emissive={0.55} />
      {Array.from({ length: D01_BITS }, (_, bit) => (
        <Contact key={bit} x={((D01_BITS - 1) / 2 - bit) * SPACING} on={Boolean(pattern & (1 << bit))} />
      ))}
    </>
  );
}

/** A contact lights from its toggle up to the matching weight. No independent idle clock. */
function Contact({ x, on }: { x: number; on: boolean }) {
  const trace = useRef<THREE.Mesh>(null);
  const fill = useRef(on ? 1 : 0);
  useFrame((_, dt) => {
    if (!trace.current) return;
    fill.current = motionReduced() ? Number(on) : Math.min(1, Math.max(0, fill.current + (on ? 1 : -1) * dt * 5));
    trace.current.scale.z = Math.max(0.001, fill.current);
    trace.current.position.z = -0.6 * fill.current;
  });
  return (
    <group position={[x, 0, 0]}>
      <mesh position={[0, 0.024, BLOCK_Z]} receiveShadow>
        <boxGeometry args={[0.96, 0.048, 0.96]} />
        <meshStandardMaterial color={COLORS.ink3} metalness={0.76} roughness={0.3} />
      </mesh>
      <mesh position={[0, 0.035, -0.6]}>
        <boxGeometry args={[0.115, 0.035, 1.2]} />
        <meshStandardMaterial color={COLORS.gold} metalness={0.88} roughness={0.33} />
      </mesh>
      <mesh ref={trace} position={[0, 0.06, 0]}>
        <boxGeometry args={[0.065, 0.018, 1.2]} />
        <meshBasicMaterial color={COLORS.gold} toneMapped={false} />
      </mesh>
    </group>
  );
}

export function D01Scene({ state, dispatch, autoPlaying }: LevelViewProps<D01State, D01Action>) {
  const value = patternValue(state.pattern);
  const target = D01_TARGETS[state.target];
  const parts: number[] = [];
  for (let bit = D01_BITS - 1; bit >= 0; bit -= 1) if ((state.pattern >> bit) & 1) parts.push(2 ** bit);
  const hit = value === target;
  return (
    <group>
      <DieFloor size={34} color={COLORS.world.bits} />
      <WeightBlocks pattern={state.pattern} />
      <SwitchBank
        pattern={state.pattern}
        bits={D01_BITS}
        spacing={SPACING}
        position={[0, 0, 0.6]}
        pulseBit={state.lastFlip}
        reducedMotion={motionReduced()}
        onToggle={autoPlaying ? undefined : (bit) => dispatch({ type: 'toggle', bit })}
      />
      <Label position={[0, 2.75, BLOCK_Z]} tone={hit ? 'green' : 'gold'} size="lg">
        {parts.length > 0 ? `${parts.join(' + ')} = ${value}` : '全部关着 = 0'}
      </Label>
      <Label position={[0, 3.45, BLOCK_Z]} tone="dim" size="md">
        目标 {target}
      </Label>
      {hit ? <PulseRing position={[0, 0.04, 0]} color={COLORS.green} radius={4.6} trigger={state.tick} /> : null}
    </group>
  );
}
