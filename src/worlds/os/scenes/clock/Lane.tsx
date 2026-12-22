import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef, type MutableRefObject } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { useHot, useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import { Painting, codeFont } from '../../../../platform/three/kit/Painting.tsx';
import { Label } from '../../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { useBenchDrag } from '../../../../platform/three/useBenchDrag.ts';
import type { SimResult } from '../../engine/scheduler.ts';
import { BAD_LIGHT, OK_LIGHT, taskTint } from '../parts.tsx';
import { beadsOf, sleevesOf } from './clockMath.ts';
import { Shaft } from './gears.tsx';
import { LANES, LANE_W, LANE_X, PLATE_X } from './layout.ts';

const TAU = Math.PI * 2;
const HEX = 0.5;
/** Turned so that one flat of the sleeve looks at the viewer. */
const FLAT = -0.24;
const APOTHEM = HEX * Math.cos(Math.PI / 6);

const sleeves = new Map<string, THREE.BufferGeometry>();
/** A six-sided collar along +x from 0 to `length`, one flat facing +z. */
function sleeveGeometry(length: number): THREE.BufferGeometry {
  const key = length.toFixed(3);
  let g = sleeves.get(key);
  if (g) return g;
  const shape = new THREE.Shape();
  for (let i = 0; i < 6; i += 1) shape[i ? 'lineTo' : 'moveTo'](Math.cos((i * TAU) / 6) * (HEX - 0.03), Math.sin((i * TAU) / 6) * (HEX - 0.03));
  shape.closePath();
  g = new THREE.ExtrudeGeometry(shape, { depth: length - 0.07, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 });
  g.translate(0, 0, 0.035);
  // the hexagon has corners on ±x and flats on ±y; after these two the axis runs along x and a flat looks at +z
  g.rotateZ(Math.PI / 2);
  g.rotateY(Math.PI / 2);
  sleeves.set(key, g);
  return g;
}

const ball = new THREE.SphereGeometry(0.115, 20, 14);
const beadMaterial = new THREE.MeshPhysicalMaterial({ roughness: 0.25, clearcoat: 1, metalness: 0 });
const WIRES = [0.74, 1.01, 1.28] as const;

function Beads({ sim, scale, time, hue, focus }: { sim: SimResult; scale: number; time: MutableRefObject<number>; hue: (pid: string) => number; focus: number | null }) {
  const beads = useMemo(() => beadsOf(sim), [sim]);
  const ref = useRef<THREE.InstancedMesh>(null);
  const last = useRef<readonly [number, number | null]>([-1, null]);
  const m = useMemo(() => new THREE.Matrix4(), []);
  useLayoutEffect(() => {
    const c = new THREE.Color();
    beads.forEach((b, i) => ref.current!.setColorAt(i, c.set(taskTint(hue(b.pid)))));
    if (ref.current!.instanceColor) ref.current!.instanceColor.needsUpdate = true;
    last.current = [-1, null];
  }, [beads, hue]);
  useFrame(() => {
    const t = time.current;
    if (last.current[0] === t && last.current[1] === focus) return;
    last.current = [t, focus];
    beads.forEach((b, i) => {
      const k = Math.min(1, Math.max(0, (t - b.t) * 1.6));
      const s = Math.max(0.0001, k * (focus === null ? 1 : focus === b.t ? 1.45 : 0.82));
      m.makeScale(s, s, s).setPosition((b.t + 0.5) * scale, WIRES[b.row] + 0.5 * (1 - k) ** 2, 0);
      ref.current!.setMatrixAt(i, m);
    });
    ref.current!.instanceMatrix.needsUpdate = true;
  });
  return <instancedMesh key={beads.length} ref={ref} args={[ball, beadMaterial, beads.length]} castShadow frustumCulled={false} />;
}

export interface LaneProps {
  readonly index: number;
  readonly title: string;
  readonly rule: string;
  readonly sim: SimResult;
  readonly time: MutableRefObject<number>;
  readonly hue: (pid: string) => number;
  readonly turning: boolean;
  readonly chosen: boolean;
  /** null until the race is over. */
  readonly verdict: 'best' | 'other' | null;
  readonly inspect: { readonly time: number; readonly text: string } | null;
  readonly pickable: boolean;
  readonly scrubbable: boolean;
  readonly onPick: () => void;
  readonly onInspect: (time: number) => void;
}

/** One policy as a shaft. Each piece of work is wound on as a sleeve; each unit of waiting hangs a bead over it. */
export function Lane({ index, title, rule, sim, time, hue, turning, chosen, verdict, inspect, pickable, scrubbable, onPick, onInspect }: LaneProps) {
  const { y, z } = LANES[index];
  const scale = LANE_W / sim.makespan;
  const list = useMemo(() => sleevesOf(sim), [sim]);
  const spun = useRef<number[]>([]);
  const refs = useRef<(THREE.Group | null)[]>([]);
  const head = useRef<THREE.Group>(null);
  const bar = useRef<THREE.Mesh>(null);
  const root = useRef<THREE.Group>(null);
  const start = useBenchDrag(scrubbable);
  const { hot, handlers } = useHot(scrubbable, 'ew-resize');
  const goal = useSpring(inspect ? inspect.time + 0.5 : sim.makespan, 160, 22);
  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.05);
    const t = time.current;
    const still = stageBridge.motionReduced();
    const at = t < sim.makespan || !inspect ? t : goal.current;
    head.current!.position.x = Math.min(sim.makespan, at) * scale;
    list.forEach((s, i) => {
      const g = refs.current[i];
      if (!g) return;
      const k = Math.min(1, Math.max(0, (t - s.start) / (s.end - s.start)));
      g.scale.x = Math.max(0.0001, k);
      g.visible = k > 0.001;
      const on = !still && (t < sim.makespan ? t >= s.start && t < s.end : inspect !== null && inspect.time >= s.start && inspect.time < s.end);
      const old = spun.current[i] ?? 0;
      if (on) spun.current[i] = old + dt * 7;
      else {
        // coast on to the next full turn, so the engraved flat ends up in front
        const end = Math.ceil(old / TAU - 1e-4) * TAU;
        spun.current[i] = still ? end : old + (end - old) * (1 - Math.exp(-dt * 7));
      }
      g.rotation.x = FLAT + spun.current[i];
    });
    if (turning && !still) bar.current!.rotation.x += dt * 2.4;
  });
  const down = (e: ThreeEvent<PointerEvent>) => {
    const g = root.current!;
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 0, 1), g.getWorldPosition(new THREE.Vector3()));
    let last = -1;
    start(e, {
      plane,
      move(p) {
        const next = THREE.MathUtils.clamp(Math.floor(g.worldToLocal(p.clone()).x / scale), 0, sim.makespan - 1);
        if (next === last) return;
        last = next;
        sfx('tick', { gain: 0.45, pitch: 0.9 + (next / sim.makespan) * 0.5 });
        onInspect(next);
      },
      finish: () => undefined,
    });
  };
  const step = sim.makespan > 15 ? 3 : 1;
  return (
    <group>
      <Plate index={index} title={title} rule={rule} chosen={chosen} verdict={verdict} live={pickable} onPick={onPick} />
      <group ref={root} position={[LANE_X, y, z]}>
        <mesh ref={bar} rotation={[0, 0, Math.PI / 2]} position={[LANE_W / 2, 0, 0]} material={material('steel')} castShadow>
          <cylinderGeometry args={[0.13, 0.13, LANE_W + 1.3, 8]} />
        </mesh>
        {list.map((s, i) => {
          const w = (s.end - s.start) * scale;
          return (
            <group key={`${s.start}-${s.pid}`} position={[s.start * scale, 0, 0]}>
              <group ref={(g) => void (refs.current[i] = g)}>
                <mesh geometry={sleeveGeometry(w)} material={material('plastic', taskTint(hue(s.pid)))} castShadow receiveShadow />
                <Engraving text={s.pid} mono weight={700} height={0.42} color="#1b1206" position={[w / 2, 0, APOTHEM + 0.006]} />
              </group>
            </group>
          );
        })}
        {WIRES.map((h) => (
          <mesh key={h} material={material('steel')} position={[LANE_W / 2, h, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.012, 0.012, LANE_W + 0.5, 6]} />
          </mesh>
        ))}
        {[-0.25, LANE_W + 0.25].map((x) => (
          <mesh key={x} material={material('brass')} position={[x, 0.95, 0]} castShadow>
            <cylinderGeometry args={[0.04, 0.05, 1.0, 14]} />
          </mesh>
        ))}
        <Beads sim={sim} scale={scale} time={time} hue={hue} focus={inspect && verdict ? inspect.time : null} />
        {/* ruler */}
        <group position={[LANE_W / 2, -0.76, 0.34]} rotation={[-0.24, 0, 0]}>
          <Block mat="ceramic" tint="#cdb98c" size={[LANE_W + 0.7, 0.42, 0.07]} bevel={0.02} />
          <Painting
            width={LANE_W + 0.7}
            height={0.4}
            px={110}
            transparent
            position={[0, 0, 0.04]}
            deps={[sim.makespan]}
            text="0123456789"
            draw={(c, w, h) => {
              const k = w / (LANE_W + 0.7);
              c.fillStyle = '#1b1206';
              c.font = codeFont(h * 0.66, 700);
              c.textAlign = 'center';
              c.textBaseline = 'alphabetic';
              for (let t = 0; t <= sim.makespan; t += 1) {
                const x = (0.35 + t * scale) * k;
                c.fillRect(x - 1, 0, 2, h * (t % step ? 0.12 : 0.2));
                if (t % step === 0) c.fillText(String(t), x, h * 0.86);
              }
            }}
          />
        </group>
        <group ref={head}>
          <mesh material={material('brass', hot ? '#f0c983' : undefined)} rotation={[0, Math.PI / 2, 0]} castShadow>
            <torusGeometry args={[0.6, 0.07, 12, 40]} />
          </mesh>
          <Block mat="brass" size={[0.12, 0.5, 0.12]} position={[0, -0.66, 0.36]} bevel={0.03} />
          <mesh position={[0, -0.52, 0.45]}>
            <sphereGeometry args={[0.07, 16, 12]} />
            <meshBasicMaterial color={inspect ? '#ffd27a' : '#8a744c'} toneMapped={false} />
          </mesh>
          {inspect && verdict ? <Label position={[0, 1.72, 0]} size="sm" tone="gold">{inspect.text}</Label> : null}
        </group>
        <mesh visible={false} position={[LANE_W / 2, 0.2, 0.1]} {...handlers} onPointerDown={scrubbable ? down : undefined}>
          <boxGeometry args={[LANE_W + 0.6, 1.7, 0.9]} />
        </mesh>
      </group>
    </group>
  );
}

function Plate({ index, title, rule, chosen, verdict, live, onPick }: { index: number; title: string; rule: string; chosen: boolean; verdict: 'best' | 'other' | null; live: boolean; onPick: () => void }) {
  const { y, z } = LANES[index];
  const ref = useRef<THREE.Group>(null);
  const { hot, handlers } = useHot(live);
  const out = useSpring(chosen ? 1 : hot ? 0.45 : 0, 230, 17);
  useFrame(() => {
    ref.current!.position.set(PLATE_X + 0.12 * out.current, y + 0.1, z + 0.35 + 0.32 * out.current);
  });
  const lamp = verdict === 'best' ? OK_LIGHT : verdict === 'other' && chosen ? BAD_LIGHT : chosen ? '#ffd27a' : '#40362a';
  return (
    <group ref={ref} rotation={[-0.2, 0.06, 0]} {...handlers} onClick={live ? (e) => (e.stopPropagation(), e.delta < 6 && (sfx('press'), onPick())) : undefined}>
      <Block mat="brass" size={[3.3, 1.22, 0.1]} bevel={0.05} />
      <Block mat="enamel" tint={chosen ? '#23463f' : '#14201f'} size={[3.14, 1.06, 0.1]} position={[0, 0, 0.02]} bevel={0.04} cast={false} />
      <Engraving text={title} height={0.52} weight={700} color="#f3e6c8" position={[0.16, 0.24, 0.08]} />
      <Engraving text={rule} height={0.42} weight={600} color={verdict === 'best' ? '#a6ecbd' : '#d2bf96'} position={[0.02, -0.25, 0.08]} />
      <mesh position={[-1.3, 0.24, 0.08]}>
        <sphereGeometry args={[0.13, 24, 16]} />
        <meshBasicMaterial color={lamp} toneMapped={false} />
      </mesh>
    </group>
  );
}

/** Two iron cheeks that carry the three shafts, leaning away from the viewer like a flight of steps. */
export function Frame() {
  const [a, b] = [LANES[0], LANES[LANES.length - 1]];
  const len = Math.hypot(b.y - a.y, b.z - a.z) + 1.5;
  const tilt = -Math.atan2(a.z - b.z, b.y - a.y);
  return (
    <group>
      {[LANE_X - 0.62, LANE_X + LANE_W + 0.62].map((x) => (
        <group key={x}>
          <Block mat="iron" tint="#39424d" size={[0.24, len, 0.42]} position={[x, (a.y + b.y) / 2, (a.z + b.z) / 2]} rotation={[tilt, 0, 0]} bevel={0.05} />
          <Block mat="iron" tint="#39424d" size={[0.24, a.y - 0.2, 0.42]} position={[x, (a.y - 0.2) / 2, a.z]} />
          <Block mat="iron" tint="#39424d" size={[0.24, b.y - 0.2, 0.42]} position={[x, (b.y - 0.2) / 2, b.z]} />
          <Block mat="iron" tint="#39424d" size={[0.5, 0.18, 5.4]} position={[x, 0.09, (a.z + b.z) / 2]} />
          {LANES.map((l) => (
            <mesh key={l.y} material={material('brass')} position={[x, l.y, l.z]} rotation={[0, 0, Math.PI / 2]} castShadow>
              <cylinderGeometry args={[0.36, 0.36, 0.4, 36]} />
            </mesh>
          ))}
        </group>
      ))}
      {/* bevel shaft that brings the motion of the clock down to the three lanes */}
      <Shaft from={[LANE_X + LANE_W + 1.05, 9.6, -2.6]} to={[LANE_X + LANE_W + 1.05, LANES[2].y, LANES[2].z]} radius={0.08} />
    </group>
  );
}
