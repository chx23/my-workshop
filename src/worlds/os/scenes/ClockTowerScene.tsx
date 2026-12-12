import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import * as THREE from 'three';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { sfx } from '../../../platform/audio/sfx.ts';
import { Burst, ChipBlock, COLORS, DieFloor, GlowLine, glowColor, Label, PulseRing, type V3 } from '../../../platform/three/primitives.tsx';
import { useFxFlags } from '../../../platform/three/fxStore.ts';
import { useBenchDrag } from '../../../platform/three/useBenchDrag.ts';
import { useStageCamera } from '../../../platform/three/Stage.tsx';
import { stageBridge } from '../../../platform/three/stageBridge.ts';
import type { IoSegment, Segment, SimResult } from '../engine/scheduler.ts';
import { pct } from '../levels/common.ts';
import { revealed, SECOND_US, SIM_FULL, SIM_IO, simTune, TUNE, type O03Action, type O03State } from '../levels/O03.runtime.ts';
import { Arc, procColor } from './common.tsx';

/*
 * A clock tower whose dial is the CPU's timeline: one lap of the hand is the window being
 * studied (one second, or the whole run). The hand really walks through simulated time: every
 * coloured sector it passes is one process run (coral slivers are context switches) and lights
 * up as the hand sweeps it, while the process that owns that slice rises at the foot of the
 * tower. In the I/O round the outer rings show each process waiting for the disk. The glass
 * gauge beside the tower is the utilisation the scheduler computed; on a pass it sweeps up to
 * its final reading and glows.
 */

const DIAL: V3 = [-1.2, 4.6, -1.5];
const R_IN = 1.45;
const R_OUT = 2.45;
const TUBE_X = 3.4;
const TUBE_H = 5.2;
/** Seconds of real time for one lap of the hand (one dial window of simulated time). */
const LAP_S = 9;
const TAU = Math.PI * 2;

/** Dial brightness: sectors still ahead of the hand, already swept, and under the hand. */
const DIM = 0.3;
const LIT = 0.8;
const HOT = 1.5;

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
  const total = TAU;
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

interface DialPart {
  readonly seg: Segment;
  readonly a0: number;
  readonly a1: number;
  /** First vertex and vertex count of this sector in the ring mesh. */
  readonly v0: number;
  readonly vn: number;
}

interface DialData {
  readonly geom: THREE.BufferGeometry;
  readonly parts: readonly DialPart[];
  /** Full-brightness colour per vertex; the live colour attribute is this times a brightness. */
  readonly base: Float32Array;
}

/** The whole timeline as one vertex-coloured ring mesh (hundreds of slices, one draw call). */
function buildDial(sim: SimResult, window: number, pidIndex: (pid: string | null) => number): DialData {
  const laid = layout(sim.segments, window);
  const pos: number[] = [];
  const col: number[] = [];
  const parts: DialPart[] = [];
  const c = new THREE.Color();
  const p = (r: number, t: number) => [r * Math.sin(t), r * Math.cos(t), 0];
  for (const { seg, a0, a1 } of laid) {
    c.set(seg.kind === 'switch' ? COLORS.coral : seg.kind === 'idle' ? COLORS.bit0 : procColor(pidIndex(seg.pid))).multiplyScalar(seg.kind === 'idle' ? 1 : 1.1);
    // Run sectors get a hair of dark gap at their start so neighbouring slices of one colour still read as separate runs.
    const gap = seg.kind === 'run' && a1 - a0 > 0.05 ? 0.008 : 0;
    const v0 = pos.length / 3;
    const n = Math.max(1, Math.ceil((a1 - a0) / 0.04));
    for (let j = 0; j < n; j += 1) {
      const t0 = a0 + gap + ((a1 - a0 - gap) * j) / n;
      const t1 = a0 + gap + ((a1 - a0 - gap) * (j + 1)) / n;
      const quad = [p(R_IN, t0), p(R_OUT, t0), p(R_OUT, t1), p(R_IN, t0), p(R_OUT, t1), p(R_IN, t1)];
      for (const v of quad) {
        pos.push(...v);
        col.push(c.r, c.g, c.b);
      }
    }
    parts.push({ seg, a0, a1, v0, vn: pos.length / 3 - v0 });
  }
  const base = new Float32Array(col);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col.map((x) => x * DIM), 3));
  return { geom: g, parts, base };
}

function paint(d: DialData, part: DialPart, k: number): void {
  const attr = d.geom.getAttribute('color') as THREE.BufferAttribute;
  const arr = attr.array as Float32Array;
  const from = part.v0 * 3;
  const to = (part.v0 + part.vn) * 3;
  for (let i = from; i < to; i += 1) arr[i] = d.base[i] * k;
}

function paintAll(d: DialData, k: number): void {
  const attr = d.geom.getAttribute('color') as THREE.BufferAttribute;
  const arr = attr.array as Float32Array;
  for (let i = 0; i < arr.length; i += 1) arr[i] = d.base[i] * k;
  attr.needsUpdate = true;
}

/** Which sector the display angle `a` falls in, searching forward from `hint` (laps only move forward). */
function partAt(parts: readonly DialPart[], a: number, hint: number): number {
  let i = hint >= 0 && hint < parts.length && parts[hint].a0 <= a ? hint : 0;
  while (i < parts.length && parts[i].a1 <= a) i += 1;
  return i < parts.length && parts[i].a0 <= a ? i : -1;
}

function formatSimTime(t: number, round: number): string {
  if (round <= 1) return `${(t / 1000).toFixed(1)} ms`;
  if (round === 2) return `${t.toFixed(1)} µs`;
  return `${Math.floor(t)} ms`;
}

function IoRings({ io, window, ids }: { io: readonly IoSegment[]; window: number; ids: readonly string[] }) {
  return (
    <group>
      {ids.map((id, k) => {
        const r0 = R_OUT + 0.18 + k * 0.24;
        return (
          <group key={id}>
            <Arc from={0} to={TAU - 0.001} inner={r0} outer={r0 + 0.04} color={COLORS.ink3} strength={0.5} opacity={0.6} />
            {io
              .filter((r) => r.pid === id)
              .map((r, j) => (
                <Arc key={j} from={(r.start / window) * TAU} to={(Math.min(r.end, window) / window) * TAU} inner={r0} outer={r0 + 0.17} color={procColor(k)} strength={0.9} opacity={0.85} />
              ))}
          </group>
        );
      })}
    </group>
  );
}

/** Minute ticks printed on the dark hub inside the timeline ring (one merged mesh). */
function useTicks(): THREE.BufferGeometry {
  const geom = useMemo(() => {
    const pos: number[] = [];
    for (let i = 0; i < 60; i += 1) {
      const major = i % 5 === 0;
      const a = (i / 60) * TAU;
      const w = major ? 0.022 : 0.009;
      const r1 = R_IN - 0.06;
      const r0 = r1 - (major ? 0.2 : 0.09);
      const s = Math.sin(a);
      const c = Math.cos(a);
      const q = [
        [r0 * s - w * c, r0 * c + w * s],
        [r1 * s - w * c, r1 * c + w * s],
        [r1 * s + w * c, r1 * c - w * s],
        [r0 * s + w * c, r0 * c - w * s],
      ];
      for (const k of [0, 1, 2, 0, 2, 3]) pos.push(q[k][0], q[k][1], 0);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    return g;
  }, []);
  useEffect(() => () => geom.dispose(), [geom]);
  return geom;
}

/** A pair of brass gears inside the dial. The two pitch radii share the same tooth spacing. */
function Gear({ radius, teeth, color }: { radius: number; teeth: number; color: string }) {
  const shape = useMemo(() => {
    const outline = new THREE.Shape();
    for (let tooth = 0; tooth < teeth; tooth++) {
      for (const [step, r] of [[0, radius - 0.038], [0.2, radius - 0.038], [0.32, radius + 0.034], [0.67, radius + 0.034], [0.8, radius - 0.038]]) {
        const a = (tooth + step) * TAU / teeth;
        const x = r * Math.cos(a), y = r * Math.sin(a);
        if (tooth + step === 0) outline.moveTo(x, y);
        else outline.lineTo(x, y);
      }
    }
    outline.closePath();
    for (let index = 0; index < 6; index++) {
      const a = index * TAU / 6;
      const hole = new THREE.Path();
      hole.absarc(radius * 0.55 * Math.cos(a), radius * 0.55 * Math.sin(a), radius * 0.16, 0, TAU, true);
      outline.holes.push(hole);
    }
    return outline;
  }, [radius, teeth]);
  return (
    <>
      <mesh>
        <extrudeGeometry args={[shape, { depth: 0.014, bevelSize: 0.004, bevelThickness: 0.005, bevelSegments: 1, curveSegments: 6 }]} />
        <meshStandardMaterial color={color} metalness={0.75} roughness={0.34} emissive={color} emissiveIntensity={0.12} />
      </mesh>
      <mesh rotation-x={Math.PI / 2} position-z={0.012}>
        <cylinderGeometry args={[0.076, 0.082, 0.028, 12]} />
        <meshStandardMaterial color={COLORS.ink} metalness={0.9} roughness={0.18} />
      </mesh>
    </>
  );
}

/**
 * The dial with its hands. One frame loop drives the hand through simulated time, lights the
 * sectors it has swept, colours the hand's tip after the running process, lifts that process's
 * chip at the tower's foot and writes the simulated-time readout.
 */
function Clockwork({
  view,
  round,
  ids,
  pidIndex,
  chips,
  readout,
}: {
  view: View;
  round: number;
  ids: readonly string[];
  pidIndex: (pid: string | null) => number;
  chips: MutableRefObject<(THREE.Group | null)[]>;
  readout: MutableRefObject<HTMLSpanElement | null>;
}) {
  const dial = useMemo(() => buildDial(view.sim, view.window, pidIndex), [view.sim, view.window, pidIndex]);
  useEffect(() => () => dial.geom.dispose(), [dial]);
  const ticks = useTicks();
  const hand = useRef<THREE.Group>(null);
  const hourHand = useRef<THREE.Group>(null);
  const drive = useRef<THREE.Group>(null);
  const follower = useRef<THREE.Group>(null);
  const { shadows: detailed } = useFxFlags();
  const tipMat = useRef<THREE.MeshBasicMaterial>(null);
  const tipColor = useMemo(() => new THREE.Color(), []);
  const clock = useRef<{ t: number; cur: number; lastText: string; textAt: number; laps: number; dial: DialData | null }>({ t: 0, cur: -1, lastText: '', textAt: 0, laps: 0, dial: null });

  useFrame((_, dt) => {
    const c = clock.current;
    // A new timeline restarts the lap from 12 o'clock with everything ahead of the hand dimmed.
    if (c.dial !== dial) {
      c.dial = dial;
      c.t = 0;
      c.cur = -1;
      c.lastText = '';
      paintAll(dial, DIM);
    }
    const reduced = stageBridge.motionReduced();
    const parts = dial.parts;
    const attr = dial.geom.getAttribute('color') as THREE.BufferAttribute;
    let a: number;
    if (reduced) {
      a = TAU * 0.999;
      if (c.cur !== parts.length - 1) {
        paintAll(dial, LIT);
        c.cur = parts.length - 1;
      }
    } else {
      c.t += Math.min(dt, 0.1);
      if (c.t >= LAP_S) {
        c.t -= LAP_S;
        c.laps += 1;
        c.cur = -1;
        paintAll(dial, DIM);
      }
      a = (c.t / LAP_S) * TAU;
      const next = partAt(parts, a, c.cur);
      if (next !== c.cur) {
        // Everything between the old and new position has now been swept.
        if (c.cur >= 0) paint(dial, parts[c.cur], LIT);
        for (let i = Math.max(0, c.cur + 1); i < next; i += 1) paint(dial, parts[i], LIT);
        if (next >= 0) paint(dial, parts[next], HOT);
        attr.needsUpdate = true;
        c.cur = next;
      }
    }
    const angle = reduced ? -0.6 : -a;
    if (hand.current) hand.current.rotation.z = angle;
    if (drive.current) drive.current.rotation.z = angle;
    // 18:12 mesh, two laps per complete phase. At rest a tooth faces a valley.
    if (follower.current) follower.current.rotation.z = Math.PI / 12 - 1.5 * (angle - TAU * (c.laps % 2));
    if (hourHand.current) hourHand.current.rotation.z = reduced ? -2.4 : -((c.laps + c.t / LAP_S) / 12) * TAU;

    const part = c.cur >= 0 ? parts[c.cur] : null;
    const running = part && part.seg.kind === 'run' ? pidIndex(part.seg.pid) : -1;
    if (tipMat.current) {
      tipColor.set(part ? (part.seg.kind === 'switch' ? COLORS.coral : part.seg.kind === 'idle' ? COLORS.ink3 : procColor(running)) : COLORS.ink);
      tipMat.current.color.copy(tipColor).multiplyScalar(2.2);
    }
    // The running process rises off the floor; the rest settle back.
    const k = reduced ? 1 : 1 - Math.exp(-dt * 9);
    for (let i = 0; i < ids.length; i += 1) {
      const g = chips.current[i];
      if (!g) continue;
      const on = !reduced && i === running ? 1 : 0;
      g.position.y += (0.08 + on * 0.23 - g.position.y) * k;
      const glow = g.children[1] as THREE.Mesh | undefined;
      const m = glow?.material as THREE.MeshBasicMaterial | undefined;
      if (m) m.opacity += (on * 0.85 - m.opacity) * k;
    }

    // Simulated-time readout (DOM text, written only when it changes, at most ~12 times a second).
    const el = readout.current;
    c.textAt += dt;
    if (el && (c.textAt > 0.08 || reduced)) {
      c.textAt = 0;
      let text: string;
      if (reduced || !part) text = `一圈 ${formatSimTime(view.window, round)}`;
      else {
        const span = part.a1 - part.a0;
        const f = span > 0 ? Math.min(1, Math.max(0, (a - part.a0) / span)) : 0;
        const t = part.seg.start + f * (Math.min(part.seg.end, view.window) - part.seg.start);
        const who = part.seg.kind === 'switch' ? '上下文切换' : part.seg.kind === 'idle' ? 'CPU 空闲' : `${part.seg.pid ?? ''} 在运行`;
        text = `t = ${formatSimTime(t, round)} · ${who}`;
      }
      if (text !== c.lastText) {
        el.textContent = text;
        c.lastText = text;
      }
    }
  });

  return (
    <group>
      <mesh geometry={dial.geom}>
        <meshBasicMaterial vertexColors toneMapped={false} side={THREE.DoubleSide} />
      </mesh>
      {/* glossy hub and printed minute ticks */}
      <mesh position={[0, 0, 0.005]}>
        <circleGeometry args={[R_IN - 0.02, 64]} />
        <meshPhysicalMaterial color={COLORS.oxide} metalness={0.6} roughness={0.22} clearcoat={1} clearcoatRoughness={0.1} />
      </mesh>
      <mesh geometry={ticks} position={[0, 0, 0.012]}>
        <meshBasicMaterial color={glowColor(COLORS.ink2, 0.9)} toneMapped={false} />
      </mesh>
      {detailed ? (
        <>
          <group ref={drive} position={[0, 0, 0.014]}>
            <Gear radius={0.468} teeth={18} color={COLORS.gold} />
          </group>
          <group ref={follower} position={[0.78, 0, 0.014]}>
            <Gear radius={0.312} teeth={12} color={COLORS.ink2} />
          </group>
        </>
      ) : null}
      {/* hour hand: one full turn every twelve laps, like a real clock */}
      <group ref={hourHand} position={[0, 0, 0.075]}>
        <mesh position={[0, 0.5, 0]}>
          <boxGeometry args={[0.13, 1.0, 0.05]} />
          <meshPhysicalMaterial color={COLORS.ink2} metalness={0.9} roughness={0.25} clearcoat={1} />
        </mesh>
      </group>
      {/* second hand: one lap = the dial window of simulated time */}
      <group ref={hand} position={[0, 0, 0.13]}>
        <mesh position={[0, (R_OUT - 0.1) / 2 - 0.2, 0]}>
          <boxGeometry args={[0.05, R_OUT + 0.3, 0.035]} />
          <meshPhysicalMaterial color={COLORS.ink} metalness={0.85} roughness={0.2} clearcoat={1} emissive={COLORS.ink} emissiveIntensity={0.25} />
        </mesh>
        <mesh position={[0, R_OUT + 0.02, 0.02]} rotation={[0, 0, Math.PI / 4]}>
          <boxGeometry args={[0.16, 0.16, 0.05]} />
          <meshBasicMaterial ref={tipMat} color={glowColor(COLORS.ink, 2.2)} toneMapped={false} />
        </mesh>
        <mesh position={[0, -0.42, 0]}>
          <cylinderGeometry args={[0.11, 0.11, 0.05, 20]} />
          <meshPhysicalMaterial color={COLORS.ink2} metalness={0.9} roughness={0.25} clearcoat={1} />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.17, 0.17, 0.08, 24]} />
          <meshPhysicalMaterial color={COLORS.ink} metalness={0.9} roughness={0.2} clearcoat={1} />
        </mesh>
      </group>
    </group>
  );
}

/** The glass utilisation gauge. On a pass it drains, sweeps up to its reading and glows. */
function Meter({ value, show, target, tick, passed }: { value: number; show: boolean; target: number | null; tick: unknown; passed: boolean }) {
  const fill = useRef<THREE.Mesh>(null);
  const fillMat = useRef<THREE.MeshBasicMaterial>(null);
  const halo = useRef<THREE.MeshBasicMaterial>(null);
  const cap = useRef<THREE.Mesh>(null);
  const ok = target === null || value >= target - 1e-12;
  const base = useMemo(() => new THREE.Color(ok ? COLORS.green : COLORS.coral), [ok]);
  const sim = useRef({ v: 0, sweep: -1, glow: 0, t: 0 });
  const [arrived, setArrived] = useState(0);
  const { shadows } = useFxFlags();

  useEffect(() => {
    if (!passed) return;
    sim.current.sweep = stageBridge.motionReduced() ? 1.8 : 0;
    sim.current.v = 0;
  }, [passed]);

  useFrame((_, dt) => {
    const s = sim.current;
    const reduced = stageBridge.motionReduced();
    const goal = show ? value : 0;
    s.t += dt;
    if (passed && s.sweep >= 0 && s.sweep < 1.8) {
      s.sweep = Math.min(1.8, s.sweep + dt);
      const u = s.sweep / 1.8;
      s.v = goal * (1 - (1 - u) ** 3);
      if (s.sweep >= 1.8) setArrived((n) => n + 1);
    } else {
      s.v = reduced ? goal : s.v + (goal - s.v) * (1 - Math.exp(-dt * 3));
    }
    const glowGoal = passed && s.sweep >= 1.8 ? 1 : 0;
    s.glow = reduced ? glowGoal : s.glow + (glowGoal - s.glow) * (1 - Math.exp(-dt * 4));
    const breathe = reduced ? 1 : 0.85 + 0.15 * Math.sin(s.t * 2.4);
    const h = Math.max(0.001, s.v * TUBE_H);
    const m = fill.current;
    if (m) {
      m.scale.y = h;
      m.position.y = h / 2 + 0.3;
    }
    if (fillMat.current) fillMat.current.color.copy(base).multiplyScalar(1.4 + 1.3 * s.glow * breathe);
    if (halo.current) halo.current.opacity = 0.32 * s.glow * breathe;
    if (cap.current) {
      cap.current.position.y = h + 0.31;
      cap.current.scale.setScalar(1 + 0.35 * s.glow * breathe);
      cap.current.visible = h > 0.01;
    }
  });

  return (
    <group position={[TUBE_X, 0, DIAL[2]]}>
      {/* glass tube with gauge ticks */}
      <mesh position={[0, TUBE_H / 2 + 0.3, 0]}>
        <cylinderGeometry args={[0.5, 0.5, TUBE_H, 40, 1, true]} />
        <meshPhysicalMaterial color={COLORS.ink2} transparent opacity={0.3} roughness={0.1} metalness={0} clearcoat={1} clearcoatRoughness={0.05} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
      {[0.25, 0.5, 0.75, 1].map((f) => (
        <mesh key={f} position={[0, f * TUBE_H + 0.3, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.5, f === 1 || f === 0.5 ? 0.64 : 0.58, 40]} />
          <meshBasicMaterial color={glowColor(COLORS.ink3, 1)} toneMapped={false} side={THREE.DoubleSide} />
        </mesh>
      ))}
      <mesh position={[0, TUBE_H + 0.32, 0]}>
        <torusGeometry args={[0.5, 0.06, 12, 40]} />
        <meshPhysicalMaterial color={COLORS.ink2} metalness={0.9} roughness={0.25} clearcoat={1} />
      </mesh>
      <mesh ref={fill} castShadow={shadows}>
        <cylinderGeometry args={[0.42, 0.42, 1, 32]} />
        <meshBasicMaterial ref={fillMat} color={glowColor(ok ? COLORS.green : COLORS.coral, 1.4)} toneMapped={false} />
      </mesh>
      {/* liquid surface and pass-time halo */}
      <mesh ref={cap} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
        <ringGeometry args={[0.2, 0.5, 32]} />
        <meshBasicMaterial color={glowColor(COLORS.ink, 1.6)} toneMapped={false} transparent opacity={0.8} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
      <mesh position={[0, TUBE_H / 2 + 0.3, 0]}>
        <cylinderGeometry args={[0.66, 0.66, TUBE_H + 0.2, 32, 1, true]} />
        <meshBasicMaterial ref={halo} color={glowColor(ok ? COLORS.green : COLORS.coral, 1.6)} toneMapped={false} transparent opacity={0} depthWrite={false} blending={THREE.AdditiveBlending} side={THREE.DoubleSide} />
      </mesh>
      {target !== null ? (
        <mesh position={[0, target * TUBE_H + 0.3, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.52, 0.72, 32]} />
          <meshBasicMaterial color={glowColor(COLORS.gold, 2)} toneMapped={false} side={THREE.DoubleSide} />
        </mesh>
      ) : null}
      <ChipBlock position={[0, 0.15, 0]} size={[1.4, 0.3, 1.4]} color={COLORS.world.os} glow={0.3} />
      <PulseRing position={[0, 0.32, 0]} color={ok ? COLORS.green : COLORS.coral} radius={0.9} trigger={tick} />
      <PulseRing position={[0, value * TUBE_H + 0.32, 0]} color={COLORS.green} radius={1.1} trigger={arrived} />
      <Burst position={[0, value * TUBE_H + 0.4, 0]} color={COLORS.green} trigger={arrived} count={36} speed={3} size={0.07} />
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

/** Round 4's quantum, set right on the stage: two keys either side of the reading. */
function QuantumKeys({ quantum, shown, active, dispatch }: { quantum: number; shown: boolean; active: boolean; dispatch: (a: O03Action) => void }) {
  const set = (q: number) => {
    if (q < TUNE.min || q > TUNE.max) return;
    sfx('tick', { pitch: 0.8 + (q / TUNE.max) * 0.6 });
    dispatch({ type: 'setQuantum', quantum: q });
  };
  const y = 0.22;
  const z = 1.25;
  const x0 = TUBE_X - 0.1;
  // Mounted from the start (no shader compile mid-level); only shown in the tuning round.
  return (
    <group visible={shown}>
      <ChipBlock position={[x0 - 1.05, y, z]} size={[0.7, 0.3, 0.6]} color={COLORS.world.os} glow={quantum > TUNE.min ? 0.55 : 0.1} onClick={active && quantum > TUNE.min ? () => set(quantum - TUNE.step) : undefined} />
      <ChipBlock position={[x0 + 1.05, y, z]} size={[0.7, 0.3, 0.6]} color={COLORS.world.os} glow={quantum < TUNE.max ? 0.55 : 0.1} onClick={active && quantum < TUNE.max ? () => set(quantum + TUNE.step) : undefined} />
      {shown ? (
        <>
          <Label position={[x0 - 1.05, y + 0.42, z]} tone="accent">
            −
          </Label>
          <Label position={[x0 + 1.05, y + 0.42, z]} tone="accent">
            +
          </Label>
          <Label position={[x0, y + 0.1, z]} tone="gold">
            时间片 {quantum} ms
          </Label>
        </>
      ) : null}
    </group>
  );
}

function QuantumDial({ quantum, dispatch, active }: { quantum: number; dispatch: (action: O03Action) => void; active: boolean }) {
  const start = useBenchDrag(active);
  const arc = Math.PI * 0.8;
  const angle = ((quantum - TUNE.min) / (TUNE.max - TUNE.min) * 2 - 1) * arc;
  const radius = R_OUT + 0.38;
  return <group position-z={0.22} onPointerDown={e => {
    let last = quantum;
    start(e, {
      plane: new THREE.Plane(new THREE.Vector3(0,0,1), -DIAL[2] - 0.22),
      move(p) {
        const angle = Math.atan2(p.x - DIAL[0], p.y - DIAL[1]);
        const f = THREE.MathUtils.clamp((angle / arc + 1) / 2, 0, 1);
        const q = TUNE.min + Math.round(f * (TUNE.max - TUNE.min) / TUNE.step) * TUNE.step;
        if (q === last) return;
        last = q;
        sfx('tick', { pitch: 0.8 + f * 0.6 });
        dispatch({type:'setQuantum',quantum:q});
      },
      finish(commit) { if (!commit && last !== quantum) dispatch({type:'setQuantum',quantum}); },
    });
  }}>
    <Arc from={-arc} to={arc} inner={radius - 0.14} outer={radius + 0.14} color={COLORS.ink3} strength={0.48} />
    <Arc from={-arc} to={angle} inner={radius - 0.1} outer={radius + 0.1} color={COLORS.green} />
    <mesh position={[radius * Math.sin(angle),radius * Math.cos(angle),0]}>
      <sphereGeometry args={[0.23,18,14]} />
      <meshStandardMaterial color={COLORS.gold} metalness={0.7} roughness={0.21} emissive={COLORS.gold} emissiveIntensity={0.43}/>
    </mesh>
    <Label position={[0, radius + 0.42,0]} size="sm" tone="gold">拖动外环 · {quantum} ms</Label>
  </group>;
}

export function ClockTowerScene({ state, dispatch, phase, grade, autoPlaying }: LevelViewProps<O03State, O03Action>) {
  const view = viewOf(state);
  const ids = useMemo(() => view.sim.procs.map((p) => p.id), [view.sim]);
  const pidIndex = useMemo(() => (pid: string | null) => Math.max(0, ids.indexOf(pid ?? '')), [ids]);
  const show = revealed(state, state.round);
  const passed = phase === 'result' && grade?.passed === true;
  const firstSwitch = layout(view.sim.segments, view.window).find((p) => p.seg.kind === 'switch');
  const tipAngle = firstSwitch ? (firstSwitch.a0 + firstSwitch.a1) / 2 : 0;
  const shares = {
    run: view.sim.segments.filter((g) => g.kind === 'run' && g.start < view.window).reduce((a, g) => a + Math.min(g.end, view.window) - g.start, 0),
    sw: view.sim.segments.filter((g) => g.kind === 'switch' && g.start < view.window).reduce((a, g) => a + Math.min(g.end, view.window) - g.start, 0),
  };
  const unit = state.round === 3 ? 'ms' : 'µs';
  const chips = useRef<(THREE.Group | null)[]>([]);
  const readout = useRef<HTMLSpanElement | null>(null);
  const { shadows } = useFxFlags();
  const bezelR = R_OUT + (view.io ? 1.0 : 0.35);

  // Camera follows the question: the dial for the first three rounds, dial + gauge for the
  // tuning round, and the gauge when the level is passed. Only on a change, never per frame.
  const lastRound = useRef(state.round);
  useEffect(() => {
    if (lastRound.current === state.round) return;
    lastRound.current = state.round;
    const cam = useStageCamera.getState();
    if (state.round === 3) cam.focusPoint([1.4, 2.8, -0.6], 19.5);
    else cam.focusPoint([0.2, 2.9, -1.2], state.round === 2 ? 22 : 19);
  }, [state.round]);
  useEffect(() => {
    if (passed) useStageCamera.getState().focusPoint([TUBE_X - 1.8, 3.4, DIAL[2] + 0.6], 17);
  }, [passed]);

  return (
    <group>
      <DieFloor size={40} color={COLORS.world.os} />
      {/* Tie rods continue down to the process sockets. */}
      {[-1, 1].map((side) => (
        <group key={side} position={[DIAL[0] + side * 3.26, 0, DIAL[2] - 0.1]}>
          <mesh position-y={4}>
            <cylinderGeometry args={[0.13, 0.13, 8, shadows ? 24 : 10]} />
            <meshStandardMaterial color={COLORS.ink2} roughness={0.23} metalness={0.86} />
          </mesh>
          {[0.16, 1.4, 7.82].map((y) => (
            <mesh key={y} position-y={y}>
              <cylinderGeometry args={[0.22, 0.22, 0.28, 8]} />
              <meshStandardMaterial color={COLORS.gold} roughness={0.34} metalness={0.8} />
            </mesh>
          ))}
        </group>
      ))}
      {/* tower */}
      <ChipBlock position={[DIAL[0], 4, DIAL[2] - 0.55]} size={[6.6, 8, 0.7]} color={COLORS.world.os} glow={0} />
      <mesh position={[DIAL[0], 8.12, DIAL[2] - 0.58]} castShadow={shadows}>
        <boxGeometry args={[6.95, 0.26, 0.86]} />
        <meshPhysicalMaterial color={COLORS.oxide2} emissive={COLORS.world.os} emissiveIntensity={0.03} metalness={0.6} roughness={0.3} clearcoat={1} clearcoatRoughness={0.2} />
      </mesh>
      <group position={DIAL as unknown as [number, number, number]}>
        <mesh position={[0, 0, -0.02]}>
          <circleGeometry args={[bezelR, 64]} />
          <meshBasicMaterial color={COLORS.wafer} />
        </mesh>
        {/* polished bezel */}
        <mesh>
          <torusGeometry args={[bezelR, 0.09, 16, 96]} />
          <meshPhysicalMaterial color={COLORS.ink3} metalness={0.95} roughness={0.22} clearcoat={1} clearcoatRoughness={0.08} emissive={COLORS.world.os} emissiveIntensity={0.06} />
        </mesh>
        {state.round === 3 && <QuantumDial active={!autoPlaying && phase === 'play'} quantum={state.quantum} dispatch={dispatch} />}
        <Clockwork view={view} round={state.round} ids={ids} pidIndex={pidIndex} chips={chips} readout={readout} />
        {view.io ? <IoRings io={view.sim.io} window={view.window} ids={ids} /> : null}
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
        <Label position={[0, -0.72, 0.15]} size="sm">
          <span className="mono" ref={(el) => {
            readout.current = el;
          }} />
        </Label>
      </group>

      {/* processes at the foot of the tower; the one the hand is serving rises */}
      {ids.map((id, i) => {
        const x = DIAL[0] + (i - (ids.length - 1) / 2) * 1.35;
        return (
          <group key={id} position={[x, 0, 1.1]}>
            <mesh position-y={0.04}>
              <cylinderGeometry args={[0.64, 0.69, 0.08, 12]} />
              <meshStandardMaterial color={COLORS.ink3} metalness={0.85} roughness={0.25} />
            </mesh>
            <mesh position-y={0.17}>
              <cylinderGeometry args={[0.18, 0.22, 0.3, 12]} />
              <meshStandardMaterial color={COLORS.ink} metalness={0.86} roughness={0.23} />
            </mesh>
            <group ref={(g) => {
                chips.current[i] = g;
              }}>
              <ChipBlock position={[0, 0.2, 0]} size={[1, 0.4, 0.8]} color={procColor(i)} glow={0.5} />
              <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <ringGeometry args={[0.62, 0.78, 40]} />
                <meshBasicMaterial color={glowColor(procColor(i), 2.2)} toneMapped={false} transparent opacity={0} depthWrite={false} blending={THREE.AdditiveBlending} side={THREE.DoubleSide} />
              </mesh>
              <Label position={[0, 0.75, 0]} size="sm">
                <span className="mono">{id}</span>
              </Label>
            </group>
          </group>
        );
      })}

      <QuantumKeys quantum={state.quantum} shown={state.round === 3} active={state.round === 3 && !autoPlaying && phase === 'play'} dispatch={dispatch} />
      <Meter value={view.sim.utilisation} show={show} target={state.round === 3 ? TUNE.targetU : null} tick={`${state.round}-${state.quantum}-${show}`} passed={passed} />
    </group>
  );
}
