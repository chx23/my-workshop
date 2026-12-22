import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type RefObject } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../platform/audio/sfx.ts';
import { Forged, roundedRect, washer, type Forge } from '../../../platform/exhibits/forge.tsx';
import { ramp } from '../../../platform/exhibits/wake.ts';
import { Engraving } from '../../../platform/three/kit/Engraving.tsx';
import { useHot } from '../../../platform/three/kit/controls.tsx';
import { Block } from '../../../platform/three/kit/displays.tsx';
import { Painting } from '../../../platform/three/kit/Painting.tsx';
import { stageBridge } from '../../../platform/three/stageBridge.ts';
import { DOOR, SECONDS, SLOT } from './layout.ts';

/* The door from the turntable of the entrance hall, now as tall as a room. Same steel, same eight bolts. */
const HOLE = 2.12, HINGE = 2.72, BOLTS = 8;
/** Half the side of the steel plate the door sits in, before scaling. */
export const PORTAL = 3.34;
const round = [Math.PI / 2, 0, 0] as const;

function forgePortal(f: Forge) {
  const s = roundedRect(PORTAL * 2, 6.04, 0.3);
  const h = new THREE.Path();
  h.absarc(0, 0, HOLE + 0.1, 0, Math.PI * 2, true);
  s.holes.push(h);
  f.cut('blackSteel', s, 1.5, [0, 0, -1.7], { bevel: 0.07, curve: 72, tint: '#39424e' });
  f.cut('brass', washer(HOLE + 0.36, HOLE + 0.06), 0.12, [0, 0, -0.24], { bevel: 0.03, curve: 90 });
  f.cut('steel', washer(HOLE + 0.14, HOLE - 0.02), 0.12, [0, 0, -0.2], { bevel: 0.02, curve: 90 });
  for (let k = 0; k < 20; k += 1) {
    const a = (k / 20) * Math.PI * 2 + 0.157;
    f.rod('steel', 0.075, 0.06, [(HOLE + 0.24) * Math.cos(a), (HOLE + 0.24) * Math.sin(a), -0.09], { rot: round, sides: 6 });
  }
  for (const x of [-2.98, 2.98]) for (const y of [-2.66, 2.66]) {
    f.rod('brass', 0.16, 0.06, [x, y, -0.18], { rot: round });
    f.rod('blackSteel', 0.075, 0.05, [x, y, -0.15], { rot: round, sides: 6 });
  }
  // the way through: ribbed brass
  f.rod('brass', HOLE + 0.02, 1.7, [0, 0, -1.0], { rot: round, open: true, sides: 72 });
  for (let k = 0; k < 4; k += 1) f.ring('brass', HOLE - 0.04, 0.05, [0, 0, -0.45 - k * 0.38], { rot: round, sides: 72 });
  for (const y of [-1.35, 1.35]) {
    f.rod('steel', 0.2, 1.0, [HINGE, y, 0.12]);
    f.rod('brass', 0.23, 0.08, [HINGE, y + 0.52, 0.12]);
    f.rod('brass', 0.23, 0.08, [HINGE, y - 0.52, 0.12]);
  }
}
function forgeLeaf(f: Forge) {
  f.cut('steel', washer(HOLE + 0.42, 0), 0.34, [0, 0, 0], { bevel: 0.07, curve: 90, tint: '#8e99a6' });
  // turned edges: smooth all round where the cut plates would show their facets
  f.rod('steel', HOLE + 0.492, 0.2, [0, 0, 0.17], { rot: round, open: true, sides: 128, tint: '#8e99a6' });
  f.rod('steel', HOLE - 0.006, 0.4, [0, 0, -0.23], { rot: round, open: true, sides: 128 });
  f.cut('steel', washer(HOLE - 0.06, 0), 0.5, [0, 0, -0.48], { bevel: 0.05, curve: 80 });
  f.cut('brass', washer(HOLE - 0.62, HOLE - 0.7), 0.05, [0, 0, -0.52], { bevel: 0.012, curve: 80 });
  f.cut('brass', washer(HOLE + 0.2, HOLE + 0.06), 0.06, [0, 0, 0.32], { bevel: 0.015, curve: 90 });
  f.cut('steel', washer(HOLE - 0.12, 0), 0.05, [0, 0, 0.32], { bevel: 0.015, curve: 80, tint: '#67727f' });
  f.cut('brass', washer(1.42, 1.36), 0.03, [0, 0, 0.36], { bevel: 0.008, curve: 80 });
  for (let k = 0; k < 24; k += 1) {
    const a = (k / 24) * Math.PI * 2;
    f.rod('steel', 0.06, 0.06, [(HOLE + 0.3) * Math.cos(a), (HOLE + 0.3) * Math.sin(a), 0.35], { rot: round, sides: 6 });
  }
  for (const y of [-1.35, 1.35]) f.block('steel', [1.5, 0.42, 0.3], [HINGE - 0.72, y, 0.14], { r: 0.06 });
  f.rod('brass', 0.46, 0.12, [0, 0, -0.55], { rot: round });
  for (let k = 0; k < BOLTS; k += 1) {
    const a = (k / BOLTS) * Math.PI * 2;
    f.block('blackSteel', [0.3, 0.34, 0.2], [1.62 * Math.cos(a), 1.62 * Math.sin(a), -0.56], { rot: [0, 0, a], r: 0.03 });
  }
  f.rod('brass', 0.72, 0.08, [0, 1.02, 0.4], { rot: round });
  f.block('enamel', [0.05, 0.16, 0.02], [0, 1.68, 0.4], { tint: '#d7452f' });
}
function forgeBolt(f: Forge) {
  f.rod('steel', 0.125, 1.2, [0, 0, 0], { rot: [0, 0, Math.PI / 2] });
  f.rod('brass', 0.14, 0.06, [0.52, 0, 0], { rot: [0, 0, Math.PI / 2] });
}
/** Five spokes with a brass ball on each: outside it draws the bolts, inside its twin turns the dial. */
export function forgeWheel(f: Forge) {
  f.ring('steel', 0.86, 0.075, [0, 0, 0.42], { rot: round, sides: 72 });
  f.rod('brass', 0.24, 0.42, [0, 0, 0.26], { rot: round });
  f.ball('steel', 0.17, [0, 0, 0.44]);
  for (let k = 0; k < 5; k += 1) {
    const a = (k / 5) * Math.PI * 2 + Math.PI / 2;
    f.rod('steel', 0.055, 0.8, [0.45 * Math.cos(a), 0.45 * Math.sin(a), 0.42], { rot: [0, 0, a + Math.PI / 2] });
    f.rod('steel', 0.055, 0.36, [1.04 * Math.cos(a), 1.04 * Math.sin(a), 0.42], { rot: [0, 0, a + Math.PI / 2] });
    f.ball('brass', 0.115, [1.24 * Math.cos(a), 1.24 * Math.sin(a), 0.42]);
  }
}
function forgeKnob(f: Forge) {
  f.rod('blackSteel', 0.6, 0.12, [0, 0, 0.06], { rot: round });
  f.rod('steel', 0.3, 0.26, [0, 0, 0.2], { rot: round });
  for (let k = 0; k < 18; k += 1) f.block('blackSteel', [0.03, 0.05, 0.24], [0.3 * Math.cos(k * 0.349), 0.3 * Math.sin(k * 0.349), 0.21], { rot: [0, 0, k * 0.349] });
  f.rod('brass', 0.22, 0.02, [0, 0, 0.34], { rot: round });
}
const ticks = (c: CanvasRenderingContext2D, w: number) => {
  c.translate(w / 2, w / 2);
  c.strokeStyle = '#f3ead6';
  for (let i = 0; i < 60; i += 1) {
    const long = i % 5 === 0;
    c.lineWidth = long ? 5 : 2.5;
    c.beginPath();
    c.moveTo(0, -w * (long ? 0.36 : 0.41));
    c.lineTo(0, -w * 0.46);
    c.stroke();
    c.rotate(Math.PI / 30);
  }
  c.fillStyle = '#e4573c';
  c.fillRect(-4, -w * 0.46, 8, w * 0.13);
};

const glowMat = () =>
  new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false,
    uniforms: { gain: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: 'varying vec2 vUv; uniform float gain; void main(){ gl_FragColor = vec4(vec3(1.,.74,.36) * clamp(vUv.y,0.,1.) * clamp(vUv.y,0.,1.) * gain, 1.); }',
  });

/**
 * `open` is where the door should be, 0 or 1; it gets there the way such a door does: the dial
 * finds its numbers, the wheel draws the bolts, then three tons of steel swing out.
 * `clock` lets the closing scene hold the door instead.
 */
export function VaultDoor({ open, clock, tag, onPress }: {
  open: boolean;
  clock?: RefObject<number | null>;
  /** Shown on the leaf while the door is shut over something. */
  tag?: string | null;
  onPress?: () => void;
}) {
  const leaf = useRef<THREE.Group>(null), dial = useRef<THREE.Group>(null), wheel = useRef<THREE.Group>(null);
  const bolts = useRef<(THREE.Group | null)[]>([]);
  const k = useRef(open ? 1 : 0);
  const glow = useMemo(glowMat, []);
  useEffect(() => () => glow.dispose(), [glow]);
  const { handlers } = useHot(Boolean(onPress));
  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.05), held = clock?.current ?? null;
    const goal = open ? 1 : 0, before = k.current;
    if (held !== null) k.current = held;
    else if (stageBridge.motionReduced()) k.current = goal;
    else k.current = THREE.MathUtils.clamp(k.current + Math.sign(goal - k.current) * (dt / SECONDS.door), Math.min(k.current, goal), Math.max(k.current, goal));
    const t = k.current;
    if (before < 0.3 && t >= 0.3) sfx('relay', { pitch: 0.55 });
    if (before < 0.46 && t >= 0.46) sfx('whoosh', { gain: 0.5, pitch: 0.6 });
    if (before > 0.42 && t <= 0.42) sfx('relay', { pitch: 0.4 });
    const u = Math.min(1, t / 0.3);
    dial.current!.rotation.z = -(4.4 * ramp(u, 0, 0.42) - 3.1 * ramp(u, 0.45, 0.76) + 1.5 * ramp(u, 0.8, 1));
    const drawn = ramp(t, 0.24, 0.44);
    wheel.current!.rotation.z = -drawn * 3.6;
    bolts.current.forEach((b, i) => {
      const a = (i / BOLTS) * Math.PI * 2, r = 1.72 - 0.42 * drawn;
      b!.position.set(r * Math.cos(a), r * Math.sin(a), -0.56);
    });
    const wide = ramp(t, 0.42, 1);
    leaf.current!.rotation.y = 1.98 * wide;
    glow.uniforms.gain.value = 0.2 * wide;
  });
  return (
    <group position={[...DOOR.at]} scale={DOOR.scale}>
      <Forged name="lock:portal" make={forgePortal} />
      <mesh position={[0, 0, 0.95]} rotation={[-Math.PI / 2, 0, 0]} material={glow} renderOrder={4} raycast={() => undefined}><cylinderGeometry args={[HOLE - 0.05, HOLE + 0.7, 1.9, 64, 1, true]} /></mesh>
      <mesh visible={false} position={[0, 0, 0.3]} {...handlers} onClick={onPress ? (e) => (e.stopPropagation(), e.delta < 6 && onPress()) : undefined}><boxGeometry args={[4.6, 4.6, 0.3]} /></mesh>
      <group ref={leaf} position={[HINGE, 0, 0.12]}>
        <group position={[-HINGE, 0, -0.14]}>
          <Forged name="lock:leaf" make={forgeLeaf} />
          {Array.from({ length: BOLTS }, (_, i) => (
            <group key={i} ref={(g) => void (bolts.current[i] = g)} rotation={[0, 0, (i / BOLTS) * Math.PI * 2]}><Forged name="lock:bolt" make={forgeBolt} /></group>
          ))}
          <group ref={wheel} position={[0, -0.62, 0.34]}><Forged name="lock:wheel" make={forgeWheel} /></group>
          <group ref={dial} position={[0, 1.02, 0.42]}>
            <Forged name="lock:knob" make={forgeKnob} />
            <Painting width={1.2} height={1.2} px={260} position={[0, 0, 0.125]} transparent deps={[]} draw={ticks} />
          </group>
          {tag ? (
            <group position={[0, -0.62, 1.0]}>
              <Block mat="brass" size={[2.5, 0.86, 0.06]} bevel={0.03} />
              <Block mat="enamel" tint="#15110c" size={[2.36, 0.72, 0.06]} position={[0, 0, 0.02]} bevel={0.02} cast={false} />
              <Engraving glow text={tag} height={0.56} weight={700} color="#ffc466" position={[0, 0, 0.06]} />
            </group>
          ) : null}
        </group>
      </group>
    </group>
  );
}

function forgeMouth(f: Forge) {
  f.cut('brass', roundedRect(2.5, 2.5, 0.22), 0.12, [0, 0, 0], { bevel: 0.04 });
  f.cut('blackSteel', roundedRect(2.2, 2.2, 0.12), 0.04, [0, 0, 0.13], { bevel: 0.015, tint: '#2c3640' });
  f.block('brass', [2.0, 0.92, 0.16], [0, 0.42, 0.2], { r: 0.06 });
  f.block('rubber', [1.62, 0.44, 0.06], [0, 0.44, 0.27], { r: 0.03, tint: '#040404' });
  // a hood over it and a lip under it, so that a letter slides in by itself
  f.block('brass', [2.1, 0.12, 0.62], [0, 0.98, 0.42], { r: 0.05, rot: [0.32, 0, 0] });
  f.block('brass', [1.9, 0.08, 0.52], [0, 0.03, 0.46], { r: 0.03, rot: [0.42, 0, 0] });
  for (const x of [-1.06, 1.06]) for (const y of [-1.06, 1.06]) f.rod('steel', 0.07, 0.05, [x, y, 0.15], { rot: round, sides: 6 });
}
/** The letter slot. Its flap swings whenever something went through. */
export function Mouth({ posting }: { posting: number }) {
  const flap = useRef<THREE.Group>(null), swing = useRef({ n: posting, t: 9 });
  useFrame((_, raw) => {
    const s = swing.current;
    if (s.n !== posting) swing.current = { n: posting, t: -SECONDS.tube * 0.5 };
    else s.t += Math.min(raw, 0.05);
    flap.current!.rotation.x = s.t < 0 || s.t > 1.4 || stageBridge.motionReduced() ? 0 : 1.1 * Math.exp(-3.4 * s.t) * Math.cos(9 * s.t);
  });
  return (
    <group position={[...SLOT]}>
      <Forged name="lock:mouth" make={forgeMouth} />
      <group ref={flap} position={[0, 0.64, 0.31]}>
        <Block mat="brass" tint="#e6c48a" size={[1.54, 0.4, 0.04]} position={[0, -0.21, 0]} bevel={0.015} />
      </group>
      <Block mat="enamel" tint="#efe4ca" size={[1.8, 0.62, 0.06]} position={[0, -0.6, 0.2]} bevel={0.03} cast={false} />
      <Engraving text="投递口" height={0.44} weight={700} color="#2a1a06" position={[0, -0.6, 0.235]} />
    </group>
  );
}
