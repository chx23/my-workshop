import { useMemo } from 'react';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { COLORS, DieFloor, InstancedCells, Label, lerpColor, type CellSpec } from '../../../platform/three/primitives.tsx';
import { compactCount, GROWTH, steps } from '../engine/growth.ts';
import { N_MAX, type GrowthAction, type GrowthState } from '../levels/growthRuntime.ts';

/*
 * The complexity terrain: n runs left to right, one ridge per growth class runs front to
 * back, and the height of every column is the number of steps (linear, so the cliffs are
 * honest). log n and n are flat plains, n log n a gentle hill, n² a slope, 2ⁿ a wall that
 * punches through the ceiling within a dozen steps. The slider's n lights a column across.
 */

const DX = 0.27;
const DZ = 1.1;
const CEIL = 5.2;
/** Steps that map to the ceiling height. */
const SCALE = 1600;
const x0 = -((N_MAX - 1) * DX) / 2;
const zOf = (k: number) => ((GROWTH.length - 1) / 2 - k) * DZ;
const hOf = (v: number) => Math.max(0.03, Math.min(CEIL, (v / SCALE) * CEIL));

export function TerrainScene({ state, quality }: LevelViewProps<GrowthState, GrowthAction>) {
  const cells = useMemo(() => {
    const out: CellSpec[] = [];
    GROWTH.forEach((g, k) => {
      for (let n = 1; n <= N_MAX; n += 1) {
        const v = steps(g.id, n);
        const h = hOf(v);
        const over = (v / SCALE) * CEIL > CEIL;
        const lit = n === state.n;
        const base = lerpColor(COLORS.world.algo, COLORS.cyan, k / (GROWTH.length - 1));
        const color = over ? lerpColor(base, COLORS.coral, 0.55) : lit ? COLORS.gold : lerpColor(lerpColor(COLORS.bit0, base, 0.35 + 0.65 * (h / CEIL)), base, n <= state.n ? 0.25 : 0);
        out.push({ position: [x0 + (n - 1) * DX, h / 2, zOf(k)], scale: [DX * 0.86, h, DZ * 0.7], color });
      }
    });
    return out;
  }, [state.n]);
  const sx = x0 + (state.n - 1) * DX;
  return (
    <group>
      <DieFloor size={30} color={COLORS.world.algo} />
      <InstancedCells cells={cells} size={1} emissive={quality === 'low' ? 0.4 : 0.55} />
      {/* the ceiling: anything taller does not fit */}
      <mesh position={[0, CEIL + 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[N_MAX * DX + 0.6, GROWTH.length * DZ + 0.4]} />
        <meshBasicMaterial color={COLORS.coral} transparent opacity={0.06} depthWrite={false} toneMapped={false} />
      </mesh>
      <Label position={[x0 + N_MAX * DX + 0.2, CEIL, zOf(GROWTH.length - 1) - 0.6]} size="sm" tone="coral">
        {SCALE} 步
      </Label>
      {GROWTH.map((g, k) => (
        <Label key={g.id} position={[x0 - 0.9, 0.3, zOf(k)]} size="sm" tone="default">
          <span className="mono">{g.label}</span>
        </Label>
      ))}
      {GROWTH.map((g, k) => {
        const v = steps(g.id, state.n);
        return (
          <Label key={`v-${g.id}`} position={[sx, hOf(v) + 0.32, zOf(k)]} size="sm" tone={v > SCALE ? 'coral' : 'gold'}>
            <span className="mono">{compactCount(v)}</span>
          </Label>
        );
      })}
      <Label position={[sx, -0.25, zOf(0) + 1.0]} size="md" tone="gold">
        n = {state.n}
      </Label>
      {[1, 10, 20, 30, 40].map((n) => (
        <Label key={n} position={[x0 + (n - 1) * DX, -0.2, zOf(0) + 0.5]} size="sm" tone="dim">
          {n}
        </Label>
      ))}
    </group>
  );
}
