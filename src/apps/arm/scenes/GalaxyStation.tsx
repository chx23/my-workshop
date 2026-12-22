import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../platform/audio/sfx.ts';
import { Engraving } from '../../../platform/three/kit/Engraving.tsx';
import { PushButton, useHot, useSpring } from '../../../platform/three/kit/controls.tsx';
import { Block } from '../../../platform/three/kit/displays.tsx';
import { material } from '../../../platform/three/kit/materials.ts';
import { stageBridge } from '../../../platform/three/stageBridge.ts';
import { useBenchDrag } from '../../../platform/three/useBenchDrag.ts';
import { galaxy, rank, REACHABLE, search } from '../engine/solver.ts';
import { push } from '../engine/controller.ts';
import { RACE, raceResult, type ArmAction, type ArmState } from '../model.ts';
import { Tag } from './LensStation.tsx';

type Go = (a: ArmAction) => void;
const RADIUS = 5.1;
const SHOW = 5.2;

/**
 * Every arrangement that can be reached from the starting board: 181 440 points, ring by ring.
 * A point sits near the board it was reached from, so the picture is the search tree seen from
 * above. `at` is when each search opened it; −1 when it never did.
 */
function build() {
  const g = galaxy(RACE);
  const kids = new Int32Array(g.count);
  for (let i = 1; i < g.count; i += 1) kids[g.parent[i]] += 1;
  // leaves below each board, from the outer ring inwards
  const leaves = new Float32Array(g.count);
  for (let i = g.count - 1; i >= 0; i -= 1) {
    if (!kids[i]) leaves[i] = 1;
    if (i) leaves[g.parent[i]] += leaves[i];
  }
  const from = new Float32Array(g.count), used = new Float32Array(g.count);
  const position = new Float32Array(g.count * 3);
  const deep = g.depth[g.count - 1];
  const total = leaves[0];
  for (let i = 0; i < g.count; i += 1) {
    if (i) {
      const p = g.parent[i];
      from[i] = from[p] + used[p];
      used[p] += leaves[i];
    }
    const a = ((from[i] + leaves[i] / 2) / total) * Math.PI * 2;
    const wob = Math.sin(i * 78.233) * 43758.5453;
    const j = wob - Math.floor(wob);
    const r = (RADIUS * (g.depth[i] + (j - 0.5) * 0.86 * (i ? 1 : 0))) / deep;
    position[i * 3] = Math.cos(a) * r;
    position[i * 3 + 1] = Math.sin(a) * r;
    position[i * 3 + 2] = (0.42 - (r / RADIUS) ** 2 * 0.42) + (j - 0.5) * 0.12;
  }
  const { blind, guided } = raceResult();
  const at = new Float32Array(g.count * 2).fill(-1);
  for (let i = 0; i < Math.min(blind, g.count); i += 1) at[i * 2] = i / blind;
  const run = search(RACE, 'distance', REACHABLE);
  for (let i = 0; i < run.tree.state.length; i += 1) if (run.tree.opened[i] >= 0) at[g.index[run.tree.state[i]] * 2 + 1] = run.tree.opened[i] / guided;
  // the way home that the guided search really found
  let board: readonly number[] = RACE;
  const spot = () => new THREE.Vector3().fromArray(position, g.index[rank(board)] * 3);
  const path = [spot()];
  for (const cell of run.cells) {
    board = push(board, cell);
    path.push(spot());
  }
  return { position, at, path };
}

const vertex = `
attribute vec2 at;
uniform float t;
uniform float scale;
varying vec3 tone;
varying float glow;
void main() {
  float blind = at.x >= 0.0 ? smoothstep(at.x, at.x + 0.02, t) : 0.0;
  float guided = at.y >= 0.0 ? smoothstep(at.y, at.y + 0.02, t) : 0.0;
  float front = at.x >= 0.0 ? blind * (1.0 - smoothstep(at.x + 0.02, at.x + 0.12, t)) : 0.0;
  tone = mix(vec3(0.10, 0.14, 0.21), vec3(0.05, 0.40, 0.95), blind);
  tone = mix(tone, vec3(0.75, 0.95, 1.0), front * 0.8);
  tone = mix(tone, vec3(1.0, 0.76, 0.20) * 1.5, guided);
  glow = 0.42 + 0.35 * blind + 0.5 * guided;
  vec4 mv = modelViewMatrix * vec4(position + vec3(0.0, 0.0, guided * 0.22), 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = scale * (0.028 + 0.010 * blind + 0.055 * guided) / -mv.z;
}`;
const fragment = `
varying vec3 tone;
varying float glow;
void main() {
  vec2 p = gl_PointCoord - 0.5;
  float a = 1.0 - smoothstep(0.30, 0.5, length(p));
  if (a <= 0.01) discard;
  gl_FragColor = vec4(tone * glow, a);
}`;

function Galaxy({ on }: { on: boolean }) {
  const data = useMemo(build, []);
  const { geometry, sky, route } = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(data.position, 3));
    g.setAttribute('at', new THREE.BufferAttribute(data.at, 2));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), RADIUS + 1);
    const curve = new THREE.CatmullRomCurve3(data.path.map((p) => p.clone().setZ(p.z + 0.3)), false, 'catmullrom', 0.3);
    const sky = new THREE.ShaderMaterial({ uniforms: { t: { value: -0.1 }, scale: { value: 1000 } }, vertexShader: vertex, fragmentShader: fragment, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    return { geometry: g, sky, route: new THREE.TubeGeometry(curve, 160, 0.03, 8) };
  }, [data]);
  useEffect(() => () => (geometry.dispose(), route.dispose(), sky.dispose()), [geometry, route, sky]);
  const clock = useRef(on ? SHOW : 0);
  const disc = useRef<THREE.Group>(null);
  const tube = useRef<THREE.Mesh>(null);
  useFrame(({ gl, camera }, raw) => {
    clock.current = on ? Math.min(SHOW + 1.2, clock.current + (stageBridge.motionReduced() ? 9 : Math.min(raw, 0.05))) : 0;
    sky.uniforms.t.value = on ? Math.min(1.2, (clock.current / SHOW) ** 1.4) : -0.1;
    sky.uniforms.scale.value = gl.domElement.height / (2 * Math.tan(((camera as THREE.PerspectiveCamera).fov * Math.PI) / 360));
    if (!stageBridge.motionReduced()) disc.current!.rotation.z += Math.min(raw, 0.05) * 0.03;
    const u = THREE.MathUtils.clamp((clock.current - SHOW * 0.93) / 1.2, 0, 1);
    tube.current!.visible = u > 0;
    route.setDrawRange(0, Math.floor((route.index!.count * u) / 48) * 48);
  });
  const ends = [data.path[0], data.path[data.path.length - 1]];
  return (
    <group position={[1.9, 4.45, -1.9]} rotation={[-0.72, 0.0, 0]}>
      {/* a dish of dark glass: the points need a night sky behind them */}
      <mesh position={[0, 0, -0.32]} renderOrder={-1}>
        <circleGeometry args={[RADIUS + 0.35, 96]} />
        <meshBasicMaterial color="#04070d" transparent opacity={0.9} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, 0, -0.3]}>
        <ringGeometry args={[RADIUS + 0.33, RADIUS + 0.42, 96]} />
        <meshBasicMaterial color={on ? '#6fc3ea' : '#4c6478'} toneMapped={false} />
      </mesh>
      <group ref={disc}>
        <points geometry={geometry} material={sky} />
        <mesh ref={tube} geometry={route} visible={false}>
          <meshBasicMaterial color="#fff1c4" toneMapped={false} />
        </mesh>
        {ends.map((p, i) => (
          <mesh key={i} position={[p.x, p.y, p.z + 0.3]}>
            <sphereGeometry args={[0.13, 20, 16]} />
            <meshBasicMaterial color={i ? '#7ff0b2' : '#ffffff'} toneMapped={false} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

const RULE = { w: 11.0, z: 2.95 } as const;
const MAX = Math.log10(REACHABLE);
const rulerX = (n: number) => ((Math.log10(Math.max(1, n)) / MAX) - 0.5) * (RULE.w - 0.9);
const TICKS: readonly [number, string][] = [[1, '1'], [10, '10'], [100, '100'], [1000, '1,000'], [10_000, '1 万'], [100_000, '10 万']];

function Flag({ kind, value, real, live, dispatch }: { kind: 'blind' | 'guided'; value: number; real: number | null; live: boolean; dispatch: Go }) {
  const front = kind === 'guided';
  const tint = front ? '#e8ac2e' : '#2f8fc4';
  const ref = useRef<THREE.Group>(null);
  const x = useSpring(rulerX(value), 220, 24);
  const drop = useSpring(real === null ? 1 : 0, 90, 12);
  const truth = useRef<THREE.Group>(null);
  const { hot, handlers } = useHot(live, 'ew-resize');
  const start = useBenchDrag(live);
  useFrame(() => {
    ref.current!.position.x = x.current;
    if (truth.current) truth.current.position.y = 0.36 + drop.current * 2;
  });
  const z = front ? 0.62 : -0.62;
  const grab = (e: ThreeEvent<PointerEvent>) => {
    let last = value;
    const g = ref.current!.parent!;
    start(e, {
      plane: new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.5),
      move(p) {
        const q = g.worldToLocal(p.clone());
        const v = 10 ** (THREE.MathUtils.clamp(q.x / (RULE.w - 0.9) + 0.5, 0, 1) * MAX);
        const two = 10 ** Math.floor(Math.log10(v));
        const next = Math.min(REACHABLE, Math.round(v / two) * two);
        if (next !== last) {
          sfx('tick', { gain: 0.5 });
          dispatch({ type: 'guess', what: kind, value: (last = next) });
        }
      },
      finish: () => undefined,
    });
  };
  const text = value.toLocaleString('en-US');
  return (
    <>
      <group ref={ref} position={[0, 0.36, z]} {...handlers} onPointerDown={grab}>
        <mesh material={material('enamel', hot ? '#f4f7fa' : tint)} castShadow position={[0, 0.02, -z * 0.42]} rotation={[front ? -Math.PI / 2 : Math.PI / 2, 0, 0]}>
          <coneGeometry args={[0.16, 0.42, 4]} />
        </mesh>
        <group position={[0, 0.12, front ? 0.2 : -0.12]} rotation={[-0.72, 0, 0]}>
          <Block mat="enamel" tint={tint} size={[2.35, 0.46, 0.1]} bevel={0.05} />
          <Engraving text={`${front ? '数距离' : '盲搜'}我猜 ${text}`} height={0.28} weight={700} color={front ? '#1d1405' : '#f2f8fc'} position={[0, 0, 0.055]} />
        </group>
      </group>
      {real !== null ? (
        <group ref={truth} position={[rulerX(real), 0.36, 0]}>
          <Block mat="enamel" tint={tint} size={[0.09, 0.5, 1.0]} bevel={0.03} />
          <mesh position={[0, 0.55, 0]} material={material('steel')}>
            <boxGeometry args={[0.05, 0.9, 0.05]} />
          </mesh>
          <group position={[0, 1.16, 0]} rotation={[-0.5, 0, 0]}>
            <Block mat="blackSteel" size={[2.0, 0.52, 0.08]} bevel={0.05} />
            <Engraving glow text={real.toLocaleString('en-US')} height={0.4} weight={700} color={front ? '#ffce4d' : '#7cc9f2'} position={[0, 0.01, 0.05]} />
          </group>
        </group>
      ) : null}
    </>
  );
}

function Board({ digits, title }: { digits: readonly number[]; title: string }) {
  return (
    <group rotation={[-0.62, 0.16, 0]}>
      <Block mat="blackSteel" size={[2.0, 2.0, 0.14]} position={[0, 0, -0.08]} bevel={0.06} />
      {digits.map((d, i) =>
        d ? (
          <group key={i} position={[((i % 3) - 1) * 0.61, (1 - Math.floor(i / 3)) * 0.61, 0.05]}>
            <Block mat="paper" tint="#cfc6b2" size={[0.56, 0.56, 0.12]} bevel={0.05} />
            <Engraving text={String(d)} height={0.46} weight={700} color="#152038" position={[0, 0, 0.066]} />
          </group>
        ) : null
      )}
      <group position={[0, 1.2, -0.08]}>
        <Block mat="rubber" tint="#0d1218" size={[2.0, 0.4, 0.1]} bevel={0.04} />
        <Engraving text={title} height={0.3} color="#eef3f7" position={[0, 0, 0.055]} />
      </group>
    </group>
  );
}

export function GalaxyStation({ state, dispatch, live }: { state: ArmState; dispatch: Go; live: boolean }) {
  const open = state.shown.search;
  const real = open ? raceResult() : null;
  return (
    <group>
      <Galaxy on={open} />
      {/* the projector the picture rises from */}
      <mesh material={material('blackSteel')} position={[1.9, 0.12, -0.4]} castShadow receiveShadow>
        <cylinderGeometry args={[1.0, 1.2, 0.24, 48]} />
      </mesh>
      <mesh position={[1.9, 0.26, -0.4]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.5, 0.82, 48]} />
        <meshBasicMaterial color={open ? '#8fdcff' : '#3c5a70'} toneMapped={false} />
      </mesh>
      <group position={[-5.3, 1.0, 0.4]}>
        <Board digits={RACE} title="从这一盘开始" />
      </group>
      <group position={[1.4, 0, RULE.z]}>
        <Block mat="aluminium" size={[RULE.w, 0.3, 0.86]} position={[0, 0.15, 0]} bevel={0.05} />
        {TICKS.map(([n, label]) => (
          <group key={n} position={[rulerX(n), 0.306, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <mesh position={[0, 0.27, 0]}>
              <planeGeometry args={[0.035, 0.26]} />
              <meshBasicMaterial color="#1a222b" />
            </mesh>
            <Engraving text={label} height={0.36} weight={700} color="#10161d" position={[0, -0.05, 0]} />
          </group>
        ))}
        <Engraving text="翻看过的局面" height={0.3} color="#10161d" position={[-RULE.w / 2 + 1.1, 0.306, 0.28]} rotation={[-Math.PI / 2, 0, 0]} />
        <Flag kind="blind" value={state.guess.blind} real={real?.blind ?? null} live={live && !open} dispatch={dispatch} />
        <Flag kind="guided" value={state.guess.guided} real={real?.guided ?? null} live={live && !open} dispatch={dispatch} />
      </group>
      <PushButton position={[-5.75, 0, 2.9]} radius={0.52} color="#f5a63b" lit={!open} disabled={!live || open} onPress={() => dispatch({ type: 'reveal' })}>
        <Tag text={open ? '搜完了' : '开搜'} z={0.98} w={1.1} />
      </PushButton>
    </group>
  );
}
