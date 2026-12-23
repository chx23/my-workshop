import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import * as THREE from 'three';
import { APP_BY_ID } from '../apps.ts';
import { sfx } from '../audio/sfx.ts';
import type { UnifiedWorkspace } from '../contracts.ts';
import { Forged, lamp, printed, type Forge } from '../exhibits/forge.tsx';
import { MODELS } from '../exhibits/models.ts';
import type { Wake } from '../exhibits/wake.ts';
import type { Journey } from '../journey.ts';
import { appDone, journeyChapters } from '../journeys.ts';
import { material } from '../three/kit/materials.ts';
import { COLORS } from '../three/primitives.tsx';
import { stageBridge } from '../three/stageBridge.ts';
import type { Ride } from './AtlasRig.tsx';
import { lampOf, nextStation, reached } from './progress.ts';
import { tramAt } from './ride.ts';
import { along, LENGTH, LINE, STATION_BY_ID, STATIONS, TERMINI } from './route.ts';

/** What is under the pointer or the keyboard focus. */
export type Mark = { readonly kind: 'stop' | 'app' | 'console'; readonly id: string } | null;

const GOLD = new THREE.Color('#ffb63a').multiplyScalar(1.45);
const VIOLET = new THREE.Color('#8f6bff').multiplyScalar(1.5);
const COLD = new THREE.Color('#1a2029');
/** Seconds for the current to run from the first station to the player's. */
const RUN = 2.8;

/** One clock for the whole table: the front of the current, where the tram is, and the running pulse. */
export interface Current {
  front: number;
  t: number;
}

function ribbon(): THREE.BufferGeometry {
  const pts = LINE.filter((_, i) => i % 2 === 0);
  const pos: number[] = [], s: number[] = [], idx: number[] = [];
  const side = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  pts.forEach(({ p, s: at }, i) => {
    side.subVectors(pts[Math.min(pts.length - 1, i + 1)].p, pts[Math.max(0, i - 1)].p).cross(up).normalize().multiplyScalar(0.085);
    pos.push(p.x - side.x, p.y + 0.035, p.z - side.z, p.x + side.x, p.y + 0.035, p.z + side.z);
    s.push(at, at);
    if (i) idx.push(i * 2 - 2, i * 2, i * 2 - 1, i * 2 - 1, i * 2, i * 2 + 1);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('along', new THREE.Float32BufferAttribute(s, 1));
  g.setAttribute('tone', new THREE.Float32BufferAttribute(new Float32Array(pos.length), 3));
  g.setIndex(idx);
  return g;
}
const liveMaterial = () =>
  new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { front: { value: 0 }, time: { value: 0 } },
    vertexShader: 'attribute float along; attribute vec3 tone; varying float vS; varying vec3 vC; void main(){ vS = along; vC = tone; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `varying float vS; varying vec3 vC; uniform float front, time;
      void main(){
        float on = 1. - smoothstep(front - .5, front, vS);
        float head = exp(-abs(vS - front) * 1.6) * step(.01, dot(vC, vec3(1.)));
        float run = pow(max(0., sin((vS - time * 5.) * .42)), 14.);
        vec3 c = mix(vec3(.018,.024,.034), vC * (.72 + .75 * run), on * step(.01, dot(vC, vec3(1.))));
        gl_FragColor = vec4(c + vC * head * .9, 1.);
      }`,
  });

/** The conductor between the rails: gold where the player has been, violet where a demonstration went. */
function Conductor({ records, current }: { records: UnifiedWorkspace['completions']; current: RefObject<Current> }) {
  const geometry = useMemo(ribbon, []);
  const live = useMemo(liveMaterial, []);
  useEffect(() => () => (geometry.dispose(), live.dispose()), [geometry, live]);
  useLayoutEffect(() => {
    const at = geometry.getAttribute('along'), tone = geometry.getAttribute('tone') as THREE.BufferAttribute;
    const parts = journeyChapters.map((c, i) => {
      const from = i ? STATIONS[i - 1].s : 0;
      const seen = c.stepIds.some((id) => records[id] && records[id].origin !== 'user');
      return { from, to: from + (STATIONS[i].s - from) * reached(c, records), color: seen ? VIOLET : GOLD };
    });
    for (let v = 0; v < at.count; v += 1) {
      const s = at.getX(v);
      const part = parts.find((p) => s >= p.from && s < p.to);
      if (part) tone.setXYZ(v, part.color.r, part.color.g, part.color.b);
      else tone.setXYZ(v, 0, 0, 0);
    }
    tone.needsUpdate = true;
  }, [geometry, records]);
  useFrame(() => {
    live.uniforms.front.value = current.current!.front;
    live.uniforms.time.value = current.current!.t;
  });
  return <mesh geometry={geometry} material={live} raycast={() => undefined} />;
}

const ringShape = new THREE.TorusGeometry(0.43, 0.052, 8, 44).rotateX(Math.PI / 2);
const headLit = new THREE.MeshBasicMaterial({ toneMapped: false });
const ringMat = new THREE.MeshBasicMaterial({ toneMapped: false });

/** Twenty-five posts in five draws. A pointed-at post comes up out of its pedestal. */
function Posts({ records, mark, current, lift, onMark, onOpen }: {
  records: UnifiedWorkspace['completions'];
  mark: Mark;
  current: RefObject<Current>;
  /** Leg whose stations all rise a little, while its name is pointed at. */
  lift: number | null;
  onMark: (m: Mark) => void;
  onOpen: (id: string, e: ThreeEvent<MouseEvent>) => void;
}) {
  const refs = { cap: useRef<THREE.InstancedMesh>(null), stem: useRef<THREE.InstancedMesh>(null), ring: useRef<THREE.InstancedMesh>(null), dome: useRef<THREE.InstancedMesh>(null), glow: useRef<THREE.InstancedMesh>(null) };
  const rise = useRef(new Float32Array(STATIONS.length));
  const shown = useRef('');
  const tools = useMemo(() => ({ m: new THREE.Matrix4(), c: new THREE.Color(), next: nextStation(records).id, lamps: journeyChapters.map((c) => lampOf(c, records)), accents: journeyChapters.map((c) => new THREE.Color(COLORS.world[c.world])) }), [records]);
  useEffect(() => {
    shown.current = '';
  }, [tools]);
  useFrame((_, raw) => {
    const { m, c } = tools;
    const still = stageBridge.motionReduced();
    const { front, t } = current.current!;
    let moving = false;
    STATIONS.forEach((s, i) => {
      const goal = mark?.kind === 'stop' && mark.id === s.id ? 1 : lift === s.leg ? 0.36 : 0;
      const was = rise.current[i];
      rise.current[i] = still ? goal : was + (goal - was) * (1 - Math.exp(-11 * Math.min(raw, 0.05)));
      if (Math.abs(goal - was) > 1e-3) moving = true;
    });
    // nothing moved and no lamp is due: leave the buffers alone
    const passed = STATIONS.filter((s) => s.s <= front).length;
    const beat = still ? 0 : Math.round((0.5 + 0.5 * Math.sin(t * 3)) * 12);
    const key = `${passed}:${beat}`;
    if (!moving && key === shown.current) return;
    shown.current = key;
    STATIONS.forEach((s, i) => {
      const up = rise.current[i] * 1.05, { x, y, z } = s.at;
      const k = 1 + 0.16 * rise.current[i];
      refs.cap.current!.setMatrixAt(i, m.makeScale(k, 1, k).setPosition(x, y + 0.02 + up, z));
      refs.stem.current!.setMatrixAt(i, m.makeScale(1, up + 0.02, 1).setPosition(x, y + up / 2, z));
      refs.ring.current!.setMatrixAt(i, m.makeScale(k, 1, k).setPosition(x, y + 0.09 + up, z));
      refs.dome.current!.setMatrixAt(i, m.makeScale(k, k, k).setPosition(x, y + 0.08 + up, z));
      const lit = tools.lamps[i] !== 'dark' && s.s <= front + 0.01;
      const next = s.id === tools.next && tools.lamps[i] === 'dark';
      const size = lit || next ? k * 1.03 : 0;
      refs.glow.current!.setMatrixAt(i, m.makeScale(size, size, size).setPosition(x, y + 0.08 + up, z));
      c.copy(tools.lamps[i] === 'seen' ? VIOLET : GOLD);
      if (next) c.multiplyScalar(0.16 + 0.42 * (still ? 1 : beat / 12));
      refs.glow.current!.setColorAt(i, c);
      refs.ring.current!.setColorAt(i, c.copy(tools.accents[i]).multiplyScalar(lit ? 1.15 : 0.62 + 0.5 * rise.current[i]));
    });
    for (const r of Object.values(refs)) r.current!.instanceMatrix.needsUpdate = true;
    refs.glow.current!.instanceColor!.needsUpdate = true;
    refs.ring.current!.instanceColor!.needsUpdate = true;
  });
  const n = STATIONS.length;
  const none = () => undefined;
  return (
    <group>
      <instancedMesh ref={refs.cap} args={[undefined, material('brass'), n]} frustumCulled={false} castShadow receiveShadow raycast={none}><cylinderGeometry args={[0.54, 0.58, 0.1, 40]} /></instancedMesh>
      <instancedMesh ref={refs.stem} args={[undefined, material('steel'), n]} frustumCulled={false} castShadow raycast={none}><cylinderGeometry args={[0.2, 0.2, 1, 20]} /></instancedMesh>
      <instancedMesh ref={refs.ring} args={[ringShape, ringMat, n]} frustumCulled={false} raycast={none}></instancedMesh>
      <instancedMesh ref={refs.dome} args={[undefined, material('plastic', '#4a525e'), n]} frustumCulled={false} castShadow raycast={none}><sphereGeometry args={[0.29, 26, 14, 0, Math.PI * 2, 0, Math.PI / 2]} /></instancedMesh>
      <instancedMesh ref={refs.glow} args={[undefined, headLit, n]} frustumCulled={false} raycast={none}><sphereGeometry args={[0.29, 26, 14, 0, Math.PI * 2, 0, Math.PI / 2]} /></instancedMesh>
      {STATIONS.map((s) => (
        <mesh
          key={s.id}
          visible={false}
          position={[s.at.x, s.at.y + 0.45, s.at.z]}
          onPointerOver={(e) => {
            e.stopPropagation();
            onMark({ kind: 'stop', id: s.id });
            document.body.style.cursor = 'pointer';
            sfx('hover');
          }}
          onPointerOut={(e) => {
            // on a touch screen a lifted finger is not a withdrawn one
            if (e.nativeEvent.pointerType === 'mouse') onMark(null);
            document.body.style.cursor = '';
          }}
          onClick={(e) => {
            if (e.delta > 6) return;
            e.stopPropagation();
            onOpen(s.id, e);
          }}
        >
          <cylinderGeometry args={[0.85, 0.85, 1.6, 12]} />
        </mesh>
      ))}
    </group>
  );
}

function forgeTram(f: Forge) {
  f.block('enamel', [1.0, 0.34, 0.42], [0, 0.3, 0], { r: 0.1 });
  f.block('ceramic', [0.96, 0.12, 0.4], [0, 0.5, 0], { r: 0.05 });
  f.block('blackSteel', [0.82, 0.1, 0.36], [0, 0.1, 0], { r: 0.03 });
  f.block('brass', [1.02, 0.03, 0.44], [0, 0.2, 0], { r: 0.01 });
  for (let i = 0; i < 4; i += 1) for (const s of [-1, 1]) f.block(lamp('#ffdf9c', 1.5), [0.16, 0.13, 0.01], [-0.33 + i * 0.22, 0.38, s * 0.212]);
  f.rod(lamp('#fff2cf', 2.4), 0.05, 0.02, [0.505, 0.27, 0], { rot: [0, 0, Math.PI / 2] });
  f.tube('steel', [[-0.1, 0.56, 0], [0.05, 0.72, 0], [-0.05, 0.84, 0]], 0.014, { steps: 12 });
}
/** The player: a tram waiting one step before the next station, or going wherever the visitor rides. */
function Tram({ goal, current, ride }: { goal: number; current: RefObject<Current>; ride: RefObject<Ride> | null }) {
  const ref = useRef<THREE.Group>(null);
  const s = useRef(-1);
  const [v] = useState(() => ({ at: new THREE.Vector3(), way: new THREE.Vector3(), flat: new THREE.Vector3(1, 0, 0) }));
  useFrame((_, raw) => {
    const front = Math.min(goal, current.current!.front);
    // after the first run it glides to a new goal on its own
    if (ride) s.current = tramAt(ride.current!.s);
    else s.current = s.current < 0 || front < goal - 0.05 ? front : THREE.MathUtils.damp(s.current, goal, 2.4, Math.min(raw, 0.05));
    along(s.current, v.at, v.way);
    ref.current!.position.copy(v.at);
    ref.current!.quaternion.setFromUnitVectors(v.flat, v.way);
  });
  return <group ref={ref}><Forged name="tram" make={forgeTram} /></group>;
}

function forgeMiniConsole(f: Forge) {
  f.block('blackSteel', [9.4, 1.1, 6], [0, 0, 0], { r: 0.4, tint: '#4b586c' });
  f.block('brass', [9.45, 0.1, 6.05], [0, -0.35, 0], { r: 0.04 });
  f.block('blackSteel', [5.0, 0.16, 4.9], [0.1, 0.56, 0], { r: 0.06, tint: '#1a1f28' });
  f.rod('steel', 0.86, 0.12, [-3.6, 0.58, 0.1]);
  f.rod('blackSteel', 0.14, 1.1, [-3.6, 1.1, 0.1]);
  f.ball('enamel', 0.62, [-3.6, 1.75, 0.1]);
  f.rod('ceramic', 0.5, 0.36, [3.7, 0.7, -0.7], { tint: '#f0a03a' });
  f.rod('ceramic', 0.5, 0.36, [3.55, 0.7, 0.75], { tint: '#8fdcd8' });
  for (const s of [-1, 1]) f.block('blackSteel', [0.4, 2.6, 4.6], [s * 3.4, -1.4, -0.4], { r: 0.1 });
}
const PATHS = ['################', '#......#.......#', '#.####.#.#####.#', '#.#....#.#...#.#', '#.#.####.#.#.#.#', '#.#......#.#...#', '#.########.###.#', '#..........#...#', '################'];
let mazeFace: THREE.MeshBasicMaterial | null = null;
function face() {
  return (mazeFace ??= new THREE.MeshBasicMaterial({
    toneMapped: false,
    map: printed(256, 256, (c, w) => {
      c.fillStyle = '#061018';
      c.fillRect(0, 0, w, w);
      const k = w / 16;
      PATHS.forEach((row, y) => [...row].forEach((ch, x) => {
        if (ch !== '.') return;
        c.fillStyle = '#7fe3ec';
        c.fillRect(x * k + 1, (y + 3.5) * k + 1, k - 2, k - 2);
      }));
      c.fillStyle = '#ffc65a';
      c.fillRect(k + 1, 4.5 * k + 1, k - 2, k - 2);
    }),
  }));
}
function MiniConsole() {
  return (
    <group position={[0, 2.9, 0]} rotation={[0.42, 0, 0]}>
      <Forged name="mini-console" make={forgeMiniConsole} />
      <mesh position={[0.1, 0.65, 0]} rotation={[-Math.PI / 2, 0, 0]} material={face()} raycast={() => undefined}><planeGeometry args={[4.7, 4.7]} /></mesh>
    </group>
  );
}

/** The machine at the end of a leg, a quarter of its size in the hall. It works while it is pointed at. */
function End({ id, at, from, done, active, onMark, onOpen }: { id: string; at: readonly [number, number, number]; from: string; done: boolean; active: boolean; onMark: (m: Mark) => void; onOpen: (id: string, e: ThreeEvent<MouseEvent>) => void }) {
  const Model = MODELS[id];
  const wake = useRef<Wake>({ k: 0, t: 1.4, since: 0, live: true });
  const lift = useRef<THREE.Group>(null);
  const spur = useMemo(() => {
    const a = STATION_BY_ID[from].at, b = new THREE.Vector3(...at);
    const way = new THREE.Vector3(b.x - a.x, 0, b.z - a.z).normalize();
    const start = a.clone().addScaledVector(way, 0.6), end = b.clone().addScaledVector(way, -1.2);
    end.y -= 0.12;
    const curve = new THREE.QuadraticBezierCurve3(start, start.clone().lerp(end, 0.5).setY(Math.max(start.y, end.y) + 0.12), end);
    return new THREE.TubeGeometry(curve, 24, 0.045, 8);
  }, [at, from]);
  useEffect(() => () => spur.dispose(), [spur]);
  useFrame((_, raw) => {
    const w = wake.current, dt = Math.min(raw, 0.05), still = stageBridge.motionReduced();
    w.k = still ? Number(active) : w.k + (Number(active) - w.k) * (1 - Math.exp(-4 * dt));
    w.live = active || w.k > 0.01;
    if (w.live && !still) w.t += dt;
    w.since = still ? (active ? 60 : 0) : active ? w.since + dt : w.k < 0.02 ? 0 : w.since;
    lift.current!.position.y = 0.35 * w.k;
    lift.current!.scale.setScalar(0.255 * (1 + 0.2 * w.k));
  });
  return (
    <group>
      <mesh geometry={spur} material={done ? lamp('#ffc24f', 1.6) : material('brass', '#6e5a38')} castShadow raycast={() => undefined} />
      <group position={[at[0], at[1] + 0.03, at[2]]}>
        <group ref={lift} scale={0.255}>{Model ? <Model wake={wake} mini /> : <MiniConsole />}</group>
        <mesh
          visible={false}
          position={[0, 0.8, 0]}
          onPointerOver={(e) => {
            e.stopPropagation();
            onMark({ kind: Model ? 'app' : 'console', id });
            document.body.style.cursor = 'pointer';
            sfx('hover');
          }}
          onPointerOut={(e) => {
            if (e.nativeEvent.pointerType === 'mouse') onMark(null);
            document.body.style.cursor = '';
          }}
          onClick={(e) => {
            if (e.delta > 6) return;
            e.stopPropagation();
            onOpen(id, e);
          }}
        >
          <boxGeometry args={[2.3, 1.9, 2]} />
        </mesh>
      </group>
    </group>
  );
}

export function Track({ ws, journey, mark, lift, current, ride, onMark, onStop, onEnd }: {
  ws: UnifiedWorkspace;
  journey: Journey;
  mark: Mark;
  lift: number | null;
  current: RefObject<Current>;
  /** Set while the visitor rides along. */
  ride: RefObject<Ride> | null;
  onMark: (m: Mark) => void;
  onStop: (id: string, e: ThreeEvent<MouseEvent>) => void;
  onEnd: (id: string, e: ThreeEvent<MouseEvent>) => void;
}) {
  const next = STATION_BY_ID[nextStation(ws.completions).id];
  const all = journeyChapters.every((c) => lampOf(c, ws.completions) !== 'dark');
  const goal = all ? LENGTH : Math.max(0.2, next.s - 1.35);
  useFrame((_, raw) => {
    const c = current.current!;
    if (stageBridge.motionReduced()) {
      c.front = LENGTH;
      return;
    }
    c.t += Math.min(raw, 0.05);
    const k = Math.min(1, c.t / RUN);
    // current runs ahead quickly over long finished stretches, then eases into the player's station
    c.front = k < 1 ? goal * (1 - (1 - k) ** 2.4) : LENGTH;
  }, -1);
  return (
    <group>
      <Conductor records={ws.completions} current={current} />
      <Posts records={ws.completions} mark={mark} current={current} lift={lift} onMark={onMark} onOpen={onStop} />
      <Tram goal={goal} current={current} ride={ride} />
      {TERMINI.map((t) => (
        <End key={t.id} id={t.id} at={t.at} from={t.from} done={Boolean(APP_BY_ID[t.id]) && appDone(journey, t.id)} active={mark !== null && mark.kind !== 'stop' && mark.id === t.id} onMark={onMark} onOpen={onEnd} />
      ))}
    </group>
  );
}
