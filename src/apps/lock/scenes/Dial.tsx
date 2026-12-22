import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useRef } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../platform/audio/sfx.ts';
import { Forged, type Forge } from '../../../platform/exhibits/forge.tsx';
import { Engraving } from '../../../platform/three/kit/Engraving.tsx';
import { useHot } from '../../../platform/three/kit/controls.tsx';
import { material } from '../../../platform/three/kit/materials.ts';
import { Painting, uiFont } from '../../../platform/three/kit/Painting.tsx';
import type { V3 } from '../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../platform/three/stageBridge.ts';
import { useBenchDrag } from '../../../platform/three/useBenchDrag.ts';
import { DigitWheel } from './parts.tsx';

const R = 2.7, WHEEL = 1.3;
const flat = [Math.PI / 2, 0, 0] as const;

function forgeHousing(f: Forge) {
  f.rod('blackSteel', R + 0.36, 0.7, [0, 0, -0.42], { rot: flat, sides: 96, tint: '#3a2f26' });
  f.ring('brass', R + 0.16, 0.17, [0, 0, 0], { rot: flat, sides: 110 });
  f.ring('steel', R - 0.98, 0.05, [0, 0, 0.02], { rot: flat, sides: 90 });
  for (let k = 0; k < 12; k += 1) {
    const a = (k / 12) * Math.PI * 2 + 0.26;
    f.rod('steel', 0.09, 0.07, [(R + 0.16) * Math.cos(a), (R + 0.16) * Math.sin(a), 0.17], { rot: flat, sides: 6 });
  }
  // the window of the lap counter hangs below
  f.block('blackSteel', [1.5, 1.04, 0.5], [0, -R - 0.66, 0.0], { r: 0.08, tint: '#3a2f26' });
  f.block('brass', [1.66, 0.09, 0.56], [0, -R - 0.18, 0.0], { r: 0.03 });
  for (const x of [-2.1, 2.1]) f.block('blackSteel', [0.5, 3.4, 0.5], [x, -R - 0.4, -0.45], { r: 0.06, tint: '#3a2f26' });
}
/** The same five spokes as on the door outside. */
function forgeHandwheel(f: Forge) {
  f.ring('steel', 0.92, 0.085, [0, 0, 0.42], { rot: flat, sides: 72 });
  f.rod('brass', 0.26, 0.42, [0, 0, 0.26], { rot: flat });
  f.ball('steel', 0.18, [0, 0, 0.44]);
  for (let k = 0; k < 5; k += 1) {
    const a = (k / 5) * Math.PI * 2 + Math.PI / 2;
    f.rod('steel', 0.06, 0.86, [0.48 * Math.cos(a), 0.48 * Math.sin(a), 0.42], { rot: [0, 0, a + Math.PI / 2] });
    f.rod('steel', 0.06, 0.26, [1.04 * Math.cos(a), 1.04 * Math.sin(a), 0.42], { rot: [0, 0, a + Math.PI / 2] });
    f.ball('brass', 0.135, [1.2 * Math.cos(a), 1.2 * Math.sin(a), 0.42], { tint: k ? undefined : '#c9331f' });
  }
}
const face = (marks: number, plain: boolean) => (c: CanvasRenderingContext2D, w: number) => {
  c.translate(w / 2, w / 2);
  const g = c.createRadialGradient(0, -w * 0.12, w * 0.08, 0, 0, w / 2);
  g.addColorStop(0, '#f4e7cb');
  g.addColorStop(1, '#d3bf99');
  c.fillStyle = g;
  c.beginPath();
  c.arc(0, 0, w * 0.499, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#241911';
  c.beginPath();
  c.arc(0, 0, w * 0.326, 0, Math.PI * 2);
  c.fill();
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  for (let v = 0; v < marks; v += 1) {
    const a = (v / marks) * Math.PI * 2, x = Math.sin(a), y = -Math.cos(a);
    c.strokeStyle = '#1c140c';
    c.lineWidth = w * (v ? 0.004 : 0.009);
    c.beginPath();
    c.moveTo(x * w * 0.492, y * w * 0.492);
    c.lineTo(x * w * 0.465, y * w * 0.465);
    c.stroke();
    if (plain) continue;
    c.fillStyle = v ? '#1c140c' : '#a52a18';
    c.font = uiFont(w * 0.047, 700);
    c.fillText(String(v), x * w * 0.425, y * w * 0.425 + w * 0.002);
  }
};

/**
 * The private dial. The handwheel counts the number that came in, one mark for one; the hand is
 * geared to it `times` to one, so it stands at the product with all whole rounds taken off. Turning
 * the wheel is the multiplication, going round the dial is the remainder.
 */
export function PrivateDial({ position, marks, times, turned, total, live, plain = false, onTurn }: {
  position: V3;
  marks: number;
  times: number;
  /** Marks the wheel has been turned by. */
  turned: number;
  /** Where the wheel stops. */
  total: number;
  live: boolean;
  /** Seen from the hall: ticks without numbers. */
  plain?: boolean;
  onTurn: (by: number) => void;
}) {
  const root = useRef<THREE.Group>(null), wheel = useRef<THREE.Group>(null), hand = useRef<THREE.Group>(null);
  const shown = useRef(turned), laps = useRef(0), beat = useRef(0);
  const { hot, handlers } = useHot(live, 'grab');
  const start = useBenchDrag(live);
  useFrame((_, raw) => {
    const d = turned - shown.current;
    if (stageBridge.motionReduced()) shown.current = turned;
    else shown.current += Math.sign(d) * Math.min(Math.abs(d), Math.max(0.4, Math.min(Math.abs(d) * 8, 40)) * Math.min(raw, 0.05));
    const v = shown.current;
    wheel.current!.rotation.z = (-v / marks) * Math.PI * 2;
    hand.current!.rotation.z = ((-v * times) / marks) * Math.PI * 2;
    laps.current = Math.floor((v * times) / marks + 1e-6);
    const mark = Math.floor(v);
    if (mark !== beat.current) {
      beat.current = mark;
      sfx(v === total && total ? 'relay' : 'tick', { gain: v === total ? 0.9 : 0.35, pitch: 0.9 });
    }
  });
  const down = (e: ThreeEvent<PointerEvent>) => {
    const g = root.current!;
    let last: number | null = null, rest = 0, went = 0;
    start(e, {
      plane: new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 0, 1), g.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0, 0.5))),
      move(p) {
        const q = g.worldToLocal(p.clone()), a = Math.atan2(q.x, q.y);
        if (last !== null) {
          let d = a - last;
          if (d > Math.PI) d -= Math.PI * 2;
          if (d < -Math.PI) d += Math.PI * 2;
          went += Math.abs(d);
          rest += (d / (Math.PI * 2)) * marks;
          const whole = Math.trunc(rest);
          if (whole) {
            rest -= whole;
            onTurn(whole);
          }
        }
        last = a;
      },
      // a plain tap lets the wheel run to its stop by itself
      finish: (commit) => void (commit && went < 0.06 && onTurn(total)),
    });
  };
  return (
    <group ref={root} position={[...position]}>
      <Forged name="lock:housing" make={forgeHousing} />
      <Painting width={R * 2} height={R * 2} px={250} text={plain ? undefined : '0123456789'} transparent position={[0, 0, 0.03]} draw={face(marks, plain)} deps={[marks, plain]} />
      <group ref={hand} position={[0, 0, 0.16]}>
        <mesh position={[0, 1.72, 0]} castShadow>
          <boxGeometry args={[0.1, 0.9, 0.04]} />
          <meshStandardMaterial color="#c9331f" roughness={0.4} />
        </mesh>
        <mesh position={[0, 2.2, 0]} rotation={[0, 0, Math.PI / 4]} castShadow>
          <boxGeometry args={[0.2, 0.2, 0.04]} />
          <meshStandardMaterial color="#c9331f" roughness={0.4} />
        </mesh>
      </group>
      <group ref={wheel} scale={WHEEL}><Forged name="lock:handwheel" make={forgeHandwheel} /></group>
      <mesh visible={false} position={[0, 0, 0.4]} rotation={[Math.PI / 2, 0, 0]} {...handlers} onPointerDown={live ? down : undefined}>
        <cylinderGeometry args={[1.8, 1.8, 0.7, 24]} />
      </mesh>
      {hot ? (
        <mesh position={[0, 0, 0.05]}>
          <ringGeometry args={[1.74, 1.8, 64]} />
          <meshBasicMaterial color="#ffd27a" toneMapped={false} />
        </mesh>
      ) : null}
      <DigitWheel position={[0, -R - 0.68, 0.05]} radius={0.42} width={0.4} read={() => laps.current} />
      {[-1, 1].map((k) => (
        <mesh key={k} position={[0, -R - 0.68 + k * 0.36, 0.42]} material={material('brass')}>
          <boxGeometry args={[0.56, 0.2, 0.1]} />
        </mesh>
      ))}
      {plain ? null : <Engraving text="圈" height={0.36} weight={600} color="#f1dcae" position={[0.5, -R - 0.68, 0.27]} />}
    </group>
  );
}
