import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { rng } from '../three/textures.ts';
import type { V3 } from '../three/primitives.tsx';
import type { ActId } from './acts.ts';
import { useFx } from '../three/fxStore.ts';
import { buildShape, WORLD_SHAPES, type ShapeId } from './shapes.ts';

// Only the two position buffers change while the swarm morphs. Reuse the
// sampling pattern when returning to the chip at the same quality.
const patterns = new Map<number, { seeds: Float32Array; rand: Float32Array; indices: Uint16Array }>();
function samplingPattern(count: number) {
  const hit = patterns.get(count);
  if (hit) return hit;
  const seeds = new Float32Array(count);
  const rand = new Float32Array(count * 3);
  const r = rng(count + 5);
  for (let i = 0; i < count; i += 1) {
    seeds[i] = r();
    rand.set([r(), r(), r()], i * 3);
  }
  // A lower draw range must sample the whole emblem, including its last stroke.
  const indices = Uint16Array.from({ length: count }, (_, i) => i);
  for (let i = count - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }
  const pattern = { seeds, rand, indices };
  patterns.set(count, pattern);
  return pattern;
}

const VERT = /* glsl */ `
attribute vec3 aTo;
attribute float aSeed;
attribute vec3 aRand;
uniform float uMorph, uTime, uTurb, uFlight, uSize, uPx, uPour, uBright, uFromSeed, uToSeed;
uniform vec3 uColorA, uColorB, uPourCenter, uPourSize;
varying vec3 vColor;
varying float vAlpha;

vec3 swirl(vec3 p, float t, float s) {
  return vec3(
    sin(p.y * 0.7 + t * 0.6 + s * 6.2831) + sin(p.z * 0.31 - t * 0.21),
    sin(p.z * 0.6 + t * 0.5 + s * 4.0) + sin(p.x * 0.27 + t * 0.17),
    sin(p.x * 0.8 + t * 0.7 + s * 5.0) + sin(p.y * 0.33 - t * 0.19)
  ) * 0.5;
}

void main() {
  // each particle leaves a little later than the one before (seeded), so shapes dissolve and
  // re-form as a wave instead of all at once
  float m = clamp((uMorph - aSeed * 0.4) / 0.6, 0.0, 1.0);
  m = m * m * (3.0 - 2.0 * m);
  vec3 p = mix(position, aTo, m);
  vec3 n = swirl(p * 0.45, uTime, aSeed);
  float flight = sin(m * 3.14159);
  p += n * (0.05 + uTurb * 0.35 + uFlight * (0.4 + aSeed) * flight * 2.2);
  // pour: the swarm drains into a world block when it is opened
  vec3 box = uPourCenter + (aRand - 0.5) * uPourSize;
  float pour = smoothstep(aSeed * 0.35, aSeed * 0.35 + 0.65, uPour);
  p = mix(p, box, pour);

  // while packed into the single seed bit, almost every particle would blend onto the same few
  // pixels (a fill-rate stall on tiled GPUs): only a handful draw until the swarm spreads out
  bool packed = (uFromSeed > 0.5 && m < 0.4) || (uToSeed > 0.5 && m > 0.6);
  if (packed && aSeed > 0.02) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    vColor = vec3(0.0);
    vAlpha = 0.0;
    return;
  }
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float twinkle = 0.6 + 0.4 * sin(uTime * (1.5 + aSeed * 3.0) + aSeed * 50.0);
  gl_PointSize = min(uSize * uPx * (0.55 + aSeed * 0.9) * (1.0 + flight * 0.5) * (30.0 / -mv.z), 9.0 * uPx);
  vec3 base = mix(uColorA, uColorB, m);
  vec3 hot = vec3(1.0, 0.97, 0.9);
  vColor = mix(base, hot, step(0.965, aSeed) * 0.8) * twinkle * uBright;
  vAlpha = (0.55 + 0.45 * twinkle) * (1.0 - pour * 0.3);
}`;

const FRAG = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float r = dot(d, d);
  if (r > 0.25) discard;
  float a = exp(-r * 14.0);
  gl_FragColor = vec4(vColor * a * vAlpha, 1.0);
}`;

export interface SwarmProps {
  readonly shape: ShapeId;
  readonly color: string;
  readonly count: number;
  readonly act: ActId;
  /** Drain into this world-space box (the opened world block). */
  readonly pour?: { readonly center: V3; readonly size: V3 } | null;
  /** Fast morph (the player pointed at a world). */
  readonly fast?: boolean;
  /** Reduced motion: no swirl, instant shape changes. */
  readonly still?: boolean;
  readonly position?: V3;
  readonly rotation?: V3;
  readonly scale?: number;
}

const ACT_FX: Record<ActId, { turb: number; bright: number; size: number }> = {
  power: { turb: 0.25, bright: 1, size: 1 },
  flood: { turb: 0.85, bright: 1.15, size: 1 },
  layers: { turb: 0.2, bright: 0.9, size: 0.95 },
  micro: { turb: 0.05, bright: 0.35, size: 0.75 },
  seal: { turb: 0.38, bright: 0.65, size: 0.85 },
  night: { turb: 1.5, bright: 0.5, size: 0.75 },
};

/**
 * The electron swarm: one point cloud on the GPU that flows between emblems. Two attribute sets
 * (where each particle is coming from / going to) and a morph clock; on every retarget the
 * current blend is baked back into "from" on the CPU so a new shape can interrupt a morph
 * without a jump.
 */
export function Swarm({
  shape,
  color,
  count,
  act,
  pour = null,
  fast = false,
  still = false,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  scale = 1,
}: SwarmProps) {
  const tier = useFx((s) => s.level);
  useEffect(() => {
    const queue: ShapeId[] = ['cloud', ...WORLD_SHAPES];
    let timer = 0;
    const prepare = () => {
      const next = queue.shift();
      if (next) buildShape(next, count);
      if (queue.length) timer = window.setTimeout(prepare, 100);
    };
    timer = window.setTimeout(prepare, 60);
    return () => clearTimeout(timer);
  }, [count]);
  const group = useRef<THREE.Group>(null);
  const { geom, mat, from, to, seeds } = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const from = new Float32Array(buildShape('seed', count));
    const to = new Float32Array(from);
    const { seeds, rand, indices } = samplingPattern(count);
    g.setIndex(new THREE.BufferAttribute(indices, 1));
    g.setAttribute('position', new THREE.BufferAttribute(from, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aTo', new THREE.BufferAttribute(to, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    g.setAttribute('aRand', new THREE.BufferAttribute(rand, 3));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 30);
    const m = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      uniforms: {
        uMorph: { value: 1 },
        uTime: { value: 0 },
        uTurb: { value: 0.3 },
        uFlight: { value: 0 },
        uSize: { value: 2.4 },
        uPx: { value: 1 },
        uPour: { value: 0 },
        uBright: { value: 1 },
        uFromSeed: { value: 1 },
        uToSeed: { value: 1 },
        uColorA: { value: new THREE.Color('#ffffff') },
        uColorB: { value: new THREE.Color('#ffffff') },
        uPourCenter: { value: new THREE.Vector3() },
        uPourSize: { value: new THREE.Vector3(1, 1, 1) },
      },
    });
    return { geom: g, mat: m, from, to, seeds };
  }, [count]);
  useEffect(
    () => () => {
      geom.dispose();
      mat.dispose();
    },
    [geom, mat]
  );

  const st = useRef({ morph: 1, shape: 'seed' as ShapeId, duration: 2.4, flight: 0, pour: 0 });

  /* retarget: bake the current blend into `from`, load the new shape into `to` */
  useEffect(() => {
    const s = st.current;
    if (s.shape === shape) return;
    const u = mat.uniforms;
    const k = s.morph;
    for (let i = 0; i < count; i += 1) {
      let m = Math.min(1, Math.max(0, (k - seeds[i] * 0.4) / 0.6));
      m = m * m * (3 - 2 * m);
      const j = i * 3;
      from[j] += (to[j] - from[j]) * m;
      from[j + 1] += (to[j + 1] - from[j + 1]) * m;
      from[j + 2] += (to[j + 2] - from[j + 2]) * m;
    }
    // "from" is still the seed only if the previous morph out of it had not started yet
    mat.uniforms.uFromSeed.value = s.shape === 'seed' || (mat.uniforms.uFromSeed.value > 0.5 && k < 0.5) ? 1 : 0;
    mat.uniforms.uToSeed.value = shape === 'seed' ? 1 : 0;
    to.set(buildShape(shape, count));
    geom.attributes.position.needsUpdate = true;
    geom.attributes.aTo.needsUpdate = true;
    (u.uColorA.value as THREE.Color).lerp(u.uColorB.value as THREE.Color, Math.min(1, k));
    s.morph = still ? 1 : 0;
    s.shape = shape;
    s.duration = s.shape === 'cloud' && k >= 1 ? 1.1 : fast ? 1.2 : 2.6;
  }, [shape, count, fast, still, geom, mat, from, to, seeds]);

  useEffect(() => {
    (mat.uniforms.uColorB.value as THREE.Color).set(color);
  }, [color, mat]);

  const local = useMemo(() => new THREE.Vector3(), []);
  useFrame((state, dt) => {
    const s = st.current;
    const u = mat.uniforms;
    const fx = ACT_FX[act];
    geom.setDrawRange(0, Math.floor(count * (tier < 2 ? 0.55 : 1)));
    s.morph = still ? 1 : Math.min(1, s.morph + dt / s.duration);
    // flight energy rises while a morph is under way and settles when it lands
    const target = s.morph < 1 ? 1 : 0;
    s.flight += (target - s.flight) * Math.min(1, dt * (target ? 3 : 1.2));
    s.pour += ((pour ? 1 : 0) - s.pour) * Math.min(1, dt * (pour ? 16 : 4));
    if (pour && group.current) {
      local.set(...pour.center);
      group.current.worldToLocal(local);
      (u.uPourCenter.value as THREE.Vector3).copy(local);
      (u.uPourSize.value as THREE.Vector3).set(pour.size[0] / scale, pour.size[1] / scale, pour.size[2] / scale);
    }
    u.uMorph.value = s.morph;
    u.uTime.value += still ? 0 : dt;
    u.uTurb.value += ((still ? 0 : fx.turb) - u.uTurb.value) * Math.min(1, dt * 0.8);
    // dense swarms overlap more under additive blending: keep the total light roughly constant
    const density = Math.min(1, Math.sqrt(20_000 / count)) * 0.29;
    u.uBright.value += (fx.bright * density - u.uBright.value) * Math.min(1, dt * 0.8);
    u.uFlight.value = still ? 0 : s.flight;
    u.uPour.value = s.pour;
    u.uSize.value = 1.45 * fx.size;
    u.uPx.value = state.gl.getPixelRatio();
  });

  return (
    <group ref={group} position={[...position]} rotation={[...rotation]} scale={scale}>
      <points geometry={geom} material={mat} frustumCulled={false} renderOrder={5} />
    </group>
  );
}
