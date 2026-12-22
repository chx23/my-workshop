import { useFrame } from '@react-three/fiber';
import { useMemo, useRef, type ReactNode, type RefObject } from 'react';
import * as THREE from 'three';
import { useSpring } from '../../../platform/three/kit/controls.tsx';
import { Block } from '../../../platform/three/kit/displays.tsx';
import { material } from '../../../platform/three/kit/materials.ts';
import { useParts } from '../../../platform/three/kit/useParts.ts';
import type { V3 } from '../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../platform/three/stageBridge.ts';
import { LENS, ROOM, SCREEN } from './layout.ts';
import { SHEET_GLSL, type Sheet } from './sheet.ts';

const SLICES = 26;
/**
 * Screen and beam show the same picture of the same sheet. The beam is a stack of thin slices of
 * light between lens and screen: bright parts of the picture draw bright rays through the air.
 */
function optics() {
  const shared = { pictures: { value: null as THREE.Texture | null }, less: { value: null as THREE.Texture | null }, haze: { value: null as THREE.Texture | null }, lessHaze: { value: null as THREE.Texture | null }, cell: { value: 0 }, mode: { value: 0 }, masked: { value: 0 }, power: { value: 1 } };
  const slide = { value: 0 };
  const screen = new THREE.ShaderMaterial({
    uniforms: { ...shared, slide },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform sampler2D pictures; uniform sampler2D less; uniform float cell; uniform float mode; uniform float masked; uniform float power; uniform float slide; varying vec2 vUv;
      ${SHEET_GLSL}
      void main(){
        float g = linear(square(pictures, cell, vUv)), other = square(less, cell, vUv);
        vec3 seen = g * vec3(1.0, 0.965, 0.9);
        /* the picture before slides over this one; where both agree the light goes out */
        vec2 uv = vUv - vec2(slide * 0.32, 0.0);
        float before = uv.x < 0.0 ? 0.0 : linear(square(pictures, max(cell - 1.0, 0.0), uv));
        vec3 pair = mix(g * vec3(0.10, 0.12, 0.15), g * vec3(0.5, 1.05, 1.1) + vec3(0.0, 0.08, 0.1), smoothstep(0.02, 0.4, other));
        pair = mix(pair, 0.5 * (g * vec3(0.7, 1.0, 1.0) + before * vec3(1.0, 0.85, 0.6)), smoothstep(0.0, 0.25, slide));
        vec3 stored = mix(linear(other) * vec3(0.93, 0.98, 1.0), pair, masked);
        vec2 c = vUv - 0.5;
        float fall = 1.0 - 0.42 * dot(c, c);
        float edge = smoothstep(0.0, 0.006, vUv.x) * smoothstep(0.0, 0.008, vUv.y) * smoothstep(0.0, 0.006, 1.0 - vUv.x) * smoothstep(0.0, 0.008, 1.0 - vUv.y);
        gl_FragColor = vec4((mix(seen, stored, mode) * 0.7 + 0.006) * fall * edge * power, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const corner = (x: number, y: number) => new THREE.Vector3(SCREEN.at[0] + (x * SCREEN.w) / 2, SCREEN.at[1] + (y * SCREEN.h) / 2, SCREEN.at[2]);
  const beam = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: { ...shared, lens: { value: new THREE.Vector3(...LENS) }, low: { value: corner(-1, -1) }, high: { value: corner(1, 1) } },
    vertexShader: `uniform vec3 lens; uniform vec3 low; uniform vec3 high; varying vec2 vUv; varying float vT; void main(){ vUv = uv; vT = (float(gl_InstanceID) + 0.5) / ${SLICES}.0; vec3 far = vec3(mix(low.xy, high.xy, uv), low.z); vec3 p = lens + (far - lens) * mix(0.03, 0.97, vT); gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `uniform sampler2D haze; uniform sampler2D lessHaze; uniform float cell; uniform float mode; uniform float masked; uniform float power; varying vec2 vUv; varying float vT;
      ${SHEET_GLSL}
      void main(){
        float other = linear(misty(lessHaze, cell, vUv));
        float g = mix(linear(misty(haze, cell, vUv)), mix(other, other * 0.5, masked), mode);
        vec2 e = smoothstep(vec2(0.0), vec2(0.16), vUv) * smoothstep(vec2(0.0), vec2(0.16), 1.0 - vUv);
        /* the same light spreads over a growing square */
        float a = e.x * e.y * (0.012 + 0.2 * g) * mix(0.42, 0.085, smoothstep(0.0, 0.75, vT)) * (1.0 - 0.75 * smoothstep(0.55, 1.0, vT)) * power;
        /* where slices are added up on the finished page, each must bring its share of the finished sum */
        gl_FragColor = vec4(linearToOutputTexel(vec4(vec3(1.0, 0.9, 0.74) * a * ${SLICES}.0, 1.0)).rgb / ${SLICES}.0, 1.0);
      }`,
  });
  return { screen, beam, sheet: new THREE.PlaneGeometry(SCREEN.w, SCREEN.h), slice: new THREE.PlaneGeometry(1, 1), uniforms: { ...shared, slide, dispose: () => undefined } };
}

/** The silver screen in its laced frame, and the light on its way to it. */
export function Cinema({ pictures, less, mode, masked = false, now, running, turns, children }: {
  pictures: Sheet;
  less: Sheet;
  mode: number;
  masked?: boolean;
  now: RefObject<number>;
  running: boolean;
  /** The reels turn with the film. */
  turns: RefObject<number>;
  children?: ReactNode;
}) {
  const { screen, beam, sheet, slice, uniforms: u } = useParts(optics);
  u.pictures.value = pictures.map;
  u.less.value = less.map;
  u.haze.value = pictures.haze;
  u.lessHaze.value = less.haze;
  u.masked.value = masked ? 1 : 0;
  const blend = useSpring(mode, 60, 15), lamp = useSpring(running ? 1 : 0.86, 40, 12);
  const shown = useRef(-1);
  useFrame(({ clock }, raw) => {
    const calm = stageBridge.motionReduced();
    if (shown.current !== now.current) {
      if (masked && mode === 1 && !calm) u.slide.value = 1;
      shown.current = now.current;
    }
    u.cell.value = Math.max(0, now.current);
    u.slide.value = calm ? 0 : Math.max(0, u.slide.value - Math.min(raw, 0.05) * 2.1);
    u.mode.value = blend.current;
    // the lamp of an old projector is never quite steady, but far below what would count as flicker
    u.power.value = lamp.current + (running && !calm ? 0.02 * Math.sin(clock.elapsedTime * 13) : 0);
  });
  const { at: [x, y, z], w, h } = SCREEN;
  return (
    <group>
      <group position={[x, y, z]}>
        <mesh geometry={sheet} material={screen} raycast={() => undefined} />
        <Block mat="felt" tint="#0b0d11" size={[w + 0.7, h + 0.7, 0.12]} position={[0, 0, -0.1]} bevel={0.02} cast={false} />
        <Frame w={w} h={h} />
        {[-1, 1].map((k) => (
          <group key={k} position={[k * (w / 2 + 0.62), 0, -0.2]}>
            <Block mat="aluminium" tint="#8c97a3" size={[0.16, y - ROOM.floor + h / 2 + 0.6, 0.16]} position={[0, (-(y - ROOM.floor) + h / 2 + 0.6) / 2, 0]} bevel={0.04} />
            <Block mat="blackSteel" size={[0.6, 0.14, 2.4]} position={[0, ROOM.floor - y + 0.07, 0]} bevel={0.05} />
          </group>
        ))}
        {children}
      </group>
      <instancedMesh args={[slice, beam, SLICES]} frustumCulled={false} renderOrder={6} raycast={() => undefined} />
      <Projector turns={turns} running={running} />
    </group>
  );
}

/** Lacing between the cloth and the tubes: forty small springs. */
function Frame({ w, h }: { w: number; h: number }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const spots = useMemo(() => {
    const m = new THREE.Matrix4(), out: THREE.Matrix4[] = [];
    for (let i = 0; i <= 12; i += 1) for (const k of [-1, 1]) out.push(m.clone().makeScale(0.05, 0.3, 0.05).setPosition((i / 12 - 0.5) * w, k * (h / 2 + 0.42), 0));
    for (let i = 0; i <= 8; i += 1) for (const k of [-1, 1]) out.push(m.clone().makeScale(0.3, 0.05, 0.05).setPosition(k * (w / 2 + 0.42), (i / 8 - 0.5) * h, 0));
    return out;
  }, [w, h]);
  const t = 0.16;
  return (
    <group>
      <instancedMesh
        ref={(m) => {
          ref.current = m;
          if (m) spots.forEach((s, i) => m.setMatrixAt(i, s));
        }}
        args={[undefined, material('brass'), spots.length]}
        frustumCulled={false}
      >
        <boxGeometry />
      </instancedMesh>
      {[-1, 1].map((k) => (
        <group key={k}>
          <Block mat="aluminium" tint="#8c97a3" size={[w + 1.4, t, t]} position={[0, k * (h / 2 + 0.62), 0]} bevel={0.05} />
          <Block mat="aluminium" tint="#8c97a3" size={[t, h + 1.4, t]} position={[k * (w / 2 + 0.62), 0, 0]} bevel={0.05} />
        </group>
      ))}
    </group>
  );
}

const REEL = 1.3;
function reelSide() {
  const s = new THREE.Shape();
  s.absarc(0, 0, REEL, 0, Math.PI * 2, false);
  for (let k = 0; k < 5; k += 1) {
    const a = (k / 5) * Math.PI * 2, hole = new THREE.Path();
    hole.absarc(0.79 * Math.cos(a), 0.79 * Math.sin(a), 0.33, 0, Math.PI * 2, true);
    s.holes.push(hole);
  }
  return new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2, curveSegments: 40 });
}
/** A film reel standing in the xy plane. `fill` is how much film is on it. */
export function Reel({ position, rotation, fill, turns, sign = 1 }: { position: V3; rotation?: V3; fill: number; turns: RefObject<number>; sign?: number }) {
  const side = useParts(reelSide);
  const g = useRef<THREE.Group>(null), pack = useRef<THREE.Mesh>(null);
  const r = useSpring(Math.sqrt(0.32 ** 2 + (1.18 ** 2 - 0.32 ** 2) * fill), 50, 14);
  useFrame(() => {
    g.current!.rotation.z = -sign * turns.current;
    pack.current!.scale.set(r.current, 1, r.current);
  });
  return (
    <group position={[...position]} rotation={rotation ? [...rotation] : undefined}>
      <group ref={g}>
        <mesh geometry={side} material={material('aluminium')} position={[0, 0, 0.2]} castShadow receiveShadow />
        <mesh geometry={side} material={material('aluminium')} position={[0, 0, -0.24]} receiveShadow />
        <mesh material={material('blackSteel')} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.3, 0.3, 0.56, 32]} />
        </mesh>
        <Block mat="brass" size={[0.36, 0.08, 0.08]} position={[0, 0, 0.32]} bevel={0.02} cast={false} />
      </group>
      <mesh ref={pack} material={material('plastic', '#2f1a0c')} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <cylinderGeometry args={[1, 1, 0.36, 64]} />
      </mesh>
    </group>
  );
}

/** The projector on its stand: lamp house, two reels, a lens in stepped barrels. */
function Projector({ turns, running }: { turns: RefObject<number>; running: boolean }) {
  // the body is built with the lens along +x and turned towards the screen
  const { yaw, tilt } = useMemo(() => {
    const d = new THREE.Vector3(...SCREEN.at).sub(new THREE.Vector3(...LENS));
    return { yaw: -Math.atan2(d.z, d.x), tilt: Math.atan2(d.y, Math.hypot(d.x, d.z)) };
  }, []);
  const glow = running ? '#ffdf9e' : '#c98f45';
  return (
    <group position={[...LENS]}>
      <Stand yaw={yaw} />
      <group rotation={[0, yaw, tilt, 'YXZ']}>
      <Block mat="enamel" tint="#33505a" size={[2.5, 2.2, 1.15]} position={[-2.15, 0.05, 0]} bevel={0.18} />
      <Block mat="aluminium" size={[2.0, 1.7, 0.06]} position={[-2.15, 0.08, 0.58]} bevel={0.03} />
      {[[-3.0, 0.78], [-1.3, 0.78], [-3.0, -0.62], [-1.3, -0.62]].map(([x, y]) => (
        <mesh key={`${x}${y}`} position={[x, y, 0.62]} rotation={[Math.PI / 2, 0, 0]} material={material('steel')}>
          <cylinderGeometry args={[0.06, 0.06, 0.05, 14]} />
        </mesh>
      ))}
      <mesh position={[-2.5, 0.2, 0.62]} rotation={[Math.PI / 2, 0, 0]} material={material('brass')}>
        <cylinderGeometry args={[0.36, 0.36, 0.08, 36]} />
      </mesh>
      <mesh position={[-2.5, 0.2, 0.664]}>
        <circleGeometry args={[0.27, 32]} />
        <meshBasicMaterial color={glow} toneMapped={false} />
      </mesh>
      {/* sprocket and gate */}
      {[[-1.45, 0.55], [-1.45, -0.3]].map(([x, y]) => (
        <mesh key={y} position={[x, y, 0.76]} rotation={[Math.PI / 2, 0, 0]} material={material('steel')} castShadow>
          <cylinderGeometry args={[0.2, 0.2, 0.36, 20]} />
        </mesh>
      ))}
      <Block mat="blackSteel" size={[0.2, 0.7, 0.34]} position={[-1.12, 0.12, 0.74]} bevel={0.04} />
      {/* lamp house behind, light through its slots */}
      <mesh position={[-3.7, 0.15, -0.05]} material={material('blackSteel')} castShadow>
        <cylinderGeometry args={[0.6, 0.64, 1.9, 40]} />
      </mesh>
      {[0, 1, 2, 3, 4].map((i) => (
        <mesh key={i} position={[-3.7, -0.4 + i * 0.26, -0.05]}>
          <cylinderGeometry args={[0.625, 0.625, 0.045, 40, 1, true]} />
          <meshBasicMaterial color={glow} toneMapped={false} />
        </mesh>
      ))}
      <mesh position={[-3.7, 1.22, -0.05]} material={material('blackSteel')} castShadow>
        <cylinderGeometry args={[0.34, 0.56, 0.34, 32]} />
      </mesh>
      {/* lens */}
      {([[0.46, 0.3, -0.76, 'blackSteel'], [0.38, 0.42, -0.42, 'brass'], [0.43, 0.2, -0.14, 'blackSteel'], [0.34, 0.12, 0, 'brass']] as const).map(([r, l, x, m]) => (
        <mesh key={x} position={[x, 0, 0]} rotation={[0, 0, Math.PI / 2]} material={material(m)} castShadow>
          <cylinderGeometry args={[r, r, l, 40]} />
        </mesh>
      ))}
      <mesh position={[0.07, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
        <circleGeometry args={[0.27, 32]} />
        <meshBasicMaterial color={running ? '#fff3d6' : '#ffd9a0'} toneMapped={false} />
      </mesh>
      {/* arms and reels */}
      {([[-3.15, 2.15, 0.55, 0.55], [-0.75, 2.2, 0.3, -0.55]] as const).map(([x, y, fill, lean], i) => (
        <group key={x}>
          <Block mat="blackSteel" size={[0.22, 1.7, 0.16]} position={[(x + (i ? -1.5 : -2.6)) / 2 + (i ? 0.1 : -0.05), 1.45, 0.02]} rotation={[0, 0, lean]} bevel={0.05} />
          <Reel position={[x, y, 0.36]} fill={fill} turns={turns} />
        </group>
      ))}
      </group>
    </group>
  );
}

/** A tripod on wheels. It stands upright however the projector is tipped. */
function Stand({ yaw }: { yaw: number }) {
  const high = LENS[1] - ROOM.floor - 1.5;
  return (
    <group rotation={[0, yaw, 0]}>
      <group position={[-2.1, -1.5, 0]}>
        <Block mat="blackSteel" size={[2.0, 0.18, 1.2]} position={[0, 0.02, 0]} bevel={0.05} />
        <mesh material={material('steel')} position={[0, -high / 2, 0]} castShadow>
          <cylinderGeometry args={[0.17, 0.2, high, 28]} />
        </mesh>
        <mesh material={material('brass')} position={[0, -0.7, 0]} castShadow>
          <cylinderGeometry args={[0.27, 0.27, 0.3, 28]} />
        </mesh>
        {[0, 1, 2].map((i) => (
          <group key={i} position={[0, -high + 0.7, 0]} rotation={[0, (i * Math.PI * 2) / 3 + 0.5, 0]}>
            <Block mat="blackSteel" size={[1.9, 0.12, 0.16]} position={[0.86, -0.3, 0]} rotation={[0, 0, -0.4]} bevel={0.04} />
          </group>
        ))}
      </group>
    </group>
  );
}
