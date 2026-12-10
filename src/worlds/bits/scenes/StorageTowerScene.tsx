import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import type * as THREE from 'three';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { ChipBlock, COLORS, DieFloor, InstancedCells, Label, Packet, PulseRing, lerpColor, type CellSpec, type V3 } from '../../../platform/three/primitives.tsx';
import { prefersReducedMotion } from '../../../platform/three/quality.ts';
import { STORAGE_BY_ID, STORAGE_LEVELS, checkTower, formatBytes, formatLatency, type StorageId } from '../engine/storage.ts';
import { D06_CACHE, avgAt, fmtNs, type D06Action, type D06State } from '../levels/D06.runtime.ts';

/*
 * Left: the tower. Each slab's width grows with log(capacity); a bar to its right grows with
 * log(latency). In order, the tower widens toward the bottom and the bars grow longer.
 * Right: 100 requests as a 10×10 grid — hits light cyan in the cache layer, misses drop coral
 * to the memory layer below — with a gauge of the average access time against the budget.
 */

const TOWER_X = -4.2;
const TOP_Y = 4.1;
const STEP = 0.9;
const SLAB_H = 0.6;
const LOG_CAP_MIN = Math.log10(STORAGE_LEVELS[0].capacityBytes);
const LOG_CAP_MAX = Math.log10(STORAGE_LEVELS[STORAGE_LEVELS.length - 1].capacityBytes);
const LOG_LAT_MIN = Math.log10(STORAGE_LEVELS[0].latencyNs);
const LOG_LAT_MAX = Math.log10(STORAGE_LEVELS[STORAGE_LEVELS.length - 1].latencyNs);
const TINTS: Record<StorageId, string> = {
  register: COLORS.gold,
  cache: COLORS.cyan,
  ram: COLORS.green,
  ssd: COLORS.world.algo,
  hdd: COLORS.world.cpu,
};

function slabWidth(id: StorageId): number {
  const t = (Math.log10(STORAGE_BY_ID[id].capacityBytes) - LOG_CAP_MIN) / (LOG_CAP_MAX - LOG_CAP_MIN);
  return 0.8 + t * 2.6;
}

function barLength(id: StorageId): number {
  const t = (Math.log10(STORAGE_BY_ID[id].latencyNs) - LOG_LAT_MIN) / (LOG_LAT_MAX - LOG_LAT_MIN);
  return 0.25 + t * 3.2;
}

function Slab({ id, index, bad, reduced }: { id: StorageId; index: number; bad: boolean; reduced: boolean }) {
  const ref = useRef<THREE.Group>(null);
  const targetY = TOP_Y - index * STEP;
  useFrame((_, dt) => {
    const g = ref.current;
    if (!g) return;
    g.position.y = reduced ? targetY : g.position.y + (targetY - g.position.y) * (1 - Math.exp(-dt * 8));
  });
  const level = STORAGE_BY_ID[id];
  const w = slabWidth(id);
  const bar = barLength(id);
  return (
    <group ref={ref} position={[TOWER_X, targetY, 0]}>
      <ChipBlock position={[0, 0, 0]} size={[w, SLAB_H, 1.4]} color={bad ? COLORS.coral : TINTS[id]} glow={bad ? 0.9 : 0.35} />
      <ChipBlock position={[w / 2 + 0.25 + bar / 2, -0.1, 0]} size={[bar, 0.22, 0.3]} color={lerpColor(COLORS.gold, COLORS.coral, bar / 3.45)} glow={0.6} />
      <Label position={[0, 0, 0.8]} tone={bad ? 'coral' : 'default'} size="md">
        {level.name}
      </Label>
      <Label position={[w / 2 + 0.35 + bar, 0.05, 0]} tone="dim" size="sm">
        {formatLatency(level.latencyNs)}
      </Label>
      <Label position={[-w / 2 - 0.55, 0, 0]} tone="dim" size="sm">
        {formatBytes(level.capacityBytes)}
      </Label>
    </group>
  );
}

const GRID_X = 2.2;
const CACHE_Y = 2.6;
const RAM_Y = 0.4;
const CELL = 0.32;

function Requests({ hitRate, sent }: { hitRate: number; sent: number }) {
  const cells = useMemo<CellSpec[]>(
    () =>
      Array.from({ length: 100 }, (_, i) => {
        const hit = i < hitRate;
        const x = GRID_X + (i % 10) * CELL;
        const z = -1.4 + Math.floor(i / 10) * CELL;
        return { position: [x, hit ? CACHE_Y + 0.25 : RAM_Y + 0.25, z] as V3, scale: [0.8, 0.8, 0.8] as V3, color: hit ? COLORS.cyan : COLORS.coral };
      }),
    [hitRate],
  );
  const mid = GRID_X + 4.5 * CELL;
  const cpu: V3 = [mid, 4.6, -0.2];
  return (
    <group>
      <ChipBlock position={cpu} size={[1.2, 0.35, 1.2]} color={COLORS.gold} glow={0.6} />
      <Label position={[mid, 5.15, -0.2]} tone="gold" size="sm">
        CPU
      </Label>
      <ChipBlock position={[mid, CACHE_Y, -0.2]} size={[10 * CELL + 0.4, 0.12, 10 * CELL + 0.4]} color={COLORS.cyan} glow={0.25} opacity={0.5} />
      <ChipBlock position={[mid, RAM_Y, -0.2]} size={[10 * CELL + 0.4, 0.12, 10 * CELL + 0.4]} color={COLORS.green} glow={0.2} opacity={0.5} />
      <Label position={[mid, CACHE_Y - 0.15, 1.75]} tone="cyan" size="sm">
        缓存 {D06_CACHE.hitNs} ns
      </Label>
      <Label position={[mid, RAM_Y - 0.15, 1.75]} tone="green" size="sm">
        内存 {D06_CACHE.missNs} ns
      </Label>
      <InstancedCells cells={cells} size={CELL * 0.8} emissive={0.7} />
      <Packet from={cpu} to={[mid, CACHE_Y + 0.3, -0.2]} trigger={sent} color={COLORS.cyan} />
      <Packet from={cpu} to={[mid + 1, RAM_Y + 0.3, 0.6]} trigger={sent} color={COLORS.coral} duration={1.2} />
      <PulseRing position={[mid, CACHE_Y + 0.1, -0.2]} color={COLORS.cyan} radius={1.6} trigger={sent} />
    </group>
  );
}

function Gauge({ hitRate }: { hitRate: number }) {
  const x = GRID_X + 10 * CELL + 1.3;
  const scale = 0.08; // world units per ns
  const avg = avgAt(hitRate);
  const ok = avg <= D06_CACHE.budgetNs + 1e-9;
  const h = Math.min(avg, 50) * scale;
  const budgetY = 0.2 + D06_CACHE.budgetNs * scale;
  return (
    <group>
      <ChipBlock position={[x, 0.2 + h / 2, -0.2]} size={[0.5, Math.max(0.02, h), 0.5]} color={ok ? COLORS.green : COLORS.coral} glow={0.7} />
      <ChipBlock position={[x, budgetY, -0.2]} size={[1.1, 0.04, 0.7]} color={COLORS.gold} glow={1} />
      <Label position={[x + 0.9, budgetY, -0.2]} tone="gold" size="sm">
        目标 {D06_CACHE.budgetNs} ns
      </Label>
      <Label position={[x, 0.2 + h + 0.45, -0.2]} tone={ok ? 'green' : 'coral'} size="lg">
        {fmtNs(avg)}
      </Label>
    </group>
  );
}

export function StorageTowerScene({ state }: LevelViewProps<D06State, D06Action>) {
  const reduced = prefersReducedMotion();
  const tower = checkTower(state.order);
  return (
    <group>
      <DieFloor size={40} color={COLORS.world.bits} />
      {state.order.map((id, i) => (
        <Slab key={id} id={id} index={i} reduced={reduced} bad={!tower.ok && (i === tower.firstBad || i === tower.firstBad + 1)} />
      ))}
      <Label position={[TOWER_X, TOP_Y + 0.9, 0]} tone={tower.ok ? 'green' : 'dim'} size="sm">
        {tower.ok ? '越往下越慢、越大、越便宜' : '上快下慢：宽度 = 容量，横条 = 延迟'}
      </Label>
      {tower.ok ? <PulseRing position={[TOWER_X, 0.05, 0]} color={COLORS.green} radius={2.4} trigger={state.tick} /> : null}
      <Requests hitRate={state.hitRate} sent={state.sent} />
      <Gauge hitRate={state.hitRate} />
      <Label position={[GRID_X + 4.5 * CELL, 0.05, 2.4]} tone={state.round === 1 ? 'accent' : 'dim'} size="sm">
        100 次访问：命中 {state.hitRate}，没命中 {100 - state.hitRate}
      </Label>
    </group>
  );
}
