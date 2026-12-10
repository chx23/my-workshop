import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { COLORS, DieFloor, Label } from '../../../platform/three/primitives.tsx';
import { prefersReducedMotion } from '../../../platform/three/quality.ts';
import { POLICY_NAMES, type Segment } from '../engine/scheduler.ts';
import { num, pct } from '../levels/common.ts';
import { simOf, type SOSAction, type SOSState } from '../levels/SOS.runtime.ts';
import { GanttLane } from './common.tsx';

/*
 * One CPU lane and one disk lane on a shared time axis; per-process rows underneath show when
 * each process was waiting in the ready queue. The chart sweeps in again after every change.
 */

const WIDTH = 12;
const X0 = -6.4;

export function SandboxGanttScene({ state }: LevelViewProps<SOSState, SOSAction>) {
  const sim = useMemo(() => simOf(state), [state]);
  const span = Math.max(1, sim.makespan);
  const ids = sim.procs.map((p) => p.id);
  const pidIndex = (pid: string) => Math.max(0, ids.indexOf(pid));
  const ioSegments: Segment[] = useMemo(() => sim.io.map((r) => ({ kind: 'run', pid: r.pid, start: r.start, end: r.end })), [sim]);
  const progress = useRef(1);
  const reduced = prefersReducedMotion();
  const key = JSON.stringify([state.procs, state.policy, state.quantum, state.switchCost, state.runTick]);
  useLayoutEffect(() => {
    progress.current = reduced ? 1 : 0;
  }, [key, reduced]);
  useFrame((_, dt) => {
    if (progress.current < 1) progress.current = Math.min(1, progress.current + dt / 3);
  });
  const ticks = Array.from({ length: 5 }, (_, i) => Math.round((span * i) / 4));

  return (
    <group>
      <DieFloor size={40} color={COLORS.world.os} />
      <Label position={[X0 + WIDTH / 2, 0.2, -3.6]} tone="dim">
        {POLICY_NAMES[state.policy]}
        {state.policy === 'rr' ? ` q=${state.quantum}` : ''}，切换 {state.switchCost}
      </Label>
      <Label position={[X0 - 1.1, 0.2, -2.4]}>CPU</Label>
      <GanttLane segments={sim.segments} span={span} width={WIDTH} position={[X0, 0, -2.4]} pidIndex={pidIndex} progress={progress} />
      <Label position={[X0 - 1.1, 0.2, -1.0]} tone="cyan">
        磁盘
      </Label>
      <GanttLane segments={ioSegments} span={span} width={WIDTH} position={[X0, 0, -1.0]} pidIndex={pidIndex} progress={progress} height={0.2} />
      {ticks.map((t) => (
        <Label key={t} position={[X0 + (t / span) * WIDTH, 0.1, -0.2]} size="sm" tone="dim">
          {t}
        </Label>
      ))}
      <Label position={[X0 + WIDTH / 2, 0.2, 0.7]} tone="gold">
        平均等待 {num(sim.avgWaiting)} · 平均周转 {num(sim.avgTurnaround)} · CPU 利用率 {pct(sim.utilisation)}
      </Label>
    </group>
  );
}
