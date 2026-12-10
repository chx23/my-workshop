import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef, type MutableRefObject } from 'react';
import type * as THREE from 'three';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { ChipBlock, COLORS, DieFloor, Label, PulseRing } from '../../../platform/three/primitives.tsx';
import { prefersReducedMotion } from '../../../platform/three/quality.ts';
import { POLICY_NAMES } from '../engine/scheduler.ts';
import { num } from '../levels/common.ts';
import { RACE_KINDS, raceOf, winners, WORKLOADS, type O04Action, type O04State } from '../levels/O04.runtime.ts';
import { GanttLane, procColor } from './common.tsx';

/*
 * Three Gantt lanes, one per scheduler, run the same jobs on a shared time axis. After the
 * player commits a prediction the race sweeps left to right; the columns at the finish line
 * are the average waiting times and the shortest one lights up.
 */

const WIDTH = 11;
const X0 = -6.2;
const LANE_Z = [-2.2, -0.4, 1.4];
const FINISH_X = X0 + WIDTH + 1.4;

function Column({ height, color, x, z, progress }: { height: number; color: string; x: number; z: number; progress: MutableRefObject<number> }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(() => {
    const g = ref.current;
    if (!g) return;
    const k = Math.max(0.001, Math.min(1, (progress.current - 0.85) / 0.15));
    g.scale.y = k;
  });
  return (
    <group ref={ref} position={[x, 0, z]}>
      <ChipBlock position={[0, height / 2, 0]} size={[0.7, Math.max(0.05, height), 0.7]} color={color} glow={0.6} />
    </group>
  );
}

export function GanttRaceScene({ state }: LevelViewProps<O04State, O04Action>) {
  const w = WORKLOADS[state.round];
  const race = useMemo(() => raceOf(w), [w]);
  const best = useMemo(() => winners(w), [w]);
  const span = Math.max(...RACE_KINDS.map((k) => race[k].makespan));
  const maxAvg = Math.max(1, ...RACE_KINDS.map((k) => race[k].avgWaiting));
  const ids = w.procs.map((p) => p.id);
  const pidIndex = useMemo(() => (pid: string) => Math.max(0, ids.indexOf(pid)), [ids.join(',')]);
  const raced = state.raced[state.round];
  const pick = state.round < 2 ? state.picks[state.round] : 'sjf';
  const reduced = prefersReducedMotion();

  const progress = useRef(raced ? 1 : 0);
  useLayoutEffect(() => {
    progress.current = raced ? 1 : 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.round]);
  const lastTick = useRef(state.raceTick);
  useLayoutEffect(() => {
    if (state.raceTick !== lastTick.current) {
      lastTick.current = state.raceTick;
      progress.current = reduced ? 1 : 0;
    }
  }, [state.raceTick, reduced]);
  useFrame((_, dt) => {
    if (raced && progress.current < 1) progress.current = Math.min(1, progress.current + dt / 4);
    if (!raced) progress.current = 0;
  });

  return (
    <group>
      <DieFloor size={40} color={COLORS.world.os} />
      <Label position={[X0 + WIDTH / 2, 0.2, LANE_Z[0] - 1.3]} tone="dim">
        {w.title}：{w.story}
      </Label>
      {RACE_KINDS.map((k, i) => (
        <group key={k}>
          <Label position={[X0 - 1.5, 0.2, LANE_Z[i]]} tone={pick === k ? 'gold' : 'default'}>
            {POLICY_NAMES[k]}
            {k === 'rr' ? ` q=${w.quantum}` : ''}
          </Label>
          {/* starting grid: the jobs lined up before the race */}
          {!raced
            ? w.procs.map((p, j) => (
                <ChipBlock key={p.id} position={[X0 + 0.35 + j * 0.62, 0.2, LANE_Z[i]]} size={[0.5, 0.4, 0.5]} color={procColor(j)} glow={0.4} />
              ))
            : null}
          <GanttLane segments={race[k].segments} span={span} width={WIDTH} position={[X0, 0, LANE_Z[i]]} pidIndex={pidIndex} progress={progress} />
          {raced ? (
            <>
              <Column height={(race[k].avgWaiting / maxAvg) * 1.5} color={best.includes(k) ? COLORS.gold : COLORS.ink3} x={FINISH_X} z={LANE_Z[i]} progress={progress} />
              <Label position={[FINISH_X + 1.25, 0.4, LANE_Z[i]]} tone={best.includes(k) ? 'gold' : 'dim'}>
                等 {num(race[k].avgWaiting)}
              </Label>
            </>
          ) : null}
        </group>
      ))}
      <mesh position={[X0 + WIDTH + 0.55, 0.02, LANE_Z[1]]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.06, LANE_Z[2] - LANE_Z[0] + 1.2]} />
        <meshBasicMaterial color={COLORS.ink2} />
      </mesh>
      <Label position={[X0, 0.1, LANE_Z[2] + 0.85]} size="sm" tone="dim">
        0
      </Label>
      <Label position={[X0 + WIDTH, 0.1, LANE_Z[2] + 0.85]} size="sm" tone="dim">
        {span}
      </Label>
      <Label position={[FINISH_X, 0.1, LANE_Z[2] + 0.85]} size="sm" tone="dim">
        平均等待
      </Label>
      {raced ? <PulseRing position={[FINISH_X, 0.05, LANE_Z[RACE_KINDS.indexOf(best[0])]]} color={COLORS.gold} radius={1} trigger={state.raceTick} /> : null}
    </group>
  );
}
