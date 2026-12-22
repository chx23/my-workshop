import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { material } from '../three/kit/materials.ts';
import { Forged, lamp, printed, roundedRect, type Forge } from './forge.tsx';
import { ARM, armAngle, HUB, PIVOT, PLATTER, QUEUE, sweep, TRACKS, trackRadius } from './seek.ts';
import { smooth, type ExhibitProps } from './wake.ts';

const TOP = 0.62;
const SWEPT = sweep(QUEUE, 4);
const SEEK = 1.15;

function forgeBase(f: Forge) {
  const plate = roundedRect(4.5, 6.2, 0.28);
  f.cut('blackSteel', plate, 0.34, [0, 0, 0], { bevel: 0.05 });
  // raised wall around the well
  const wall = roundedRect(4.5, 6.2, 0.28);
  const well = new THREE.Path();
  well.absarc(HUB[0], HUB[1], PLATTER + 0.12, 2.52, 0.62, true);
  well.lineTo(2.06, 1.2);
  well.lineTo(2.06, -2.72);
  well.lineTo(-1.5, -2.72);
  well.lineTo(-1.92, -2.2);
  well.closePath();
  wall.holes.push(well);
  f.cut('aluminium', wall, 0.44, [0, 0, 0.32], { bevel: 0.045, curve: 60 });
  for (const [x, y] of [[-2.02, 2.86], [2.02, 2.86], [-2.02, -2.86], [2.02, -2.86], [-2.06, -0.6], [2.12, 0.1]] as const) {
    f.rod('blackSteel', 0.13, 0.03, [x, y, 0.765], { rot: [Math.PI / 2, 0, 0] });
    f.rod('steel', 0.085, 0.06, [x, y, 0.77], { rot: [Math.PI / 2, 0, 0], sides: 6 });
  }
  // voice coil magnets, pivot tower, filter, ribbon connector
  const magnet = new THREE.Shape();
  magnet.absarc(PIVOT[0], PIVOT[1], 1.28, -2.5, -0.86, false);
  magnet.absarc(PIVOT[0], PIVOT[1], 0.48, -0.86, -2.5, true);
  f.cut('steel', magnet, 0.14, [-0.12, 0.12, 0.72], { bevel: 0.03, curve: 30 });
  f.cut('blackSteel', magnet, 0.12, [-0.12, 0.12, 0.34], { bevel: 0.02, curve: 30 });
  f.rod('steel', 0.1, 0.5, [PIVOT[0] - 0.72, PIVOT[1] - 0.46, 0.6], { rot: [Math.PI / 2, 0, 0] });
  f.block('ceramic', [0.5, 0.8, 0.2], [-1.24, -1.72, 0.44], { r: 0.05, tint: '#e6dfcd' });
  f.block('plastic', [1.5, 0.42, 0.2], [-0.55, -2.4, 0.44], { r: 0.03, tint: '#1a1e25' });
  for (let i = 0; i < 12; i += 1) f.block('brass', [0.05, 0.2, 0.03], [-1.18 + i * 0.115, -2.4, 0.56]);
  f.tube('plastic', [[-0.1, -2.3, 0.62], [0.35, -2.42, 0.82], [0.8, -2.2, 0.82], [1.0, -1.9, 0.72]], 0.05, { tint: '#b56a2a', steps: 30 });
}
function forgeHub(f: Forge) {
  f.rod('aluminium', 0.56, 0.18, [0, 0, 0.1], { rot: [Math.PI / 2, 0, 0] });
  f.ring('brass', 0.5, 0.025, [0, 0, 0.19], { rot: [Math.PI / 2, 0, 0] });
  f.rod('blackSteel', 0.2, 0.06, [0, 0, 0.21], { rot: [Math.PI / 2, 0, 0] });
  for (let k = 0; k < 6; k += 1) f.rod('steel', 0.062, 0.06, [0.36 * Math.cos(k * 1.047), 0.36 * Math.sin(k * 1.047), 0.21], { rot: [Math.PI / 2, 0, 0], sides: 6 });
}
function forgeArm(f: Forge) {
  // along +x from the pivot
  const s = new THREE.Shape();
  s.moveTo(-0.1, -0.34);
  s.lineTo(0.5, -0.3);
  s.lineTo(ARM - 0.42, -0.075);
  s.lineTo(ARM - 0.42, 0.075);
  s.lineTo(0.5, 0.3);
  s.lineTo(-0.1, 0.34);
  s.closePath();
  for (const [x, w, h] of [[0.72, 0.32, 0.26], [1.16, 0.3, 0.17], [1.56, 0.22, 0.1]] as const) {
    const hole = new THREE.Path();
    hole.moveTo(x - w / 2, -h / 2);
    hole.lineTo(x - w / 2, h / 2);
    hole.lineTo(x + w / 2, h * 0.34);
    hole.lineTo(x + w / 2, -h * 0.34);
    hole.closePath();
    s.holes.push(hole);
  }
  f.cut('aluminium', s, 0.09, [0, 0, 0.2], { bevel: 0.015 });
  f.cut('steel', s, 0.07, [0, 0, -0.06], { bevel: 0.01 });
  f.rod('aluminium', 0.36, 0.46, [0, 0, 0.1], { rot: [Math.PI / 2, 0, 0] });
  f.rod('brass', 0.22, 0.06, [0, 0, 0.35], { rot: [Math.PI / 2, 0, 0] });
  f.block('blackSteel', [0.24, 0.035, 0.02], [0, 0, 0.385], { rot: [0, 0, 0.7] });
  // coil
  const coil = new THREE.Shape();
  coil.moveTo(-0.3, -0.34);
  coil.lineTo(-1.0, -0.62);
  coil.quadraticCurveTo(-1.16, 0, -1.0, 0.62);
  coil.lineTo(-0.3, 0.34);
  coil.closePath();
  const inner = new THREE.Path();
  inner.moveTo(-0.44, -0.2);
  inner.lineTo(-0.44, 0.2);
  inner.lineTo(-0.86, 0.4);
  inner.quadraticCurveTo(-0.96, 0, -0.86, -0.4);
  inner.closePath();
  coil.holes.push(inner);
  f.cut('copper', coil, 0.14, [0, 0, 0.02], { bevel: 0.03 });
  // suspension and slider
  f.block('steel', [0.5, 0.09, 0.02], [ARM - 0.24, 0, 0.12], { rot: [0, 0.16, 0] });
  f.block('ceramic', [0.12, 0.14, 0.06], [ARM, 0, 0.075], { tint: '#22262d', r: 0.01 });
}
/** The desk it lies on, with a scale of tracks along the front edge. */
function forgeStand(f: Forge) {
  f.block('blackSteel', [4.9, 0.2, 3.6], [0, 0.12, 0.3], { r: 0.06 });
  for (const x of [-1.9, 1.9]) {
    const s = new THREE.Shape();
    s.moveTo(-1.9, 0);
    s.lineTo(1.7, 0);
    s.lineTo(1.7, 0.3);
    s.lineTo(-1.5, 3.7);
    s.lineTo(-1.9, 3.7);
    s.closePath();
    f.cut('blackSteel', s, 0.2, [x + 0.1, 0.2, 0], { rot: [0, -Math.PI / 2, 0], bevel: 0.03 });
  }
}
const RAIL = 6.3;
function forgeRail(f: Forge) {
  f.block('walnut', [RAIL + 0.7, 0.34, 0.9], [0, 0.17, 0], { r: 0.07 });
  f.block('brass', [RAIL + 0.2, 0.03, 0.5], [0, 0.355, 0.05], { r: 0.01 });
  for (let i = 0; i < TRACKS; i += 1) f.block('blackSteel', [0.035, 0.012, 0.26], [(i / (TRACKS - 1) - 0.5) * RAIL, 0.375, 0.14]);
}

/** Bright spokes on a turned disc: the anisotropic shine that makes a platter look polished. */
const sheen = () =>
  printed(1024, 1024, (c, w) => {
    const r = w / 2;
    const g = c.createConicGradient(0.3, r, r);
    for (let i = 0; i <= 48; i += 1) {
      const a = i / 48;
      const v = 0.42 + 0.5 * Math.max(0, Math.cos(a * Math.PI * 4)) ** 6 + 0.12 * Math.max(0, Math.cos(a * Math.PI * 10 + 1)) ** 10;
      const k = Math.round(Math.min(1, v) * 255);
      g.addColorStop(a, `rgb(${k},${k},${Math.min(255, k + 6)})`);
    }
    c.fillStyle = g;
    c.fillRect(0, 0, w, w);
    for (let i = 0; i < 90; i += 1) {
      c.strokeStyle = `rgba(0,0,0,${0.02 + 0.05 * Math.abs(Math.sin(i * 7.3))})`;
      c.lineWidth = 1.5;
      c.beginPath();
      c.arc(r, r, r * (0.3 + i * 0.0078), 0, 7);
      c.stroke();
    }
  });
function platterMaterial() {
  const map = sheen();
  // a mirror in a dark hall is black, so the turned sheen carries a little light of its own
  return new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: '#aebccb', emissiveIntensity: 0.34, metalness: 1, roughness: 0.2, envMapIntensity: 1.5 });
}
let polished: THREE.MeshStandardMaterial | null = null;
const trackMat = new THREE.MeshBasicMaterial({ toneMapped: false, transparent: true, opacity: 0.55, depthWrite: false, color: new THREE.Color('#46cfe0') });
const HOT = new THREE.Color('#ffc65a').multiplyScalar(1.9), IDLE = new THREE.Color('#57707c'), DONE = new THREE.Color('#2b3238');
const tone = new THREE.Color();

/** A hard disk with its lid off. Awake, the arm stops chasing the requests in order and sweeps across them. */
export function DiskExhibit({ wake }: ExhibitProps) {
  const polish = useMemo(() => (polished ??= platterMaterial()), []);
  const disc = useRef<THREE.Group>(null), arm = useRef<THREE.Group>(null), track = useRef<THREE.Mesh>(null), sector = useRef<THREE.Mesh>(null), cursor = useRef<THREE.Group>(null), spark = useRef<THREE.Mesh>(null);
  const pegs = useRef<(THREE.Mesh | null)[]>([]);
  const s = useRef({ clock: 0, head: 4, from: 4, step: 0, order: QUEUE as readonly number[], turn: 0, set: false });
  useFrame((_, raw) => {
    const w = wake.current, o = s.current;
    if (!w.live && o.set) return;
    o.set = true;
    const dt = w.since > 50 ? 0 : Math.min(raw, 0.05);
    o.clock += dt * (0.55 + 0.75 * w.k);
    if (o.clock >= SEEK) {
      o.clock -= SEEK;
      o.from = o.order[o.step];
      o.step += 1;
      if (o.step >= o.order.length) {
        o.step = 0;
        o.order = w.k > 0.5 ? (o.from < 6 ? SWEPT : [...SWEPT].reverse()) : QUEUE;
      }
    }
    const to = o.order[o.step];
    const k = smooth(o.clock / (0.24 + 0.05 * Math.abs(to - o.from)));
    o.head = o.from + (to - o.from) * k;
    o.turn += dt * (1.5 + 7 * w.k);
    disc.current!.rotation.z = o.turn;
    const angle = armAngle(trackRadius(o.head));
    arm.current!.rotation.z = angle;
    const here = trackRadius(to);
    track.current!.scale.setScalar(here);
    // the sector comes round to the head while the arm waits on its track
    const at = Math.atan2(PIVOT[1] + Math.sin(angle) * ARM - HUB[1], PIVOT[0] + Math.cos(angle) * ARM - HUB[0]);
    const wait = Math.max(0, 1 - o.clock / (SEEK * 0.86));
    sector.current!.scale.setScalar(here);
    sector.current!.rotation.z = at - wait * (3.4 + w.k * 5) - 0.14;
    const read = wait < 0.06 ? 1 : 0;
    spark.current!.scale.setScalar(0.4 + read * 1.1);
    cursor.current!.position.x = (o.head / (TRACKS - 1) - 0.5) * RAIL;
    QUEUE.forEach((t, i) => {
      const n = o.order.indexOf(t);
      const m = pegs.current[i]!;
      (m.material as THREE.MeshBasicMaterial).color.copy(n < o.step ? DONE : n === o.step ? tone.copy(IDLE).lerp(HOT, 0.4 + 0.6 * k) : IDLE);
      m.position.y = n < o.step ? 0.43 : 0.52;
    });
  });
  return (
    <group>
      <Forged name="disk-stand" make={forgeStand} />
      <group position={[0, 2.35, 0.12]} rotation={[-0.79, 0, 0]} scale={0.96}>
        <Forged name="disk-base" make={forgeBase} />
        <group position={[HUB[0], HUB[1], TOP]}>
          <group ref={disc}>
            {[-0.18, 0].map((z) => (
              <mesh key={z} position={[0, 0, z]} rotation={[Math.PI / 2, 0, 0]} material={z ? material('steel') : polish} castShadow receiveShadow raycast={() => undefined}>
                <cylinderGeometry args={[PLATTER, PLATTER, 0.05, 96]} />
              </mesh>
            ))}
            <Forged name="disk-hub" make={forgeHub} />
          </group>
          <mesh ref={track} position={[0, 0, 0.034]} material={trackMat} raycast={() => undefined}><ringGeometry args={[0.985, 1.015, 128]} /></mesh>
          <mesh ref={sector} position={[0, 0, 0.04]} material={lamp('#ffc65a', 1.8)} raycast={() => undefined}><ringGeometry args={[0.965, 1.045, 24, 1, 0, 0.3]} /></mesh>
        </group>
        <group ref={arm} position={[PIVOT[0], PIVOT[1], TOP]}>
          <Forged name="disk-arm" make={forgeArm} />
          <mesh ref={spark} position={[ARM, 0, 0.13]} material={lamp('#ffd98a', 2.6)} raycast={() => undefined}><sphereGeometry args={[0.06, 16, 12]} /></mesh>
        </group>
      </group>
      <group position={[0, 0, 3.0]} rotation={[0.12, 0, 0]}>
        <Forged name="disk-rail" make={forgeRail} />
        {QUEUE.map((t, i) => (
          <mesh key={t} ref={(m) => void (pegs.current[i] = m)} position={[(t / (TRACKS - 1) - 0.5) * RAIL, 0.5, -0.02]} raycast={() => undefined}>
            <cylinderGeometry args={[0.085, 0.085, 0.24, 20]} />
            <meshBasicMaterial toneMapped={false} />
          </mesh>
        ))}
        <group ref={cursor}>
          <mesh position={[0, 0.48, 0.3]} rotation={[Math.PI, 0, 0]} material={material('enamel')} castShadow raycast={() => undefined}><coneGeometry args={[0.13, 0.26, 4]} /></mesh>
        </group>
      </group>
    </group>
  );
}
