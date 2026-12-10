import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import type * as THREE from 'three';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { ChipBlock, COLORS, DieFloor, GlowLine, glowColor, Label, PulseRing, type V3 } from '../../../platform/three/primitives.tsx';
import { prefersReducedMotion } from '../../../platform/three/quality.ts';
import { describeEvent, PSTATE_NAMES, TRANSITIONS, type PState, type TransitionName } from '../engine/process.ts';
import { drillOf, O02_EVENTS, O02_PIDS, type O02Action, type O02State } from '../levels/O02.runtime.ts';
import { Glide, procColor } from './common.tsx';

/*
 * The five-state diagram of 课件 p58 laid out on the die: 创建 → 就绪 ⇄ 运行 → 退出, with 等待
 * below. Each process is a glowing orb; pick an orb, then pick the zone it should move to.
 */

const ZONES: Readonly<Record<PState, { pos: V3; size: [number, number]; color: string }>> = {
  new: { pos: [-7, 0, -1], size: [2.4, 2.4], color: COLORS.ink3 },
  ready: { pos: [-2.6, 0, -1], size: [4, 2.4], color: COLORS.cyan },
  running: { pos: [2.6, 0, -1], size: [2.4, 2.4], color: COLORS.gold },
  waiting: { pos: [0, 0, 2.6], size: [4, 2], color: COLORS.world.algo },
  terminated: { pos: [7, 0, -1], size: [2.4, 2.4], color: COLORS.ink3 },
};

const ARROWS: readonly { t: TransitionName; pts: V3[]; label: V3 }[] = [
  { t: 'admit', pts: [[-5.7, 0.1, -1], [-4.7, 0.1, -1]], label: [-5.2, 0.1, -1.6] },
  { t: 'dispatch', pts: [[-0.5, 0.1, -1.5], [1.3, 0.1, -1.5]], label: [0.4, 0.1, -2.1] },
  { t: 'timeout', pts: [[1.3, 0.1, -0.5], [-0.5, 0.1, -0.5]], label: [0.4, 0.1, 0.05] },
  { t: 'block', pts: [[2.6, 0.1, 0.3], [2.6, 0.1, 2.6], [2.1, 0.1, 2.6]], label: [3.7, 0.1, 1.6] },
  { t: 'wake', pts: [[-2.1, 0.1, 2.6], [-2.6, 0.1, 2.6], [-2.6, 0.1, 0.3]], label: [-3.7, 0.1, 1.6] },
  { t: 'exit', pts: [[3.9, 0.1, -1], [5.7, 0.1, -1]], label: [4.8, 0.1, -1.6] },
];

function slot(zone: PState, k: number, n: number): V3 {
  const z = ZONES[zone];
  const spread = zone === 'ready' || zone === 'waiting' ? 1.15 : 0.9;
  const x = z.pos[0] + (k - (n - 1) / 2) * spread;
  return [x, 0.55, z.pos[2] + (zone === 'running' ? 0 : 0.1)];
}

function Orb({ pid, color, selected, onPick }: { pid: string; color: string; selected: boolean; onPick?: () => void }) {
  const ref = useRef<THREE.Mesh>(null);
  const reduced = prefersReducedMotion();
  useFrame(({ clock }) => {
    if (ref.current) ref.current.position.y = selected && !reduced ? 0.25 + Math.sin(clock.elapsedTime * 5) * 0.08 : 0;
  });
  return (
    <group>
      <mesh
        ref={ref}
        onClick={
          onPick
            ? (e) => {
                e.stopPropagation();
                onPick();
              }
            : undefined
        }
      >
        <sphereGeometry args={[0.38, 28, 28]} />
        <meshStandardMaterial color={COLORS.oxide2} emissive={color} emissiveIntensity={selected ? 1.6 : 0.85} metalness={0.2} roughness={0.35} />
      </mesh>
      {selected ? (
        <mesh position={[0, -0.5, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.5, 0.6, 40]} />
          <meshBasicMaterial color={glowColor(COLORS.ink, 1.6)} toneMapped={false} />
        </mesh>
      ) : null}
      <Label position={[0, 0.72, 0]} size="sm" tone={selected ? 'gold' : 'default'}>
        <span className="mono">{pid}</span>
      </Label>
    </group>
  );
}

export function ProcessScene({ state, dispatch, autoPlaying }: LevelViewProps<O02State, O02Action>) {
  const drill = drillOf(state);
  const event = O02_EVENTS[drill.next];
  const byZone = (z: PState) => O02_PIDS.filter((p) => drill.states[p] === z);
  const selectedPos: V3 | null = state.selected ? (() => {
    const z = drill.states[state.selected];
    const list = byZone(z);
    return slot(z, list.indexOf(state.selected), list.length);
  })() : null;

  return (
    <group>
      <DieFloor size={40} color={COLORS.world.os} />
      {(Object.keys(ZONES) as PState[]).map((z) => {
        const zone = ZONES[z];
        const busy = byZone(z).length > 0;
        return (
          <group key={z}>
            <ChipBlock
              position={[zone.pos[0], 0.06, zone.pos[2]]}
              size={[zone.size[0], 0.12, zone.size[1]]}
              color={zone.color}
              glow={busy ? 0.22 : 0.05}
              onClick={
                autoPlaying
                  ? undefined
                  : (e) => {
                      e.stopPropagation();
                      dispatch({ type: 'moveSelected', to: z });
                    }
              }
            />
            <Label position={[zone.pos[0], 0.2, zone.pos[2] + zone.size[1] / 2 + 0.35]} tone={z === 'running' ? 'gold' : 'default'}>
              {PSTATE_NAMES[z]}
              {z === 'running' ? '（CPU）' : z === 'waiting' ? '（等磁盘）' : z === 'ready' ? '队列' : ''}
            </Label>
          </group>
        );
      })}
      {/* the CPU under the running zone */}
      <ChipBlock position={[ZONES.running.pos[0], -0.25, ZONES.running.pos[2]]} size={[2.8, 0.3, 2.8]} color={COLORS.world.cpu} glow={byZone('running').length ? 0.7 : 0.1} />

      {ARROWS.map((a) => (
        <group key={a.t}>
          <GlowLine points={a.pts} color={COLORS.ink2} width={1.6} intensity={0.25} />
          <Label position={a.label} size="sm" tone="dim">
            {TRANSITIONS[a.t].label}
          </Label>
        </group>
      ))}

      {O02_PIDS.map((pid, i) => {
        const z = drill.states[pid];
        const list = byZone(z);
        return (
          <Glide key={pid} position={slot(z, list.indexOf(pid), list.length)}>
            <Orb
              pid={pid}
              color={z === 'terminated' ? COLORS.ink3 : procColor(i)}
              selected={state.selected === pid}
              onPick={autoPlaying || z === 'terminated' ? undefined : () => dispatch({ type: 'select', pid: state.selected === pid ? null : pid })}
            />
          </Glide>
        );
      })}
      {selectedPos ? <PulseRing position={[selectedPos[0], 0.1, selectedPos[2]]} color={COLORS.coral} radius={0.9} trigger={state.errorTick} /> : null}

      <Label position={[0, 2.6, -3.6]} size="lg" tone={event ? 'default' : 'green'}>
        {event ? `事件 ${drill.next + 1}/${O02_EVENTS.length}：${describeEvent(drill, event)}` : '所有事件处理完毕，三个进程都已退出'}
      </Label>
      {state.lastError ? (
        <Label position={[0, 1.7, -3.6]} tone="coral">
          {state.lastError}
        </Label>
      ) : null}
    </group>
  );
}
