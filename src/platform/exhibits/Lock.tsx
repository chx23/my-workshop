import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Painting } from '../three/kit/Painting.tsx';
import { Forged, roundedRect, washer, type Forge } from './forge.tsx';
import { ramp, type ExhibitProps } from './wake.ts';

const Y = 3.15;
const HOLE = 2.12;
const HINGE = 2.72;
const BOLTS = 8;
/** Seconds after waking: the dial finds its numbers, the wheel draws the bolts, the door swings. */
const DIAL = [0.3, 1.9], WHEEL = [1.9, 2.8], DOOR = [2.7, 4.6];

function forgeWall(f: Forge) {
  const s = roundedRect(6.7, 6.0, 0.5);
  const h = new THREE.Path();
  h.absarc(0, 0, HOLE + 0.1, 0, Math.PI * 2, true);
  s.holes.push(h);
  f.cut('blackSteel', s, 1.7, [-0.1, Y, -1.9], { bevel: 0.07, curve: 72, tint: '#3a424e' });
  f.block('blackSteel', [7.0, 0.3, 2.3], [-0.1, 0.15, -1.0], { r: 0.06 });
  // stepped brass mouth
  f.cut('brass', washer(HOLE + 0.36, HOLE + 0.06), 0.12, [0, Y, -0.24], { bevel: 0.03, curve: 90 });
  f.cut('steel', washer(HOLE + 0.14, HOLE - 0.02), 0.12, [0, Y, -0.2], { bevel: 0.02, curve: 90 });
  for (let k = 0; k < 20; k += 1) {
    const a = (k / 20) * Math.PI * 2 + 0.157;
    f.rod('steel', 0.075, 0.06, [(HOLE + 0.24) * Math.cos(a), Y + (HOLE + 0.24) * Math.sin(a), -0.09], { rot: [Math.PI / 2, 0, 0], sides: 6 });
  }
  for (const x of [-3.05, 2.85]) for (const y of [-2.62, 2.62]) {
    f.rod('brass', 0.17, 0.06, [x, Y + y, -0.18], { rot: [Math.PI / 2, 0, 0] });
    f.rod('blackSteel', 0.08, 0.05, [x, Y + y, -0.15], { rot: [Math.PI / 2, 0, 0], sides: 6 });
  }
  // the chamber: ribbed brass, lit from its far end
  f.rod('brass', HOLE + 0.02, 1.9, [0, Y, -1.05], { rot: [Math.PI / 2, 0, 0], open: true, sides: 72 });
  for (let k = 0; k < 4; k += 1) f.ring('brass', HOLE - 0.04, 0.05, [0, Y, -0.5 - k * 0.42], { rot: [Math.PI / 2, 0, 0], sides: 72 });
  // hinge posts on the right
  for (const y of [-1.35, 1.35]) {
    f.rod('steel', 0.2, 1.0, [HINGE, Y + y, 0.12]);
    f.rod('brass', 0.23, 0.08, [HINGE, Y + y + 0.52, 0.12]);
    f.rod('brass', 0.23, 0.08, [HINGE, Y + y - 0.52, 0.12]);
  }
}
/** Inside: one sealed letter on a stand. */
function forgeLetter(f: Forge) {
  f.block('walnut', [2.0, 0.2, 0.9], [0, -1.55, 0], { r: 0.05 });
  f.block('brass', [0.1, 0.9, 0.1], [0, -1.05, -0.12]);
  f.block('paper', [2.05, 1.32, 0.06], [0, -0.42, 0], { r: 0.015 });
  const flap = new THREE.Shape();
  flap.moveTo(-1.0, 0.64);
  flap.lineTo(1.0, 0.64);
  flap.lineTo(0.08, -0.08);
  flap.quadraticCurveTo(0, -0.13, -0.08, -0.08);
  flap.closePath();
  f.cut('paper', flap, 0.025, [0, -0.42, 0.035], { bevel: 0.006, tint: '#dccfb0' });
  f.rod('enamel', 0.24, 0.07, [0, -0.44, 0.08], { rot: [Math.PI / 2, 0, 0], tint: '#a8281e' });
  f.ring('enamel', 0.17, 0.02, [0, -0.44, 0.12], { rot: [Math.PI / 2, 0, 0], tint: '#8d1f17' });
}
/** Centre of the door at the origin, its outer face towards +z. */
function forgeDoor(f: Forge) {
  f.cut('steel', washer(HOLE + 0.42, 0), 0.34, [0, 0, 0], { bevel: 0.07, curve: 90, tint: '#8e99a6' });
  f.cut('steel', washer(HOLE - 0.06, 0), 0.5, [0, 0, -0.48], { bevel: 0.05, curve: 80 });
  f.cut('brass', washer(HOLE - 0.62, HOLE - 0.7), 0.05, [0, 0, -0.52], { bevel: 0.012, curve: 80 });
  f.cut('brass', washer(HOLE + 0.2, HOLE + 0.06), 0.06, [0, 0, 0.32], { bevel: 0.015, curve: 90 });
  f.cut('blackSteel', washer(HOLE - 0.12, 0), 0.05, [0, 0, 0.32], { bevel: 0.015, curve: 80, tint: '#303743' });
  for (let k = 0; k < 24; k += 1) {
    const a = (k / 24) * Math.PI * 2;
    f.rod('steel', 0.06, 0.06, [(HOLE + 0.3) * Math.cos(a), (HOLE + 0.3) * Math.sin(a), 0.35], { rot: [Math.PI / 2, 0, 0], sides: 6 });
  }
  for (const y of [-1.35, 1.35]) f.block('steel', [1.5, 0.42, 0.3], [HINGE - 0.72, y, 0.14], { r: 0.06 });
  // linkage on the inner face
  f.rod('brass', 0.46, 0.12, [0, 0, -0.55], { rot: [Math.PI / 2, 0, 0] });
  for (let k = 0; k < BOLTS; k += 1) {
    const a = (k / BOLTS) * Math.PI * 2;
    f.block('blackSteel', [0.3, 0.34, 0.2], [1.62 * Math.cos(a), 1.62 * Math.sin(a), -0.56], { rot: [0, 0, a], r: 0.03 });
  }
  // seat of the dial
  f.rod('brass', 0.72, 0.08, [0, 1.02, 0.4], { rot: [Math.PI / 2, 0, 0] });
  f.block('enamel', [0.05, 0.16, 0.02], [0, 1.68, 0.4], { tint: '#d7452f' });
}
function forgeBolts(f: Forge, k: number) {
  const a = (k / BOLTS) * Math.PI * 2;
  f.rod('steel', 0.125, 1.2, [0, 0, 0], { rot: [0, 0, a + Math.PI / 2] });
  f.rod('brass', 0.14, 0.06, [0.52 * Math.cos(a), 0.52 * Math.sin(a), 0], { rot: [0, 0, a + Math.PI / 2] });
}
function forgeWheel(f: Forge) {
  f.ring('steel', 0.86, 0.075, [0, 0, 0.42], { rot: [Math.PI / 2, 0, 0], sides: 72 });
  f.rod('brass', 0.24, 0.42, [0, 0, 0.26], { rot: [Math.PI / 2, 0, 0] });
  f.ball('steel', 0.17, [0, 0, 0.44]);
  for (let k = 0; k < 5; k += 1) {
    const a = (k / 5) * Math.PI * 2 + Math.PI / 2;
    f.rod('steel', 0.055, 0.8, [0.45 * Math.cos(a), 0.45 * Math.sin(a), 0.42], { rot: [0, 0, a + Math.PI / 2] });
    f.rod('steel', 0.055, 0.36, [1.04 * Math.cos(a), 1.04 * Math.sin(a), 0.42], { rot: [0, 0, a + Math.PI / 2] });
    f.ball('brass', 0.115, [1.24 * Math.cos(a), 1.24 * Math.sin(a), 0.42]);
  }
}
function forgeDial(f: Forge) {
  f.rod('blackSteel', 0.6, 0.12, [0, 0, 0.06], { rot: [Math.PI / 2, 0, 0] });
  f.rod('steel', 0.3, 0.26, [0, 0, 0.2], { rot: [Math.PI / 2, 0, 0] });
  for (let k = 0; k < 18; k += 1) f.block('blackSteel', [0.03, 0.05, 0.24], [0.3 * Math.cos(k * 0.349), 0.3 * Math.sin(k * 0.349), 0.21], { rot: [0, 0, k * 0.349] });
  f.rod('brass', 0.22, 0.02, [0, 0, 0.34], { rot: [Math.PI / 2, 0, 0] });
}
/** Padlocks left open for anyone to take and close; the only key lies apart. */
function forgePadlock(f: Forge) {
  f.block('brass', [0.86, 0.74, 0.36], [0, 0.37, 0], { r: 0.1 });
  f.rod('blackSteel', 0.09, 0.03, [0, 0.42, 0.185], { rot: [Math.PI / 2, 0, 0] });
  f.block('blackSteel', [0.06, 0.18, 0.03], [0, 0.31, 0.185]);
  f.tube('steel', [[-0.26, 0.7, 0], [-0.26, 1.2, 0], [-0.13, 1.42, 0.03], [0.1, 1.44, 0.1], [0.24, 1.26, 0.17], [0.25, 1.02, 0.2]], 0.07, { steps: 40 });
}
function forgeKey(f: Forge) {
  f.block('felt', [1.5, 0.16, 0.95], [0, 0.08, 0], { r: 0.07, tint: '#5a1f22' });
  f.ring('brass', 0.2, 0.05, [-0.42, 0.2, 0]);
  f.rod('brass', 0.045, 0.85, [0.16, 0.2, 0], { rot: [0, 0, Math.PI / 2] });
  for (const [x, l] of [[0.52, 0.2], [0.4, 0.14]] as const) f.block('brass', [0.06, 0.07, l], [x, 0.2, l / 2 + 0.02]);
}

const glowMat = () =>
  new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false,
    uniforms: { gain: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: 'varying vec2 vUv; uniform float gain; void main(){ gl_FragColor = vec4(vec3(1.,.74,.36) * clamp(vUv.y,0.,1.) * clamp(vUv.y,0.,1.) * gain, 1.); }',
  });
const back = new THREE.MeshBasicMaterial({ toneMapped: false });
const DIM = new THREE.Color('#2a1606'), WARM = new THREE.Color('#ffb84e').multiplyScalar(1.7);

/** A vault door. Awake, the dial runs its combination, the bolts draw back and the light comes out. */
export function LockExhibit({ wake }: ExhibitProps) {
  const door = useRef<THREE.Group>(null), dial = useRef<THREE.Group>(null), wheel = useRef<THREE.Group>(null);
  const bolts = useRef<(THREE.Group | null)[]>([]);
  const open = useRef(0), set = useRef(false);
  const glow = useMemo(glowMat, []);
  useEffect(() => () => glow.dispose(), [glow]);
  useFrame((_, raw) => {
    const w = wake.current;
    if (!w.live && set.current) return;
    set.current = true;
    const t = w.since;
    const dt = Math.min(raw, 0.05);
    const u = Math.min(1, Math.max(0, (t - DIAL[0]) / (DIAL[1] - DIAL[0])));
    // right, back to the left, right again: a combination of three numbers
    const spin = w.k * (4.4 * ramp(u, 0, 0.42) - 3.1 * ramp(u, 0.45, 0.76) + 1.5 * ramp(u, 0.8, 1));
    dial.current!.rotation.z = -spin + (1 - w.k) * 0.32 * Math.sin(w.t * 0.55);
    const drawn = ramp(t, WHEEL[0], WHEEL[1]) * w.k;
    wheel.current!.rotation.z = -drawn * 3.6;
    bolts.current.forEach((b, k) => {
      const a = (k / BOLTS) * Math.PI * 2, r = 1.72 - 0.42 * drawn;
      b!.position.set(r * Math.cos(a), r * Math.sin(a), -0.56);
    });
    const goal = ramp(t, DOOR[0], DOOR[1]) * w.k;
    open.current += (goal - open.current) * (w.since > 50 ? 1 : 1 - Math.exp(-7 * dt));
    door.current!.rotation.y = 1.92 * open.current;
    back.color.copy(DIM).lerp(WARM, 0.12 + 0.88 * open.current);
    glow.uniforms.gain.value = 0.3 * open.current;
  });
  return (
    <group position={[-0.25, 0, -0.9]} rotation={[0, -0.12, 0]}>
      <Forged name="vault" make={forgeWall} />
      <mesh position={[0, Y, -1.88]} material={back} raycast={() => undefined}><circleGeometry args={[HOLE, 72]} /></mesh>
      <group position={[0, Y + 0.1, -1.05]}><Forged name="letter" make={forgeLetter} /></group>
      <mesh position={[0, Y, 0.95]} rotation={[-Math.PI / 2, 0, 0]} material={glow} renderOrder={4} raycast={() => undefined}><cylinderGeometry args={[HOLE - 0.05, HOLE + 0.9, 2.3, 64, 1, true]} /></mesh>
      <group ref={door} position={[HINGE, Y, 0.12]}>
        <group position={[-HINGE, 0, -0.14]}>
          <Forged name="door" make={forgeDoor} />
          {Array.from({ length: BOLTS }, (_, k) => (
            <group key={k} ref={(g) => void (bolts.current[k] = g)}><Forged name={`bolt${k}`} make={(f) => forgeBolts(f, k)} /></group>
          ))}
          <group ref={wheel} position={[0, -0.62, 0.34]}><Forged name="wheel" make={forgeWheel} /></group>
          <group ref={dial} position={[0, 1.02, 0.42]}>
            <Forged name="dial" make={forgeDial} />
            <Painting
              width={1.2}
              height={1.2}
              px={260}
              position={[0, 0, 0.125]}
              transparent
              deps={[]}
              draw={(c, w) => {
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
              }}
            />
          </group>
        </group>
      </group>
      <group position={[-2.85, 0, 3.0]} rotation={[0, 0.25, 0]}><Forged name="padlock" make={forgePadlock} /></group>
      <group position={[-1.75, 0, 3.75]} rotation={[0, 0.2, 0]}><Forged name="padlock" make={forgePadlock} /></group>
      <group position={[-0.2, 0, 4.2]} rotation={[0, 0.15, 0]}><Forged name="key" make={forgeKey} /></group>
    </group>
  );
}
