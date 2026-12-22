import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { blockGeometry } from '../../../platform/three/kit/displays.tsx';
import { material, type MaterialName } from '../../../platform/three/kit/materials.ts';
import { useParts } from '../../../platform/three/kit/useParts.ts';
import { stageBridge } from '../../../platform/three/stageBridge.ts';
import { randomOf } from '../engine/random.ts';
import { DOME, STATIONS } from './layout.ts';

const TAU = Math.PI * 2;

/**
 * The inside of the dome: aluminium panels with fine seams, washed by the projector with a night
 * just after dusk. Not outer space: one sees that this sky is a room.
 */
function sky() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    fog: false,
    vertexShader: 'varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
      varying vec3 p;
      float hash(vec3 v){ v = fract(v * 0.3183099 + 0.1); v *= 17.0; return fract(v.x * v.y * v.z * (v.x + v.y + v.z)); }
      float noise(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
                   mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z); }
      void main(){
        vec3 d = normalize(p);
        float h = clamp(d.y, 0.0, 1.0);
        vec3 zenith = vec3(0.0055, 0.0100, 0.0360), middle = vec3(0.0110, 0.0240, 0.0800), low = vec3(0.0300, 0.0560, 0.1250), dusk = vec3(0.1500, 0.0700, 0.0420);
        vec3 c = mix(middle, zenith, smoothstep(0.25, 0.95, h));
        c = mix(low, c, smoothstep(0.04, 0.42, h));
        c += dusk * exp(-h * 15.0) * 0.55;
        // the Milky Way crosses the hall above the players, faint enough to write on
        vec3 n = normalize(vec3(0.62, 0.52, -0.58));
        float band = exp(-pow(dot(d, n) * 5.2, 2.0));
        float cloud = 0.55 * noise(d * 5.0) + 0.3 * noise(d * 11.0) + 0.15 * noise(d * 23.0);
        c += vec3(0.055, 0.066, 0.105) * band * smoothstep(0.32, 0.8, cloud) * smoothstep(0.02, 0.2, h);
        // seams of the panels: rings and ribs
        float ring = asin(h) / 0.1309, rib = atan(d.x, -d.z) / ${(TAU / 48).toFixed(6)};
        float a = abs(fract(ring + 0.5) - 0.5) / max(fwidth(ring), 1e-4), b = abs(fract(rib + 0.5) - 0.5) / max(min(fwidth(rib), 0.5), 1e-4);
        float seam = max(1.0 - smoothstep(0.4, 1.3, a), (1.0 - smoothstep(0.4, 1.3, b)) * smoothstep(1.0, 0.86, h));
        c *= 1.0 + 0.10 * (hash(vec3(floor(ring + 0.5), floor(rib + 0.5), 3.0)) - 0.5);
        c = c * (1.0 - 0.16 * seam) + vec3(0.010, 0.014, 0.026) * seam * 0.55;
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
}

/** Projected stars, a few hundred of them bright, thinned out where the trees grow. */
function starField() {
  const r = randomOf(88), n = 2600;
  const at = new Float32Array(n * 3), look = new Float32Array(n * 4);
  const tints = [[0.72, 0.82, 1], [1, 0.96, 0.9], [1, 0.82, 0.62], [0.86, 0.9, 1]];
  for (let i = 0; i < n; i += 1) {
    const a = r() * TAU, y = 0.05 + 0.95 * r(), q = Math.sqrt(1 - y * y), R = DOME.radius - 0.1;
    at.set([Math.sin(a) * q * R, DOME.y + y * R, Math.cos(a) * q * R], i * 3);
    look.set([...tints[Math.floor(r() * 4)], 0.18 + 0.82 * r() ** 9], i * 4);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(at, 3));
  g.setAttribute('look', new THREE.BufferAttribute(look, 4));
  return g;
}
const starMaterial = () =>
  new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending,
    uniforms: { time: { value: 0 }, dpr: { value: 1 } },
    vertexShader: 'attribute vec4 look; uniform float time; uniform float dpr; varying vec3 c; void main(){ float w = 0.86 + 0.14 * sin(time * (0.7 + look.a * 2.0) + position.x * 9.0); c = look.rgb * look.a * w; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_PointSize = dpr * (1.6 + 3.4 * look.a); }',
    fragmentShader: 'varying vec3 c; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; float a = pow(max(0.0, 1.0 - r), 1.8); gl_FragColor = vec4(c * a * 0.85, 1.0);\n#include <colorspace_fragment>\n }',
  });

/** Repeated blocks of one size and one material, drawn in a single call. */
export function Rows({ at, size, mat, tint, bevel = 0.05, cast = false }: { at: readonly (readonly [x: number, y: number, z: number, turn: number, lean?: number])[]; size: readonly [number, number, number]; mat: MaterialName; tint?: string; bevel?: number; cast?: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
    at.forEach(([x, y, z, a, lean = 0], i) => ref.current!.setMatrixAt(i, m.compose(p.set(x, y, z), q.setFromEuler(e.set(lean, a, 0)), one)));
    ref.current!.instanceMatrix.needsUpdate = true;
    ref.current!.computeBoundingSphere();
  }, [at]);
  return <instancedMesh ref={ref} args={[blockGeometry(size[0], size[1], size[2], bevel), material(mat, tint), at.length]} castShadow={cast} receiveShadow raycast={() => undefined} />;
}

/** The town outside, cut from black card and standing on the rim, as planetariums used to do it. */
function skyline() {
  const r = randomOf(17), shape: [number, number][] = [];
  let a = 0;
  while (a < TAU) {
    const w = 0.016 + r() * 0.05, kind = r();
    const h = kind < 0.2 ? 0.25 + r() * 0.3 : kind < 0.86 ? 0.5 + r() * 0.75 : 1.3 + r() * 0.8;
    const b = Math.min(TAU, a + w);
    if (kind > 0.93) shape.push([a, h * 0.6], [(a + b) / 2, h * 1.2], [b, h * 0.6]);
    else shape.push([a, h], [b, h]);
    a = b;
  }
  const R = DOME.radius - 0.6, at: number[] = [], index: number[] = [];
  for (const [t, h] of shape) at.push(Math.sin(t) * R, 0, Math.cos(t) * R, Math.sin(t) * R, h, Math.cos(t) * R);
  for (let i = 0; i + 1 < shape.length; i += 1) index.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setIndex(index);
  // windows, a handful of them still lit
  const lamps: number[] = [];
  for (let i = 0; i + 1 < shape.length; i += 2) {
    const [t0, h0] = shape[i], [t1] = shape[i + 1];
    for (let k = 0; k < 5; k += 1) if (r() < 0.3 && h0 > 0.45) {
      const t = t0 + (t1 - t0) * (0.2 + 0.6 * r());
      lamps.push(Math.sin(t) * (R - 0.05), 0.12 + r() * (h0 - 0.25), Math.cos(t) * (R - 0.05));
    }
  }
  const l = new THREE.BufferGeometry();
  l.setAttribute('position', new THREE.Float32BufferAttribute(lamps, 3));
  return { town: g, lamps: l };
}

export function Dome({ handlers = {} }: { handlers?: { onPointerMove?: (e: ThreeEvent<PointerEvent>) => void; onPointerOut?: () => void; onClick?: (e: ThreeEvent<MouseEvent>) => void } }) {
  const made = useParts(() => {
    const { town, lamps } = skyline();
    return {
      shell: new THREE.SphereGeometry(DOME.radius, 96, 36, 0, TAU, 0, Math.acos((DOME.rim - DOME.y) / DOME.radius)),
      sky: sky(),
      stars: starField(),
      star: starMaterial(),
      town,
      lamps,
      card: new THREE.MeshBasicMaterial({ color: '#04060d', side: THREE.DoubleSide, fog: false }),
      window: new THREE.PointsMaterial({ color: '#ffbe6b', size: 0.11, sizeAttenuation: true, fog: false, toneMapped: false }),
      wall: new THREE.CylinderGeometry(DOME.radius + 0.3, DOME.radius + 0.3, DOME.rim, 96, 1, true),
      rail: new THREE.TorusGeometry(DOME.radius - 0.1, 0.09, 10, 160).rotateX(Math.PI / 2),
      cove: new THREE.TorusGeometry(DOME.radius - 0.22, 0.05, 6, 160).rotateX(Math.PI / 2),
      floor: new THREE.CircleGeometry(DOME.radius + 1, 96).rotateX(-Math.PI / 2),
      step: new THREE.CylinderGeometry(4.6, 4.75, 0.22, 96),
      ring: new THREE.TorusGeometry(4.66, 0.045, 8, 128).rotateX(Math.PI / 2),
    };
  });
  const { backs, seats, arms, panels, lights } = useMemo(() => {
    const backs: [number, number, number, number, number][] = [], seats: [number, number, number, number][] = [], arms: [number, number, number, number][] = [], panels: [number, number, number, number][] = [], lights: number[] = [];
    // rows of seats round the middle, open where the desks and their players stand
    for (const [row, R] of [10.6, 12.9, 15.2, 17.5, 19.8, 22.1].entries()) {
      const n = Math.floor((TAU * R) / 1.34), y = 0.1 + row * 0.2;
      for (let i = 0; i < n; i += 1) {
        const a = ((i + 0.5) / n) * TAU;
        const clear = Object.values(STATIONS).some((s) => Math.abs(Math.atan2(Math.sin(a - s), Math.cos(a - s))) * R < 5.6);
        if (clear || Math.abs(Math.sin(a * 3 + 1.55)) < 1.1 / R) continue;
        const x = Math.sin(a), z = Math.cos(a);
        seats.push([x * R, y + 0.52, z * R, a]);
        backs.push([x * (R + 0.52), y + 1.12, z * (R + 0.52), a, 0.34]);
        const t = a + 0.66 / R;
        arms.push([Math.sin(t) * (R + 0.1), y + 0.8, Math.cos(t) * (R + 0.1), t]);
      }
    }
    for (let i = 0; i < 96; i += 1) {
      const a = ((i + 0.5) / 96) * TAU;
      panels.push([Math.sin(a) * (DOME.radius + 0.05), DOME.rim / 2 - 0.1, Math.cos(a) * (DOME.radius + 0.05), a]);
    }
    for (let i = 0; i < 72; i += 1) {
      const a = (i / 72) * TAU;
      lights.push(Math.sin(a) * 9.3, 0.05, Math.cos(a) * 9.3);
    }
    return { backs, seats, arms, panels, lights };
  }, []);
  const foot = useParts(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(lights, 3));
    return g;
  });
  useFrame(({ clock, gl }) => {
    made.star.uniforms.dpr.value = gl.getPixelRatio();
    if (!stageBridge.motionReduced()) made.star.uniforms.time.value = clock.elapsedTime;
  });
  const still = () => undefined;
  return (
    <group>
      <mesh geometry={made.shell} material={made.sky} position={[0, DOME.y, 0]} {...handlers} />
      <points geometry={made.stars} material={made.star} frustumCulled={false} raycast={still} />
      <group position={[0, DOME.rim, 0]}>
        <mesh geometry={made.town} material={made.card} raycast={still} />
        <points geometry={made.lamps} material={made.window} raycast={still} />
        <mesh geometry={made.rail} material={material('brass')} raycast={still} />
        <mesh geometry={made.cove} position={[0, -0.24, 0]} raycast={still}>
          <meshBasicMaterial color="#ffb864" toneMapped={false} />
        </mesh>
      </group>
      <mesh geometry={made.wall} position={[0, DOME.rim / 2, 0]} raycast={still}>
        <meshStandardMaterial color="#20130c" roughness={0.8} side={THREE.BackSide} />
      </mesh>
      <Rows at={panels} size={[1.58, DOME.rim - 0.5, 0.12]} mat="walnut" tint="#8d6a50" bevel={0.05} />
      <mesh geometry={made.floor} material={material('felt', '#141d38')} receiveShadow raycast={still} />
      <Rows at={seats} size={[1.14, 0.26, 1.02]} mat="felt" tint="#23356b" bevel={0.11} />
      <Rows at={backs} size={[1.14, 1.34, 0.24]} mat="felt" tint="#2a4080" bevel={0.11} />
      <Rows at={arms} size={[0.12, 0.13, 0.96]} mat="walnut" tint="#a07c5e" bevel={0.05} />
      <points geometry={foot} material={made.window} raycast={still} />
      {/* the round step the rack stands on */}
      <mesh geometry={made.step} material={material('walnut', '#8a6a52')} position={[0, 0.11, 0]} receiveShadow raycast={still} />
      <mesh geometry={made.ring} material={material('brass')} position={[0, 0.215, 0]} raycast={still} />
    </group>
  );
}
