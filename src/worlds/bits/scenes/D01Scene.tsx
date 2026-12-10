import { useMemo } from 'react';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { COLORS, DieFloor, InstancedCells, Label, PulseRing, lerpColor, type CellSpec } from '../../../platform/three/primitives.tsx';
import { prefersReducedMotion } from '../../../platform/three/quality.ts';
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
  return <InstancedCells cells={cells} size={CUBE * 0.84} emissive={0.55} />;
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
        reducedMotion={prefersReducedMotion()}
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
