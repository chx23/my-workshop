import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Forged, type Forge } from '../../../platform/exhibits/forge.tsx';
import { useSpring } from '../../../platform/three/kit/controls.tsx';
import { Painting, uiFont } from '../../../platform/three/kit/Painting.tsx';
import type { V3 } from '../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../platform/three/stageBridge.ts';
import type { PanSpots } from './parts.tsx';

export const ARM = 2.25;
export const PIVOT = 4.75;
export const DROP = 2.36;
export const PAN = 1.42;
export const MOST = 0.155;
/** The dish for the weights has a step at the back. */
export const STEP = 0.8;

function forgeStand(f: Forge) {
  f.turned('walnut', [[0, 0.3], [1.36, 0.3], [1.42, 0.24], [1.5, 0.06], [1.5, 0], [0, 0]], [0, 0, 0], { sides: 72, tint: '#b18a66' });
  f.turned('brass', [[0, 1.0], [0.2, 1.0], [0.26, 0.86], [0.5, 0.62], [0.98, 0.42], [1.1, 0.34], [1.1, 0.28], [0, 0.28]], [0, 0, 0], { sides: 72 });
  f.rod('brass', 0.15, PIVOT - 0.7, [0, PIVOT / 2 + 0.35, 0], { r2: 0.21 });
  for (const y of [1.5, 3.0, 4.35]) f.turned('brass', [[0, 0.12], [0.25, 0.1], [0.31, 0], [0.25, -0.1], [0, -0.12]], [0, y, 0], { sides: 40 });
  // the fork that holds the edge the beam rocks on
  for (const s of [-1, 1]) f.block('steel', [0.3, 0.62, 0.08], [0, PIVOT - 0.02, s * 0.2], { r: 0.03 });
  f.rod('steel', 0.09, 0.56, [0, PIVOT, 0], { rot: [Math.PI / 2, 0, 0] });
}
/** A long openwork beam: deep at the edge it rocks on, light at the ends. */
function forgeBeam(f: Forge) {
  const s = new THREE.Shape();
  s.moveTo(-ARM - 0.1, -0.09);
  s.lineTo(-0.4, -0.3);
  s.quadraticCurveTo(0, -0.4, 0.4, -0.3);
  s.lineTo(ARM + 0.1, -0.09);
  s.lineTo(ARM + 0.1, 0.09);
  s.lineTo(0.4, 0.34);
  s.quadraticCurveTo(0, 0.46, -0.4, 0.34);
  s.lineTo(-ARM - 0.1, 0.09);
  for (const d of [-1, 1]) for (const [a, b] of [[0.42, 1.0], [1.12, 1.7]]) {
    const h = new THREE.Path(), y = (x: number) => 0.21 - x * 0.075;
    h.moveTo(d * a, -y(a));
    h.lineTo(d * b, -y(b));
    h.lineTo(d * b, y(b));
    h.lineTo(d * a, y(a));
    h.closePath();
    s.holes.push(h);
  }
  f.cut('brass', s, 0.15, [0, 0, -0.075], { bevel: 0.02 });
  f.rod('steel', 0.2, 0.22, [0, 0, 0], { rot: [Math.PI / 2, 0, 0] });
  for (const d of [-1, 1]) f.rod('steel', 0.1, 0.26, [d * ARM, 0, 0], { rot: [Math.PI / 2, 0, 0] });
}
/** Hangs from its hook at the origin. */
function forgePan(f: Forge) {
  f.ring('steel', 0.12, 0.03, [0, -0.1, 0], { rot: [Math.PI / 2, 0, 0], sides: 24 });
  f.turned('brass', [[0, 0.12], [0.16, 0.05], [0.16, -0.05], [0, -0.12]], [0, -0.3, 0], { sides: 24 });
  for (let k = 0; k < 3; k += 1) {
    const a = (k / 3) * Math.PI * 2 + Math.PI / 2;
    const x = (PAN - 0.06) * Math.cos(a), z = (PAN - 0.06) * Math.sin(a), len = DROP - 0.3;
    const g = new THREE.CylinderGeometry(0.022, 0.022, Math.hypot(PAN - 0.06, len), 8);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-x, len, -z).normalize()));
    f.add('steel', g, { at: [x / 2, -0.3 - len / 2, z / 2] });
    g.dispose();
    f.ball('brass', 0.055, [x, -DROP, z]);
  }
  f.turned('brass', [[0, 0], [PAN - 0.12, 0.02], [PAN - 0.02, 0.1], [PAN, 0.1], [PAN, 0.05], [PAN - 0.1, -0.06], [0.3, -0.12], [0, -0.12]], [0, -DROP - 0.06, 0], { sides: 80, tint: '#d8ae6c' });
}
function forgeStep(f: Forge) {
  const s = new THREE.Shape();
  s.absarc(0, 0, PAN - 0.18, 0.02, Math.PI - 0.02);
  s.closePath();
  f.cut('brass', s, STEP - 0.04, [0, -DROP - 0.04, 0.02], { rot: [-Math.PI / 2, 0, 0], bevel: 0.03, curve: 40, tint: '#a97f45' });
}
function forgeDial(f: Forge) {
  f.rod('blackSteel', 1.42, 0.24, [0, 0, -0.14], { rot: [Math.PI / 2, 0, 0], sides: 72 });
  f.ring('brass', 1.4, 0.09, [0, 0, 0.0], { rot: [Math.PI / 2, 0, 0], sides: 80 });
  f.rod('brass', 0.12, 0.1, [0, 0, 0.07], { rot: [Math.PI / 2, 0, 0] });
}

/** From noon-left to noon-right: nothing at one end, all four weights at the other. */
export const SWEEP = Math.PI * 1.6;
const face = (most: number) => (c: CanvasRenderingContext2D, w: number) => {
  c.translate(w / 2, w / 2);
  const g = c.createRadialGradient(0, -w * 0.1, w * 0.05, 0, 0, w / 2);
  g.addColorStop(0, '#f8f1e0');
  g.addColorStop(1, '#ddd0b4');
  c.fillStyle = g;
  c.beginPath();
  c.arc(0, 0, w * 0.495, 0, 7);
  c.fill();
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  for (let v = 0; v <= most; v += 1) {
    const a = (v / most - 0.5) * SWEEP, long = v % 10 === 0, mid = v % 5 === 0;
    const x = Math.sin(a), y = -Math.cos(a);
    c.strokeStyle = '#1c140c';
    c.lineWidth = w * (long ? 0.013 : mid ? 0.009 : 0.005);
    c.beginPath();
    c.moveTo(x * w * 0.47, y * w * 0.47);
    c.lineTo(x * w * (long ? 0.395 : mid ? 0.42 : 0.437), y * w * (long ? 0.395 : mid ? 0.42 : 0.437));
    c.stroke();
    if (long) {
      c.fillStyle = '#1c140c';
      c.font = uiFont(w * 0.105, 700);
      c.fillText(String(v), x * w * 0.315, y * w * 0.315 + w * 0.006);
    }
  }
};

/**
 * The big scales. `lean` says where the beam wants to be (left end down is positive); it swings
 * there with the weight of brass. `pans` always knows where the two dishes are, for what stands on them.
 */
export function Balance({ position, pans, lean, dial, steps = false }: {
  position: V3;
  pans: PanSpots;
  lean: () => number;
  /** A step in the right dish as well: both sides will carry several weights. */
  steps?: boolean;
  /** A reading for one pan against a counterpoise: the full scale and the load on it. */
  dial?: { readonly most: number; readonly load: number };
}) {
  const beam = useRef<THREE.Group>(null), left = useRef<THREE.Group>(null), right = useRef<THREE.Group>(null), hand = useRef<THREE.Group>(null);
  const v = useRef({ a: 0, s: 0, first: true });
  const angle = useSpring(dial ? (dial.load / dial.most - 0.5) * SWEEP : 0, 46, 7.5);
  const draw = useMemo(() => face(dial?.most ?? 60), [dial?.most]);
  useFrame((_, raw) => {
    const b = v.current, goal = THREE.MathUtils.clamp(lean(), -MOST, MOST);
    if (b.first || stageBridge.motionReduced()) {
      b.a = goal;
      b.s = 0;
      b.first = false;
    }
    const dt = Math.min(raw, 1 / 30) / 2;
    for (let i = 0; i < 2; i += 1) {
      b.s += ((goal - b.a) * 34 - b.s * 5.2) * dt;
      b.a += b.s * dt;
    }
    beam.current!.rotation.z = b.a;
    const c = Math.cos(b.a) * ARM, s = Math.sin(b.a) * ARM;
    left.current!.position.set(-c, PIVOT - s, 0);
    right.current!.position.set(c, PIVOT + s, 0);
    pans.current.left.set(position[0] - c, position[1] + PIVOT - s - DROP - 0.03, position[2]);
    pans.current.right.set(position[0] + c, position[1] + PIVOT + s - DROP - 0.03, position[2]);
    if (hand.current) hand.current.rotation.z = -angle.current;
  }, -0.5);
  return (
    <group position={[...position]}>
      <Forged name="lock:stand" make={forgeStand} />
      <group ref={beam} position={[0, PIVOT, 0]}><Forged name="lock:beam" make={forgeBeam} /></group>
      <group ref={left}><Forged name="lock:pan" make={forgePan} /><Forged name="lock:step" make={forgeStep} /></group>
      <group ref={right}><Forged name="lock:pan" make={forgePan} />{steps ? <Forged name="lock:step" make={forgeStep} /> : null}</group>
      {dial ? (
        <group position={[0, PIVOT + 1.62, 0.1]} scale={0.94}>
          <Forged name="lock:dial" make={forgeDial} />
          <Painting width={2.66} height={2.66} px={260} text="0123456789" transparent position={[0, 0, 0.0]} draw={draw} deps={[draw]} />
          <group ref={hand} position={[0, 0, 0.09]}>
            <mesh position={[0, 0.46, 0]} castShadow>
              <boxGeometry args={[0.07, 1.36, 0.03]} />
              <meshStandardMaterial color="#c9331f" roughness={0.4} />
            </mesh>
          </group>
        </group>
      ) : null}
    </group>
  );
}
