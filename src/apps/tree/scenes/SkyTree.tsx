import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../platform/audio/sfx.ts';
import { stageBridge } from '../../../platform/three/stageBridge.ts';
import { isWin, SEEN, UNIT, type Tree } from '../engine/search.ts';
import { DRAWN } from '../engine/exam.ts';
import { LINE_SECONDS } from './layout.ts';
import { nearest, pathTo, type Planted } from './chart.ts';

/** Room for the largest tree the worker ever sends. */
const MOST = DRAWN;

const COMMON = /* glsl */ `
attribute vec3 from; attribute vec3 to; attribute vec3 times; attribute vec4 what;
uniform float t; uniform float line; uniform float deep; uniform float pixel; uniform float dpr; uniform float fade; uniform float still; uniform float dense;
varying vec3 tone; varying float light; varying float chosen;
vec3 colour(float s) {
  vec3 machine = vec3(0.13, 0.52, 1.0), you = vec3(1.0, 0.43, 0.07), even = vec3(0.30, 0.36, 0.54);
  float k = clamp(abs(s) * 1.25, 0.0, 1.0);
  return mix(even, s > 0.0 ? machine : you, pow(k, 0.55));
}
float falling() { return times.z >= 0.0 ? max(0.0, t - times.z) : 0.0; }
vec3 drop(vec3 p, float f) {
  // a loose branch leans away from the dome and falls
  return vec3(p.x * (1.0 - 0.02 * f), p.y - 2.6 * f * f - 0.5 * f, p.z * (1.0 - 0.02 * f));
}
void paint(float f) {
  float ply = what.y, mark = what.z;
  float lit = times.y >= 0.0 ? smoothstep(times.y - 0.02, times.y + 0.10, t) : 0.0;
  float flash = lit * (1.0 - smoothstep(times.y + 0.05, times.y + 0.75, t));
  tone = mix(vec3(0.20, 0.27, 0.44), colour(what.x), lit);
  tone = mix(tone, vec3(1.0), flash * 0.75);
  if (f > 0.0) tone = mix(vec3(1.0, 0.34, 0.24), vec3(0.30, 0.22, 0.30), smoothstep(0.0, 0.8, f));
  light = mix(0.34, 0.62 + 0.38 * abs(what.x), lit) + flash * 0.9;
  light *= 1.0 - smoothstep(0.25, 1.9, f);
  chosen = 0.0;
  if (mark > 0.5 && mark < 1.5) chosen = smoothstep(deep * (1.0 - line) - 0.6, deep * (1.0 - line) + 0.4, ply) * step(0.001, line);
  if (mark > 1.5) chosen = 1.0;
  tone = mix(tone, mark > 1.5 ? vec3(0.62, 1.0, 0.92) : vec3(1.0, 0.80, 0.36), chosen);
  light = mix(light * fade, mix(0.55, 1.7, smoothstep(0.35, 1.0, fade)), chosen);
}`;

const nodeVertex = /* glsl */ `${COMMON}
varying vec2 spot; varying float star; varying float soft;
void main() {
  float grown = smoothstep(0.0, 1.0, clamp((t - times.x) / 0.38, 0.0, 1.0)), f = falling();
  paint(f);
  vec3 p = drop(mix(from, to, grown), f);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  float ply = what.y;
  float size = ply < 0.5 ? 0.62 : ply < 1.5 ? 0.46 : ply < 2.5 ? 0.24 : ply < 3.5 ? 0.17 : 0.125;
  size *= (times.y < 0.0 ? 0.62 : 1.0) * (1.0 + 0.55 * chosen + 0.30 * abs(what.x));
  float twinkle = 1.0 + still * 0.10 * sin(t * (1.4 + what.w * 2.2) + what.w * 40.0);
  light *= twinkle;
  // thousands of haloes on top of each other would only be white
  soft = ply < 1.5 || chosen > 0.5 ? 1.0 : dense;
  star = ply < 1.5 || chosen > 0.5 ? 1.0 : 0.0;
  // never thinner than the eye can see
  float unit = projectionMatrix[1][1] * pixel / -mv.z;
  size = max(size, 1.3 * dpr / unit) * step(0.001, t - times.x) * 1.9;
  spot = position.xy * 2.0;
  mv.xy += position.xy * size;
  gl_Position = projectionMatrix * mv;
}`;
const nodeFragment = /* glsl */ `
varying vec3 tone; varying float light; varying float chosen; varying vec2 spot; varying float star; varying float soft;
void main() {
  float r = length(spot);
  float core = 1.0 - smoothstep(0.34, 0.50, r);
  float halo = pow(max(0.0, 1.0 - r), 2.6) * 0.55;
  float ray = star * max(0.0, 1.0 - r) * (exp(-abs(spot.x) * 26.0) + exp(-abs(spot.y) * 26.0)) * 0.55;
  float a = (core * mix(0.12, 1.0, pow(soft, 0.6)) + halo * soft + ray) * light;
  if (a < 0.004) discard;
  // the light is weighed after the conversion: without post-processing thousands of faint stars would add up to white
  gl_FragColor = vec4(linearToOutputTexel(vec4(mix(tone, vec3(1.0), core * 0.22), 1.0)).rgb * a, 1.0);
}`;
const edgeVertex = /* glsl */ `${COMMON}
varying float across; varying float along;
void main() {
  float grown = smoothstep(0.0, 1.0, clamp((t - times.x) / 0.38, 0.0, 1.0)), f = falling();
  paint(f);
  vec3 a = drop(from, f), b = drop(mix(from, to, max(grown, 0.001)), f);
  vec4 ca = projectionMatrix * modelViewMatrix * vec4(a, 1.0), cb = projectionMatrix * modelViewMatrix * vec4(b, 1.0);
  vec4 c = mix(ca, cb, position.y);
  float aspect = projectionMatrix[1][1] / projectionMatrix[0][0];
  vec2 d = cb.xy / cb.w - ca.xy / ca.w;
  d.x *= aspect;
  vec2 n = normalize(vec2(-d.y, d.x) + 1e-6);
  n.x /= aspect;
  float ply = what.y;
  float wide = mix(ply < 1.5 ? 2.3 : ply < 2.5 ? 1.7 : 1.35, 5.0, chosen);
  // where branches are packed closest the lines step back behind the stars
  light *= mix(ply < 1.5 ? 0.62 : ply < 2.5 ? 0.42 : ply < 3.5 ? 0.24 : 0.16, 1.0, chosen) * mix(dense, 1.0, max(chosen, ply < 1.5 ? 1.0 : 0.0));
  // the beam from the rack belongs to the tree that is being looked at
  if (ply < 0.5) light *= smoothstep(0.4, 1.0, fade);
  c.xy += n * position.x * wide * dpr * c.w / pixel;
  across = position.x;
  along = position.y;
  gl_Position = t < times.x ? vec4(2.0, 2.0, 2.0, 1.0) : c;
}`;
const edgeFragment = /* glsl */ `
varying vec3 tone; varying float light; varying float across; varying float along;
void main() {
  float a = (1.0 - smoothstep(0.35, 1.0, abs(across))) * light;
  gl_FragColor = vec4(linearToOutputTexel(vec4(tone, 1.0)).rgb * a, 1.0);
}`;

function make() {
  const uniforms = { t: { value: 0 }, line: { value: 0 }, deep: { value: 1 }, pixel: { value: 420 }, dpr: { value: 1 }, fade: { value: 1 }, still: { value: 1 }, dense: { value: 1 } };
  const look = { uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending } as const;
  const from = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 3), 3);
  const to = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 3), 3);
  const times = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 3), 3);
  const what = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  const quad = (w: number) => {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(w ? [-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0] : [-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    for (const [name, a] of [['from', from], ['to', to], ['times', times], ['what', what]] as const) g.setAttribute(name, a);
    g.instanceCount = 0;
    return g;
  };
  return {
    uniforms, from, to, times, what,
    nodes: quad(0),
    edges: quad(1),
    node: new THREE.ShaderMaterial({ ...look, vertexShader: nodeVertex, fragmentShader: nodeFragment }),
    edge: new THREE.ShaderMaterial({ ...look, vertexShader: edgeVertex, fragmentShader: edgeFragment, side: THREE.DoubleSide }),
  };
}

export interface SkyTreeProps {
  readonly tree: Tree | null;
  readonly planted: Planted | null;
  /** Positions on the best line, root first. */
  readonly line: readonly number[];
  readonly picked?: number | null;
  /** Seconds since this tree began to grow. Whoever owns the clock moves it. */
  readonly clock: RefObject<number>;
  readonly seconds: number;
  /** Dimmed while another tree is being thought up. */
  readonly dim?: boolean;
  readonly root: readonly [number, number, number] | null;
  /** How many times less sky than usual this tree has to itself. */
  readonly crowd?: number;
}

/** One search, drawn with every position it looked at: two draw calls, all motion in the shaders. */
export function SkyTree({ tree, planted, line, picked = null, clock, seconds, dim = false, root, crowd = 1 }: SkyTreeProps) {
  const p = useMemo(make, []);
  useEffect(() => () => (p.nodes.dispose(), p.edges.dispose(), p.node.dispose(), p.edge.dispose()), [p]);
  useLayoutEffect(() => {
    const n = Math.min(planted?.count ?? 0, MOST);
    p.nodes.instanceCount = p.edges.instanceCount = n;
    if (!planted || !tree) return;
    const from = p.from.array as Float32Array, what = p.what.array as Float32Array;
    (p.to.array as Float32Array).set(planted.at.subarray(0, n * 3));
    (p.times.array as Float32Array).set(planted.times.subarray(0, n * 3));
    from.set(root ?? planted.at.subarray(0, 3), 0);
    for (let i = 0; i < n; i += 1) {
      if (i) for (let k = 0; k < 3; k += 1) from[i * 3 + k] = planted.at[tree.parent[i] * 3 + k];
      const s = tree.score[i];
      what[i * 4] = isWin(s) ? Math.sign(s) : s / UNIT;
      what[i * 4 + 1] = tree.ply[i];
      what[i * 4 + 2] = 0;
      what[i * 4 + 3] = (i * 0.61803) % 1;
    }
    p.uniforms.dense.value = Math.min(1, (900 / (n * crowd)) ** 0.5);
    p.uniforms.deep.value = Math.max(1, line.length - 1);
    for (const a of [p.from, p.to, p.times, p.what]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, n * a.itemSize);
      a.needsUpdate = true;
    }
  }, [p, tree, planted, root, line, crowd]);
  useLayoutEffect(() => {
    if (!tree || !planted) return;
    const what = p.what.array as Float32Array, n = Math.min(planted.count, MOST);
    for (let i = 0; i < n; i += 1) what[i * 4 + 2] = 0;
    for (const i of line) if (i < n) what[i * 4 + 2] = 1;
    if (picked !== null) for (const i of [0, ...pathTo(tree, picked)]) if (i < n) what[i * 4 + 2] = 2;
    p.what.clearUpdateRanges();
    p.what.needsUpdate = true;
  }, [p, tree, planted, line, picked]);
  useFrame(({ gl }, dt) => {
    const u = p.uniforms, t = clock.current ?? 0;
    u.t.value = t;
    u.line.value = Math.min(1, Math.max(0, (t - seconds) / LINE_SECONDS));
    u.pixel.value = gl.domElement.height / 2;
    u.dpr.value = gl.getPixelRatio();
    u.still.value = stageBridge.motionReduced() ? 0 : 1;
    u.fade.value += ((dim ? 0.3 : 1) - u.fade.value) * Math.min(1, dt * 5);
  });
  if (!planted) return null;
  return (
    <group>
      <mesh geometry={p.edges} material={p.edge} frustumCulled={false} renderOrder={3} raycast={() => undefined} />
      <mesh geometry={p.nodes} material={p.node} frustumCulled={false} renderOrder={4} raycast={() => undefined} />
    </group>
  );
}

/** A ring round the position under the pointer, and the hand that picks it. */
export function usePicking({ tree, planted, live, onPick }: { tree: Tree | null; planted: Planted | null; live: boolean; onPick: (id: number) => void }) {
  const ring = useRef<THREE.Group>(null), over = useRef(-1), local = useMemo(() => new THREE.Vector3(), []);
  const find = (e: ThreeEvent<PointerEvent | MouseEvent>) => {
    if (!live || !tree || !planted || !ring.current) return -1;
    ring.current.parent!.worldToLocal(local.copy(e.point));
    return nearest(planted, tree, local.x, local.y, local.z, 1.1);
  };
  const show = (id: number) => {
    const g = ring.current;
    if (!g || id === over.current) return;
    over.current = id;
    g.visible = id >= 0;
    document.body.style.cursor = id >= 0 ? 'pointer' : '';
    if (id < 0 || !planted) return;
    g.position.fromArray(planted.at, id * 3).multiplyScalar(0.995);
    g.lookAt(g.parent!.localToWorld(local.set(0, 2, 0)));
    g.scale.setScalar(tree!.ply[id] <= 1 ? 1.5 : 1);
    sfx('hover');
  };
  useEffect(() => {
    if (!live) show(-1);
    return () => {
      document.body.style.cursor = '';
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, tree]);
  const handlers = {
    onPointerMove: (e: ThreeEvent<PointerEvent>) => show(find(e)),
    onPointerOut: () => show(-1),
    onClick: (e: ThreeEvent<MouseEvent>) => {
      if (e.delta > 6) return;
      const id = find(e);
      if (id < 0 || tree?.state[id] !== SEEN) return;
      e.stopPropagation();
      sfx('signal', { gain: 0.8 });
      onPick(id);
    },
  };
  const mark = (
    <group ref={ring} visible={false}>
      <mesh raycast={() => undefined} renderOrder={5}>
        <ringGeometry args={[0.36, 0.44, 40]} />
        <meshBasicMaterial color="#d8fff6" transparent depthWrite={false} toneMapped={false} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
  return { handlers, mark };
}
