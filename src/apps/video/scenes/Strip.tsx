import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type RefObject } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../platform/audio/sfx.ts';
import { useHot, useSpring } from '../../../platform/three/kit/controls.tsx';
import { Block } from '../../../platform/three/kit/displays.tsx';
import { useParts } from '../../../platform/three/kit/useParts.ts';
import { stageBridge } from '../../../platform/three/stageBridge.ts';
import { useBenchDrag } from '../../../platform/three/useBenchDrag.ts';
import { FRAMES } from '../engine/movie.ts';
import { alongSight, BEND, endOf, filmHeight, pictureAt, placeOn, poseAt, STRIP_Y, type Track } from './layout.ts';
import { SHEET_GLSL, type Sheet } from './sheet.ts';

const SEGMENTS = 6;

/** One mesh for the whole film: its vertices are moved by hand, its pictures come from one sheet. */
function film() {
  const n = FRAMES * (SEGMENTS + 1) * 2;
  const g = new THREE.BufferGeometry();
  const position = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const normal = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const along = new THREE.BufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage);
  const uv = new Float32Array(n * 2), cell = new Float32Array(n), index: number[] = [];
  for (let i = 0, v = 0; i < FRAMES; i += 1) for (let k = 0; k <= SEGMENTS; k += 1) for (let side = 0; side < 2; side += 1, v += 1) {
    uv[v * 2] = k / SEGMENTS;
    uv[v * 2 + 1] = side;
    cell[v] = i;
    if (k < SEGMENTS && side === 0) index.push(v, v + 2, v + 1, v + 1, v + 2, v + 3);
  }
  g.setAttribute('position', position);
  g.setAttribute('normal', normal);
  g.setAttribute('along', along);
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('cell', new THREE.BufferAttribute(cell, 1));
  g.setIndex(index);
  const material = new THREE.ShaderMaterial({
    transparent: true,
    side: THREE.DoubleSide,
    uniforms: {
      pictures: { value: null },
      less: { value: null },
      mode: { value: 0 },
      masked: { value: 0 },
      reel: { value: 99 },
      gain: { value: 0.62 },
      lit: { value: new Float32Array(FRAMES).fill(1) },
      red: { value: new Float32Array(FRAMES) },
      here: { value: new Float32Array(FRAMES) },
    },
    vertexShader: `attribute float cell; attribute float along; uniform float lit[${FRAMES}]; uniform float red[${FRAMES}]; uniform float here[${FRAMES}];
      varying vec2 vUv; varying float vAlong; varying vec3 vN; varying vec3 vP; flat varying float vCell; flat varying vec3 vState;
      void main(){ int i = int(cell + 0.5); vUv = uv; vCell = cell; vAlong = along; vState = vec3(lit[i], red[i], here[i]); vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform sampler2D pictures; uniform sampler2D less; uniform float mode; uniform float masked; uniform float reel; uniform float gain;
      varying vec2 vUv; varying float vAlong; varying vec3 vN; varying vec3 vP; flat varying float vCell; flat varying vec3 vState;
      ${SHEET_GLSL}
      float box(vec2 p, vec2 b, float r){ vec2 d = abs(p) - b + r; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - r; }
      void main(){
        if (vAlong > reel) discard;
        vec2 q = vec2(vUv.x - 0.5, (vUv.y - 0.5) * 0.99);
        float aa = fwidth(q.x) * 0.75;
        float hx = (fract(vUv.x * 4.0) - 0.5) * 0.25;
        float hole = box(vec2(hx, abs(q.y) - 0.418), vec2(0.046, 0.043), 0.016);
        if (hole < -aa) discard;
        float frame = box(q, vec2(0.462, 0.3465), 0.03);
        vec2 uv = q / vec2(0.924, 0.693) + 0.5;
        float g = linear(grey(pictures, vCell, uv));
        float other = grey(less, vCell, uv);
        vec3 seen = g * vec3(1.0, 0.95, 0.86);
        vec3 stored = mix(linear(other) * vec3(0.93, 0.98, 1.0), mix(g * vec3(0.10, 0.12, 0.15), g * vec3(0.5, 1.05, 1.1) + vec3(0.0, 0.07, 0.09), smoothstep(0.02, 0.4, other)), masked);
        vec3 light = mix(seen, stored, mode) * gain * vState.x + vec3(0.012, 0.009, 0.006);
        vec3 base = vec3(0.072, 0.034, 0.014) * (0.6 + 0.6 * vState.x);
        vec3 V = normalize(cameraPosition - vP), N = vN * sign(dot(vN, V));
        float sheen = pow(max(dot(reflect(-V, N), normalize(vec3(0.42, 0.55, 0.72))), 0.0), 26.0) * 0.16 + pow(1.0 - max(dot(N, V), 0.0), 3.0) * 0.1;
        float inside = 1.0 - smoothstep(-aa, aa, frame);
        vec3 c = mix(base, light, inside) + sheen * vec3(1.0, 0.93, 0.82) * (1.0 - 0.6 * inside);
        /* the rim of a hole catches light, and so does the picture that is wrong or in the gate */
        c += vec3(0.30, 0.17, 0.08) * (1.0 - smoothstep(0.0, 0.014, hole)) * 0.55;
        float edge = 1.0 - smoothstep(0.006, 0.026, abs(frame + 0.004));
        c = mix(c, vec3(1.0, 0.24, 0.17), edge * vState.y * 0.95);
        c = mix(c, vec3(1.0, 0.74, 0.28), edge * vState.z * 0.9);
        gl_FragColor = vec4(c, mix(0.9, 1.0, inside) * smoothstep(-aa, aa, hole));
        #include <colorspace_fragment>
      }`,
  });
  return { g, material };
}

export interface StripLook {
  /** 0 dark … 1 lit from behind. */
  readonly lit?: (i: number) => number;
  readonly red?: (i: number) => boolean;
  /** Cut out: the picture drops from its place. */
  readonly gone?: (i: number) => boolean;
}
export interface StripProps extends StripLook {
  readonly track: Track;
  /** Pictures off the reel; may be broken while a hand pulls. */
  readonly out: RefObject<number>;
  readonly pictures: Sheet;
  readonly less: Sheet;
  /** 1 shows what is stored. */
  readonly mode: number;
  readonly masked?: boolean;
  readonly gain?: number;
  /** The picture in the gate right now. */
  readonly now: RefObject<number>;
  readonly free?: boolean;
}

/** A strip of film on edge, hanging in a wide arc. Pulled, it runs off the reel at its right end and swings. */
export function Strip({ track, out, pictures, less, mode, masked = false, gain = 0.62, now, free = false, lit, red, gone }: StripProps) {
  const { g, material } = useParts(film);
  const u = material.uniforms;
  u.pictures.value = pictures.map;
  u.less.value = less.map;
  u.masked.value = masked ? 1 : 0;
  u.gain.value = gain;
  const blend = useSpring(mode, 60, 15);
  const s = useRef({ out: -1, swing: 0, time: 0, settled: false });
  const drop = useMemo(() => ({ y: new Float32Array(FRAMES), v: new Float32Array(FRAMES) }), []);
  const looks = useRef<StripLook>({});
  looks.current = { lit, red, gone };
  const h = filmHeight(track);
  useFrame((_, raw) => {
    const dt = Math.min(raw, 1 / 30), calm = stageBridge.motionReduced(), o = s.current, n = out.current;
    const { lit: L, red: R, gone: G } = looks.current;
    u.mode.value = blend.current;
    let falling = false;
    const k = calm ? 1 : 1 - Math.exp(-9 * dt);
    for (let i = 0; i < FRAMES; i += 1) {
      const arr = (name: 'lit' | 'red' | 'here') => u[name].value as Float32Array;
      arr('lit')[i] += ((L ? L(i) : 1) - arr('lit')[i]) * k;
      arr('red')[i] += ((R?.(i) ? 1 : 0) - arr('red')[i]) * k;
      arr('here')[i] = i === now.current ? 1 : arr('here')[i] * (1 - k);
      const goal = G?.(i) ? 1 : 0;
      if (drop.y[i] !== goal) {
        falling = true;
        if (calm) drop.y[i] = goal;
        else {
          // out: it falls; back: it is lifted into its place
          drop.v[i] = goal ? drop.v[i] + 2.4 * dt : (goal - drop.y[i]) * 7;
          drop.y[i] += drop.v[i] * dt;
          if (goal ? drop.y[i] >= 1 : drop.y[i] < 0.004) (drop.y[i] = goal), (drop.v[i] = 0);
        }
      }
    }
    const pulled = Math.abs(n - o.out);
    if (free && !calm && o.out >= 0) o.swing = Math.min(0.5, o.swing + pulled * 0.09) * Math.exp(-1.5 * dt);
    if (pulled < 1e-4 && o.swing < 2e-3 && !falling && o.settled) return;
    o.settled = o.swing < 2e-3;
    o.out = n;
    o.time += dt;
    const end = endOf(track), start = end - n * track.pitch, length = Math.max(0.01, end - start);
    u.reel.value = free ? end : 99;
    const p = g.attributes.position.array as Float32Array, nn = g.attributes.normal.array as Float32Array, a = g.attributes.along.array as Float32Array;
    let v = 0;
    for (let i = 0; i < FRAMES; i += 1) {
      const mid = start + (i + 0.5) * track.pitch, d = drop.y[i], there = i < track.length;
      for (let j = 0; j <= SEGMENTS; j += 1) {
        const at = there ? mid + (j / SEGMENTS - 0.5) * track.pitch : 999, pose = poseAt(Math.min(at, end + 0.4));
        const t = THREE.MathUtils.clamp((at - start) / length, 0, 1), belly = 4 * t * (1 - t);
        const wave = free ? o.swing * belly * Math.sin(at * 1.15 - o.time * 9) : 0, slope = free ? o.swing * belly * Math.cos(at * 1.15 - o.time * 9) * 1.15 : 0;
        const sag = free ? -belly * 0.13 * (length / (2 * end)) : 0;
        const yaw = pose.yaw + slope, nx = Math.sin(yaw), nz = Math.cos(yaw);
        for (let side = 0; side < 2; side += 1, v += 1) {
          const y = (side - 0.5) * h, x = (j / SEGMENTS - 0.5) * track.pitch;
          // a piece that was cut out tips over while it falls
          const tilt = d * 1.7, dx = d ? x * Math.cos(tilt) - y * Math.sin(tilt) - x : 0, dy = d ? x * Math.sin(tilt) + y * Math.cos(tilt) - y : 0;
          p[v * 3] = pose.x + dx;
          p[v * 3 + 1] = STRIP_Y + y + sag + wave * 0.16 + dy - d * 6.2;
          p[v * 3 + 2] = pose.z + wave + d * 0.7;
          nn[v * 3] = nx;
          nn[v * 3 + 1] = 0;
          nn[v * 3 + 2] = nz;
          a[v] = at;
        }
      }
    }
    g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = g.attributes.along.needsUpdate = true;
  });
  return <mesh geometry={g} material={material} frustumCulled={false} renderOrder={3} raycast={() => undefined} />;
}

function band(track: Track) {
  const end = endOf(track), h = filmHeight(track), at: number[] = [], index: number[] = [];
  for (let i = 0; i <= 24; i += 1) {
    const p = poseAt(-end + (i / 24) * end * 2);
    at.push(p.x, STRIP_Y - h / 2, p.z, p.x, STRIP_Y + h / 2, p.z);
    if (i < 24) index.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setIndex(index);
  return g;
}
const facing = new THREE.Vector3(0, 0, 1);
/** Turns a pointer over the scene into a place on the arc of this table. */
export function useSight() {
  const { camera } = useThree();
  const at = useMemo(() => new THREE.Vector3(), []);
  return (root: THREE.Object3D, p: THREE.Vector3) => {
    const eye = root.worldToLocal(at.copy(camera.position)), q = root.worldToLocal(p.clone());
    return { s: alongSight(eye, q), y: q.y };
  };
}
export const sightPlane = (root: THREE.Object3D) => new THREE.Plane().setFromNormalAndCoplanarPoint(facing, root.localToWorld(new THREE.Vector3(0, 0, 0.6)));

/** The part of the strip that answers to the hand: a press, and every picture a held pointer crosses. */
export function Band({ track, live, cursor = 'pointer', onPick, onOver }: { track: Track; live: boolean; cursor?: string; onPick: (i: number, first: boolean) => void; onOver?: (i: number | null) => void }) {
  const g = useParts(() => band(track));
  const root = useRef<THREE.Mesh>(null);
  const { handlers } = useHot(live, cursor);
  const start = useBenchDrag(live), sight = useSight();
  const over = useRef<number | null>(null);
  const tell = (i: number | null) => {
    if (over.current !== i) onOver?.((over.current = i));
  };
  useEffect(() => {
    if (!live) tell(null);
  }, [live]);
  const down = (e: ThreeEvent<PointerEvent>) => {
    const mesh = root.current!;
    let last = -1;
    const pick = (s: number) => {
      const i = pictureAt(track, s);
      if (i === last) return;
      const first = last < 0;
      last = i;
      sfx('tick', { gain: 0.45, pan: (i / track.length - 0.5) * 1.2 });
      onPick(i, first);
    };
    pick(alongPoint(mesh, e.point));
    start(e, { plane: sightPlane(mesh), move: (p) => pick(sight(mesh, p).s), finish: () => undefined });
  };
  return (
    <mesh ref={root} geometry={g} visible={false} {...handlers} onPointerDown={live ? down : undefined} onPointerMove={live && onOver ? (e) => tell(pictureAt(track, alongPoint(root.current!, e.point))) : undefined} onPointerLeave={() => tell(null)}>
      <meshBasicMaterial side={THREE.DoubleSide} />
    </mesh>
  );
}
const alongPoint = (root: THREE.Object3D, p: THREE.Vector3) => {
  const q = root.worldToLocal(p.clone());
  return Math.atan2(q.x, BEND - q.z) * BEND;
};

/** The brass window that marks the picture on the screen. It glides from picture to picture. */
export function Gate({ track, now, offset }: { track: Track; now: RefObject<number>; offset?: RefObject<number> }) {
  const g = useRef<THREE.Group>(null);
  const s = useRef<number | null>(null);
  const w = track.pitch * 1.02, h = filmHeight(track) + 0.12, t = 0.07;
  useFrame((_, raw) => {
    const goal = placeOn(track, now.current) + (offset?.current ?? 0) * track.pitch;
    s.current = s.current === null || stageBridge.motionReduced() ? goal : s.current + (goal - s.current) * (1 - Math.exp(-22 * Math.min(raw, 0.05)));
    const p = poseAt(s.current);
    g.current!.position.set(p.x, STRIP_Y, p.z + 0.05);
    g.current!.rotation.y = p.yaw;
  });
  return (
    <group ref={g}>
      {[-1, 1].map((k) => (
        <group key={k}>
          <Block mat="brass" size={[t, h + t * 2, 0.12]} position={[(k * w) / 2, 0, 0]} bevel={0.02} />
          <Block mat="brass" size={[w + t, t, 0.12]} position={[0, (k * (h + t)) / 2, 0]} bevel={0.02} />
        </group>
      ))}
      <Block mat="brass" size={[0.34, 0.16, 0.2]} position={[0, h / 2 + 0.13, 0]} bevel={0.04} />
      <mesh position={[0, h / 2 + 0.13, 0.106]}>
        <circleGeometry args={[0.045, 18]} />
        <meshBasicMaterial color="#ffd27a" toneMapped={false} />
      </mesh>
    </group>
  );
}
