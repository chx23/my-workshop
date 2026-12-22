import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Forged, lamp, type Forge } from '../../../platform/exhibits/forge.tsx';
import { Block } from '../../../platform/three/kit/displays.tsx';
import type { V3 } from '../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../platform/three/stageBridge.ts';
import { DOOR, VAULT, WALL } from './layout.ts';
import { PORTAL } from './Door.tsx';
import { Rows, type Spot } from './parts.tsx';

const X0 = -20, X1 = 56;
/** The windows sit just under the street. */
const GLASS = { y0: 6.75, y1: 8.6 } as const;
const doorLeft = DOOR.at[0] - PORTAL * DOOR.scale, doorRight = DOOR.at[0] + PORTAL * DOOR.scale;

/** The room is as long as two places. Each half is a call of its own, so the one out of sight costs nothing. */
const HALF = 20.5;
function Wide({ at, ...rest }: Parameters<typeof Rows>[0]) {
  const halves = useMemo(() => [at.filter((p) => p[0] < HALF), at.filter((p) => p[0] >= HALF)], [at]);
  return <>{halves.map((h, i) => (h.length ? <Rows key={i} at={h} {...rest} /> : null))}</>;
}

/**
 * Pavement lights: thick ribbed glass at the level of the street. Whoever walks by up there is a
 * pair of legs down here. The hall is a public place; behind the door there are no windows.
 */
const street = () =>
  new THREE.ShaderMaterial({
    fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { time: { value: 0 } }]),
    vertexShader: '#include <fog_pars_vertex>\nvarying vec2 at; void main(){ vec4 w = modelMatrix * vec4(position,1.); at = vec2(w.x, uv.y); vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>\n}',
    fragmentShader: `#include <common>
      #include <fog_pars_fragment>
      uniform float time; varying vec2 at;
      float leg(vec2 p, vec2 a, vec2 b, float r){ vec2 d = b - a; float h = clamp(dot(p - a, d) / dot(d, d), 0., 1.); return 1. - smoothstep(r, r + .2, length(p - a - d * h)); }
      void main(){
        // each rib of the glass bends what is behind it a little
        float rib = fract(at.x * 3.2) - .5;
        vec2 p = vec2(at.x + rib * .16, at.y * 1.85);
        float dark = 0.;
        for (int i = 0; i < 6; i++) {
          float k = float(i), way = mod(k, 2.) < .5 ? 1. : -1.;
          float x = mod(way * time * (.62 + .13 * k) + k * 3.7, 22.) - 11.;
          float q = mod(p.x + 11., 22.) - 11.;
          float s = .62 * sin(time * (2.1 + .3 * k) + k * 2.);
          vec2 hip = vec2(x, 2.35);
          dark = max(dark, leg(vec2(q, p.y), hip, hip + 2.1 * vec2(sin(s), -cos(s)), .16));
          dark = max(dark, leg(vec2(q, p.y), hip, hip + 2.1 * vec2(sin(-s), -cos(s)), .15));
        }
        vec3 day = mix(vec3(.10,.135,.175), vec3(.24,.30,.36), smoothstep(0., 1., at.y));
        vec3 c = mix(day, vec3(.018,.024,.032), dark * .88);
        c *= .84 + .3 * abs(rib);
        c *= .82 + .18 * step(.06, abs(fract(at.y * 3.) - .5) * 2. * .5);
        gl_FragColor = vec4(c, 1.);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });

function forgeSconce(f: Forge) {
  f.block('brass', [0.3, 0.9, 0.12], [0, 0, 0.06], { r: 0.05 });
  f.tube('brass', [[0, -0.2, 0.1], [0, -0.35, 0.4], [0, -0.05, 0.62], [0, 0.18, 0.62]], 0.05, { steps: 24 });
  f.turned('brass', [[0, 0.3], [0.26, 0.3], [0.3, 0.24], [0.14, 0.02], [0, 0]], [0, 0.18, 0.62]);
}

/** Glazed tiles, a stone floor and daylight from the pavement: a place anyone may walk into. */
export function Hall() {
  const mat = useMemo(street, []);
  const clock = useRef(4);
  useFrame((_, dt) => {
    if (!stageBridge.motionReduced()) clock.current += Math.min(dt, 0.1) * 0.7;
    mat.uniforms.time.value = clock.current;
  });
  const { tiles, dado, floor, bars, sconces } = useMemo(() => {
    const tiles: Spot[] = [], dado: Spot[] = [], floor: Spot[][] = [[], []], bars: Spot[] = [], sconces: number[] = [];
    // tiles run on behind the steel plate, bars stop beside it
    const free = (x: number, w: number) => x - w / 2 < doorLeft - 0.02 || x + w / 2 > doorRight + 0.02;
    for (let r = 0; r < 9; r += 1) for (let x = X0; x < X1; x += 1.5) {
      const at = x + (r % 2) * 0.75, y = 0.36 + r * 0.72;
      if (free(at, 1.5)) (r < 2 ? dado : tiles).push([at, y, WALL]);
    }
    for (let x = X0; x < X1; x += 2) for (let k = 0; k < 9; k += 1) floor[(Math.round((x - X0) / 2) + k) % 2].push([x + 1, -0.1, WALL + 1 + k * 2]);
    for (let x = X0 + 1; x < X1; x += 2.9) if (free(x, 0.3)) bars.push([x, (GLASS.y0 + GLASS.y1) / 2, WALL + 0.16]);
    for (const x of [-9.9, 26.6, 46.4]) sconces.push(x);
    return { tiles, dado, floor, bars, sconces };
  }, []);
  const panes = [[X0, doorLeft], [doorRight, X1]] as const;
  return (
    <group>
      {/* the wall itself, open where the door is */}
      <Block mat="iron" tint="#20262d" size={[doorLeft + 1 - X0 + 10, 13, 0.2]} position={[(X0 - 10 + doorLeft + 1) / 2, 5, WALL - 0.26]} cast={false} />
      <Block mat="iron" tint="#20262d" size={[X1 + 10 - doorRight + 1, 13, 0.2]} position={[(X1 + 10 + doorRight - 1) / 2, 5, WALL - 0.26]} cast={false} />
      <Block mat="blackSteel" size={[doorRight - doorLeft + 0.2, 3, 0.5]} position={[DOOR.at[0], 9.74, WALL + 0.12]} bevel={0.04} cast={false} />
      <Wide at={tiles} size={[1.47, 0.69, 0.16]} mat="ceramic" tint="#8f9ea6" bevel={0.05} />
      <Wide at={dado} size={[1.47, 0.69, 0.2]} mat="ceramic" tint="#1d3b3a" bevel={0.05} />
      <Block mat="ceramic" tint="#12302f" size={[doorLeft - X0, 0.16, 0.3]} position={[(X0 + doorLeft) / 2, 1.5, WALL + 0.04]} bevel={0.05} cast={false} />
      <Block mat="ceramic" tint="#12302f" size={[X1 - doorRight, 0.16, 0.3]} position={[(X1 + doorRight) / 2, 1.5, WALL + 0.04]} bevel={0.05} cast={false} />
      <Wide at={floor[0]} size={[1.985, 0.2, 1.985]} mat="ceramic" tint="#7c868d" bevel={0.02} />
      <Wide at={floor[1]} size={[1.985, 0.2, 1.985]} mat="ceramic" tint="#2c343b" bevel={0.02} />
      {panes.map(([a, b]) => (
        <group key={a}>
          <mesh material={mat} position={[(a + b) / 2, (GLASS.y0 + GLASS.y1) / 2, WALL + 0.02]}>
            <planeGeometry args={[b - a, GLASS.y1 - GLASS.y0]} />
          </mesh>
          <Block mat="blackSteel" size={[b - a, 0.2, 0.5]} position={[(a + b) / 2, GLASS.y0 - 0.08, WALL + 0.12]} bevel={0.04} />
          <Block mat="blackSteel" size={[b - a, 1.4, 0.6]} position={[(a + b) / 2, GLASS.y1 + 0.66, WALL + 0.16]} bevel={0.04} cast={false} />
        </group>
      ))}
      <Wide at={bars} size={[0.16, GLASS.y1 - GLASS.y0, 0.34]} mat="blackSteel" bevel={0.04} />
      {sconces.map((x) => (
        <group key={x} position={[x, 4.9, WALL + 0.1]}>
          <Forged name="lock:sconce" make={forgeSconce} />
          <mesh position={[0, 0.72, 0.62]} material={lamp('#ffcf8a', 1.25)}><sphereGeometry args={[0.24, 24, 18]} /></mesh>
        </group>
      ))}
    </group>
  );
}

const V = VAULT.x1 - VAULT.x0, VMID = (VAULT.x0 + VAULT.x1) / 2;
/** The front of one deposit box: a frame, a number plate and a lock. */
const BOX = [1.42, 0.86] as const;

/** Behind the wall: boxes to the ceiling, a coffered floor of oiled wood, copper lamps. No window. */
export function Vault() {
  const { boxes, plates, locks, floor, posts } = useMemo(() => {
    const boxes: Spot[] = [], plates: Spot[] = [], locks: Spot[] = [], floor: Spot[] = [], posts: Spot[] = [];
    const y0 = VAULT.floor + 0.55, z = VAULT.back + 0.2;
    let c = 0;
    for (let x = VAULT.x0; x < VAULT.x1; x += BOX[0] + 0.06, c += 1) {
      if (c % 6 === 5) {
        posts.push([x + BOX[0] / 2, VAULT.floor + 5, z + 0.1]);
        continue;
      }
      for (let r = 0; r < 11; r += 1) {
        const y = y0 + r * (BOX[1] + 0.05);
        boxes.push([x + BOX[0] / 2, y, z]);
        plates.push([x + BOX[0] / 2 - 0.34, y + 0.14, z + 0.13]);
        locks.push([x + BOX[0] / 2 + 0.4, y, z + 0.13]);
      }
    }
    for (let x = VAULT.x0; x < VAULT.x1; x += 5) for (let k = 0; k < 13; k += 1) floor.push([x + (k % 2) * 2.5, VAULT.floor - 0.1, VAULT.back + 1 + k * 1.9]);
    return { boxes, plates, locks, floor, posts };
  }, []);
  return (
    <group>
      <Block mat="iron" tint="#1b130d" size={[V + 20, 14, 0.2]} position={[VMID, 4, VAULT.back - 0.1]} cast={false} />
      <Wide at={boxes} size={[BOX[0], BOX[1], 0.2]} mat="brass" tint="#7d6038" bevel={0.05} />
      <Wide at={plates} size={[0.42, 0.24, 0.05]} mat="enamel" tint="#2a1d12" bevel={0.02} />
      <Wide at={locks} size={[0.17, 0.3, 0.09]} mat="steel" tint="#8d8374" bevel={0.03} />
      <Wide at={posts} size={[0.9, 13, 0.5]} mat="walnut" tint="#8a6a50" bevel={0.06} />
      <Wide at={floor} size={[4.985, 0.2, 1.885]} mat="walnut" tint="#94775f" bevel={0.02} />
      <Block mat="walnut" tint="#8a6a50" size={[V + 10, 0.6, 0.7]} position={[VMID, VAULT.floor + 0.2, VAULT.back + 0.4]} bevel={0.06} cast={false} />
    </group>
  );
}

const beam = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  side: THREE.DoubleSide,
  blending: THREE.AdditiveBlending,
  uniforms: { color: { value: new THREE.Color('#ffc884') }, power: { value: 0.13 } },
  vertexShader: 'varying float down; varying float face; void main(){ down = uv.y; vec3 n = normalize(normalMatrix * normal); vec4 p = modelViewMatrix * vec4(position, 1.0); face = abs(dot(n, normalize(-p.xyz))); gl_Position = projectionMatrix * p; }',
  fragmentShader: 'uniform vec3 color; uniform float power; varying float down; varying float face; void main(){ float a = pow(max(face, 0.0), 2.2) * smoothstep(0.0, 0.5, down) * (1.0 - 0.6 * smoothstep(0.45, 0.95, down)) * power; gl_FragColor = vec4(color * a, 1.0);\n#include <colorspace_fragment>\n }',
});
function forgeLamp(f: Forge) {
  f.rod('blackSteel', 0.035, 5, [0, 3.2, 0]);
  f.turned('copper', [[0, 0.78], [0.12, 0.76], [0.2, 0.6], [0.34, 0.5], [0.95, 0.06], [1.0, 0], [0.96, 0], [0.32, 0.42], [0, 0.44]], [0, 0, 0], { sides: 64 });
}
/** A copper lamp on its rod, and the light under it. */
export function CopperLamp({ position, drop, spread }: { position: V3; drop: number; spread: number }) {
  return (
    <group position={[...position]}>
      <Forged name="lock:lamp" make={forgeLamp} />
      <mesh position={[0, 0.06, 0]} rotation={[Math.PI / 2, 0, 0]} material={lamp('#ffdca6', 1.2)}><circleGeometry args={[0.8, 40]} /></mesh>
      <mesh material={beam} position={[0, -drop / 2, 0]} renderOrder={8} raycast={() => undefined}><cylinderGeometry args={[0.8, spread, drop, 48, 1, true]} /></mesh>
    </group>
  );
}
