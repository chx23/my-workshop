import { useMemo } from 'react';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { ChipBlock, COLORS, DieFloor, InstancedCells, Label, PulseRing, type CellSpec, type V3 } from '../../../platform/three/primitives.tsx';
import { hashEvents, hashOpen, KEYS, type BucketCount, type HashAction, type HashState } from '../levels/hashRuntime.ts';

/*
 * 40 (or 41) buckets in two rows on the die. Keys drop in one at a time and stack up in
 * their bucket; a key that lands on top of another flashes red. Under 40 buckets the
 * multiples of 5 only ever hit every fifth bucket, so the stacks line up in a comb.
 */

const DX = 0.5;
const ROW_Z: [number, number] = [-0.7, 1.1];
const H = 0.32;

export function bucketPos(b: number, n: BucketCount): V3 {
  const per = Math.ceil(n / 2);
  const row = b < per ? 0 : 1;
  const col = b - row * per;
  return [(col - (per - 1) / 2) * DX, 0, ROW_Z[row]];
}

export function BucketsScene({ state }: LevelViewProps<HashState, HashAction>) {
  const n = state.size;
  const open = hashOpen(state);
  const events = hashEvents(n);
  const cursor = open ? state.cursor : 0;
  const shown = events.slice(0, cursor).flatMap((e) => (e.kind === 'hash' ? [e] : []));
  const last = shown[shown.length - 1];
  const used = new Set(shown.map((e) => e.bucket));
  const bins = useMemo<CellSpec[]>(
    () =>
      Array.from({ length: n }, (_, b) => {
        const p = bucketPos(b, n);
        return { position: [p[0], 0.05, p[2]], scale: [0.42, 0.1, 0.42], color: COLORS.bit0 };
      }),
    [n]
  );
  return (
    <group>
      <DieFloor size={30} color={COLORS.world.algo} />
      <InstancedCells cells={bins} size={1} emissive={0.3} />
      {[0, Math.ceil(n / 2)].filter((b) => !used.has(b)).map((b) => (
        <Label key={`row${b}`} position={[bucketPos(b, n)[0] - 0.7, 0.1, bucketPos(b, n)[2]]} size="sm" tone="dim">
          {b}
        </Label>
      ))}
      {[...used].map((b) => (
        <Label key={`b${b}`} position={[bucketPos(b, n)[0], 0.05, bucketPos(b, n)[2] + 0.45]} size="sm" tone="dim">
          {b}
        </Label>
      ))}
      {shown.map((e, k) => {
        const p = bucketPos(e.bucket, n);
        const now = k === shown.length - 1;
        return (
          <group key={`${e.key}`}>
            <ChipBlock position={[p[0], 0.12 + (e.depth - 0.5) * H, p[2]]} size={[0.4, H * 0.9, 0.4]} color={e.collision ? COLORS.coral : now ? COLORS.gold : COLORS.world.algo} glow={now ? 1 : e.collision ? 0.7 : 0.35} />
            {now || e.collision ? (
              <Label position={[p[0], 0.25 + e.depth * H, p[2]]} size="sm" tone={e.collision ? 'coral' : 'gold'}>
                <span className="mono">{e.key}</span>
              </Label>
            ) : null}
          </group>
        );
      })}
      {last ? <PulseRing position={[bucketPos(last.bucket, n)[0], 0.05, bucketPos(last.bucket, n)[2]]} color={last.collision ? COLORS.coral : COLORS.gold} radius={0.45} trigger={cursor} /> : null}
      <Label position={[0, 2.0, -0.6]} size="lg">
        {open ? `${n} 个桶：已放 ${shown.length} / ${KEYS.length} 个，冲突 ${last?.collisions ?? 0} 次` : `先预测 ${n} 个桶时的冲突次数`}
      </Label>
    </group>
  );
}
