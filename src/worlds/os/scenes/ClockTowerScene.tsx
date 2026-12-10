import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { ChipBlock, COLORS, DieFloor, GlowLine, glowColor, Label, PulseRing, type V3 } from '../../../platform/three/primitives.tsx';
import { prefersReducedMotion } from '../../../platform/three/quality.ts';
import type { IoSegment, Segment, SimResult } from '../engine/scheduler.ts';
import { pct } from '../levels/common.ts';
import { revealed, SECOND_US, SIM_FULL, SIM_IO, simTune, TUNE, type O03Action, type O03State } from '../levels/O03.runtime.ts';
import { Arc, procColor, useEased } from './common.tsx';

/*
 * A clock tower whose dial is the CPU's timeline: one lap of the hand is the window being
 * studied (one second, or the whole run). Coloured arcs are process slices, coral slivers are
 * context switches, and in the I/O round the outer rings show each process waiting for the disk.
 * The glass tube beside the tower is the utilisation the scheduler computed.
 */

const DIAL: V3 = [-1.2, 4.6, -1.5];
const R_IN = 1.45;
const R_OUT = 2.45;
const TUBE_X = 3.4;
const TUBE_H = 5.2;

interface View {
  readonly sim: SimResult;
  readonly window: number;
  readonly caption: string;
  readonly io: boolean;
}

function viewOf(s: O03State): View {
  if (s.round <= 1) return { sim: SIM_FULL, window: SECOND_US, caption: '钟面一圈 = 1 秒', io: false };
  if (s.round === 2) return { sim: SIM_IO, window: SIM_IO.makespan, caption: `钟面一圈 = ${SIM_IO.makespan} µs`, io: true };
  const sim = simTune(s.quantum);
  return { sim, window: sim.makespan, caption: `钟面一圈 = 整个运行 ${sim.makespan} ms`, io: false };
}

/** Display angles: real proportions, but every switch gets at least a visible sliver. */
function layout(segments: readonly Segment[], window: number): { seg: Segment; a0: number; a1: number }[] {
  const clipped = segments.filter((g) => g.start < window).map((g) => ({ ...g, end: Math.min(g.end, window) }));
  const total = Math.PI * 2;
  const switches = clipped.filter((g) => g.kind === 'switch').length;
  const minLen = Math.min(0.014, (0.35 * total) / Math.max(1, switches));
  const raw = clipped.map((g) => ((g.end - g.start) / window) * total);
  const shown = clipped.map((g, i) => (g.kind === 'switch' ? Math.max(raw[i], minLen) : raw[i]));
  const extra = shown.reduce((a, b) => a + b, 0) - raw.reduce((a, b) => a + b, 0);
  const runTotal = clipped.reduce((a, g, i) => a + (g.kind === 'switch' ? 0 : raw[i]), 0);
  const k = runTotal > 0 ? Math.max(0, (runTotal - extra) / runTotal) : 1;
  let a = 0;
  return clipped.map((g, i) => {
    const len = g.kind === 'switch' ? shown[i] : raw[i] * k;
    const out = { seg: g, a0: a, a1: a + len };
    a += len;
    return out;
  });
}

/** The whole timeline as one vertex-coloured ring mesh (hundreds of slices, one draw call). */
function DialRing({ sim, window, pidIndex }: { sim: SimResult; window: number; pidIndex: (pid: string | null) => number }) {
  const geom = useMemo(() => {
    const parts = layout(sim.segments, window);
    const pos: number[] = [];
    const col: number[] = [];
    const c = new THREE.Color();
    for (const { seg, a0, a1 } of parts) {
      c.set(seg.kind === 'switch' ? COLORS.coral : seg.kind === 'idle' ? COLORS.bit0 : procColor(pidIndex(seg.pid))).multiplyScalar(seg.kind === 'idle' ? 1 : 1.35);
      const n = Math.max(1, Math.ceil((a1 - a0) / 0.04));
      for (let j = 0; j < n; j += 1) {
        const t0 = a0 + ((a1 - a0) * j) / n;
        const t1 = a0 + ((a1 - a0) * (j + 1)) / n;
        const p = (r: number, t: number) => [r * Math.sin(t), r * Math.cos(t), 0];
        const quad = [p(R_IN, t0), p(R_OUT, t0), p(R_OUT, t1), p(R_IN, t0), p(R_OUT, t1), p(R_IN, t1)];
        for (const v of quad) {
          pos.push(...v);
          col.push(c.r, c.g, c.b);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    return g;
  }, [sim, window, pidIndex]);
  return (
    <mesh geometry={geom}>
      <meshBasicMaterial vertexColors toneMapped={false} side={THREE.DoubleSide} />
    </mesh>
  );
}

function IoRings({ io, window, ids }: { io: readonly IoSegment[]; window: number; ids: readonly string[] }) {
  return (
    <group>
      {ids.map((id, k) => {
        const r0 = R_OUT + 0.18 + k * 0.24;
        return (
          <group key={id}>
            <Arc from={0} to={Math.PI * 2 - 0.001} inner={r0} outer={r0 + 0.04} color={COLORS.ink3} strength={0.5} opacity={0.6} />
            {io
              .filter((r) => r.pid === id)
              .map((r, j) => (
                <Arc key={j} from={(r.start / window) * Math.PI * 2} to={(Math.min(r.end, window) / window) * Math.PI * 2} inner={r0} outer={r0 + 0.17} color={procColor(k)} strength={0.9} opacity={0.85} />
              ))}
          </group>
        );
      })}
    </group>
  );
}

function Hand({ seconds }: { seconds: number }) {
  const ref = useRef<THREE.Group>(null);
  const reduced = prefersReducedMotion();
  useFrame(({ clock }) => {
    if (ref.current) ref.current.rotation.z = reduced ? -0.6 : -((clock.elapsedTime % seconds) / seconds) * Math.PI * 2;
  });
  return (
    <group ref={ref} position={[0, 0, 0.08]}>
      <mesh position={[0, (R_OUT + 0.15) / 2, 0]}>
        <boxGeometry args={[0.06, R_OUT + 0.15, 0.04]} />
        <meshBasicMaterial color={glowColor(COLORS.ink, 1.6)} toneMapped={false} />
      </mesh>
      <mesh>
        <circleGeometry args={[0.16, 24]} />
        <meshBasicMaterial color={glowColor(COLORS.ink, 1.4)} toneMapped={false} />
      </mesh>
    </group>
  );
}

function Meter({ value, show, target, tick }: { value: number; show: boolean; target: number | null; tick: unknown }) {
  const fill = useRef<THREE.Mesh>(null);
  const eased = useEased(show ? value : 0, 3);
  useFrame(() => {
    const m = fill.current;
    if (!m) return;
    const h = Math.max(0.001, eased.current * TUBE_H);
    m.scale.y = h;
    m.position.y = h / 2 + 0.3;
  });
  const ok = target === null || value >= target - 1e-12;
  return (
    <group position={[TUBE_X, 0, DIAL[2]]}>
      <mesh position={[0, TUBE_H / 2 + 0.3, 0]}>
        <cylinderGeometry args={[0.5, 0.5, TUBE_H, 32, 1, true]} />
        <meshStandardMaterial color={COLORS.oxide2} transparent opacity={0.35} side={THREE.DoubleSide} />
      </mesh>
      <mesh ref={fill}>
        <cylinderGeometry args={[0.42, 0.42, 1, 32]} />
        <meshBasicMaterial color={glowColor(ok ? COLORS.green : COLORS.coral, 1.4)} toneMapped={false} />
      </mesh>
      {target !== null ? (
        <mesh position={[0, target * TUBE_H + 0.3, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.52, 0.72, 32]} />
          <meshBasicMaterial color={glowColor(COLORS.gold, 2)} toneMapped={false} side={THREE.DoubleSide} />
        </mesh>
      ) : null}
      <ChipBlock position={[0, 0.15, 0]} size={[1.4, 0.3, 1.4]} color={COLORS.world.os} glow={0.3} />
      <PulseRing position={[0, 0.32, 0]} color={ok ? COLORS.green : COLORS.coral} radius={0.9} trigger={tick} />
      <Label position={[0, TUBE_H + 1.0, 0]} tone={show ? (ok ? 'green' : 'coral') : 'dim'} size="lg">
        {show ? pct(value, value > 0.999 ? 3 : 1) : '?'}
      </Label>
      <Label position={[0, TUBE_H + 0.45, 0]} size="sm" tone="dim">
        CPU 利用率
      </Label>
      {target !== null ? (
        <Label position={[0.95, target * TUBE_H + 0.3, 0]} size="sm" tone="gold">
          目标 {pct(target, 0)}
        </Label>
      ) : null}
    </group>
  );
}

export function ClockTowerScene({ state }: LevelViewProps<O03State, O03Action>) {
  const view = viewOf(state);
  const ids = useMemo(() => view.sim.procs.map((p) => p.id), [view.sim]);
  const pidIndex = useMemo(() => (pid: string | null) => Math.max(0, ids.indexOf(pid ?? '')), [ids]);
  const show = revealed(state, state.round);
  const firstSwitch = layout(view.sim.segments, view.window).find((p) => p.seg.kind === 'switch');
  const tipAngle = firstSwitch ? (firstSwitch.a0 + firstSwitch.a1) / 2 : 0;
  const shares = {
    run: view.sim.segments.filter((g) => g.kind === 'run' && g.start < view.window).reduce((a, g) => a + Math.min(g.end, view.window) - g.start, 0),
    sw: view.sim.segments.filter((g) => g.kind === 'switch' && g.start < view.window).reduce((a, g) => a + Math.min(g.end, view.window) - g.start, 0),
  };
  const unit = state.round === 3 ? 'ms' : 'µs';

  return (
    <group>
      <DieFloor size={40} color={COLORS.world.os} />
      {/* tower */}
      <ChipBlock position={[DIAL[0], 3.4, DIAL[2] - 0.55]} size={[6.6, 6.8, 0.7]} color={COLORS.world.os} glow={0} />
      <mesh position={[DIAL[0], 7.45, DIAL[2] - 0.55]} rotation={[0, Math.PI / 4, 0]}>
        <coneGeometry args={[4.7, 1.4, 4]} />
        <meshStandardMaterial color={COLORS.oxide2} emissive={COLORS.world.os} emissiveIntensity={0.02} metalness={0.5} roughness={0.4} />
      </mesh>
      <group position={DIAL as unknown as [number, number, number]}>
        <mesh position={[0, 0, -0.02]}>
          <circleGeometry args={[R_OUT + (view.io ? 1.0 : 0.35), 64]} />
          <meshBasicMaterial color={COLORS.wafer} />
        </mesh>
        <DialRing sim={view.sim} window={view.window} pidIndex={pidIndex} />
        {view.io ? <IoRings io={view.sim.io} window={view.window} ids={ids} /> : null}
        <Hand seconds={8} />
        {firstSwitch && state.round <= 1 ? (
          <group>
            <GlowLine points={[[(R_OUT + 0.05) * Math.sin(tipAngle), (R_OUT + 0.05) * Math.cos(tipAngle), 0.06], [-(R_OUT + 0.6), R_OUT + 0.2, 0.06]]} color={COLORS.coral} width={1.5} />
            <Label position={[-(R_OUT + 1.9), R_OUT + 0.35, 0.1]} size="sm" tone="coral">
              切换 1 µs（放大了才看得见）
            </Label>
          </group>
        ) : null}
        {view.io ? (
          <Label position={[-(R_OUT + 1.6), -1.6, 0.1]} size="sm" tone="cyan">
            外圈：各进程在等磁盘
          </Label>
        ) : null}
        <Label position={[0, -R_OUT - (view.io ? 1.2 : 0.6), 0.1]} size="sm" tone="dim">
          {view.caption}
        </Label>
        {show ? (
          <Label position={[0, -R_OUT - (view.io ? 1.75 : 1.15), 0.1]} size="sm" tone="green">
            有效运行 {shares.run.toLocaleString()} {unit}，切换 {shares.sw.toLocaleString()} {unit}
          </Label>
        ) : null}
      </group>

      {/* processes at the foot of the tower */}
      {ids.map((id, i) => {
        const x = DIAL[0] + (i - (ids.length - 1) / 2) * 1.35;
        return (
          <group key={id}>
            <ChipBlock position={[x, 0.2, 1.1]} size={[1, 0.4, 0.8]} color={procColor(i)} glow={0.5} />
            <Label position={[x, 0.75, 1.1]} size="sm">
              <span className="mono">{id}</span>
            </Label>
          </group>
        );
      })}


      <Meter value={view.sim.utilisation} show={show} target={state.round === 3 ? TUNE.targetU : null} tick={`${state.round}-${state.quantum}-${show}`} />
    </group>
  );
}
