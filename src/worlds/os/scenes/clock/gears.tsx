import { useFrame } from '@react-three/fiber';
import { createContext, useContext, useRef, type ReactNode } from 'react';
import * as THREE from 'three';
import { material, type MaterialName } from '../../../../platform/three/kit/materials.ts';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { ticked } from './clockMath.ts';

/** The going train: every wheel in the loft is turned by one shared tick. */

const TAU = Math.PI * 2;
/** Tooth pitch in scene units. Two wheels mesh when both use it. */
const PITCH = 0.262;

const Train = createContext<{ readonly current: number }>({ current: 0 });

export function GoingTrain({ children }: { children: ReactNode }) {
  const turn = useRef(0);
  const t = useRef(0);
  useFrame((_, dt) => {
    if (stageBridge.motionReduced()) return;
    t.current += Math.min(dt, 0.05);
    turn.current = ticked(t.current);
  }, -1);
  return <Train.Provider value={turn}>{children}</Train.Provider>;
}
export const useTrain = () => useContext(Train);

const wheels = new Map<string, THREE.BufferGeometry>();
export const radiusOf = (teeth: number) => (teeth * PITCH) / TAU;

/** A spoked wheel with cut teeth, lying in the XY plane. Shared between equal wheels, never disposed. */
export function wheelGeometry(teeth: number, depth: number, spokes: number): THREE.BufferGeometry {
  const key = [teeth, depth, spokes].join();
  const old = wheels.get(key);
  if (old) return old;
  const r = radiusOf(teeth);
  const shape = new THREE.Shape();
  for (let i = 0; i < teeth; i += 1) {
    for (const [step, at] of [[0, r - 0.085], [0.2, r - 0.085], [0.36, r + 0.07], [0.64, r + 0.07], [0.8, r - 0.085]]) {
      const a = ((i + step) * TAU) / teeth;
      const [x, y] = [at * Math.cos(a), at * Math.sin(a)];
      if (i + step === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
  }
  shape.closePath();
  const [hub, rim] = [Math.max(0.16, r * 0.24), r - 0.085 - Math.max(0.1, r * 0.13)];
  if (rim - hub > 0.18) {
    const arm = Math.max(0.05, r * 0.055);
    for (let i = 0; i < spokes; i += 1) {
      const [a0, a1] = [(i * TAU) / spokes, ((i + 1) * TAU) / spokes];
      const [i0, o0] = [Math.asin(Math.min(0.9, arm / hub)), Math.asin(arm / rim)];
      const hole = new THREE.Path();
      hole.absarc(0, 0, rim, a0 + o0, a1 - o0, false);
      hole.absarc(0, 0, hub, a1 - i0, a0 + i0, true);
      hole.closePath();
      shape.holes.push(hole);
    }
  }
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.016, bevelSegments: 1, curveSegments: 10 });
  g.translate(0, 0, -depth / 2);
  // a sliver triangle where a spoke meets the rim has no normal, and one such pixel blacks out the bloom pass
  const n = g.getAttribute('normal') as THREE.BufferAttribute;
  for (let i = 0; i < n.count; i += 1) if (Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) < 0.5) n.setXYZ(i, 0, 0, 1);
  wheels.set(key, g);
  return g;
}

const arbor = new THREE.CylinderGeometry(1, 1, 1, 24);

/** A wheel of the train. `ratio` is in teeth per tick, so meshing wheels take opposite signs of the same number. */
export function Wheel({ position, rotation, teeth, depth = 0.16, spokes = 6, ratio, phase = 0, mat = 'brass', tint, axle = 0.5 }: {
  position: V3;
  rotation?: V3;
  teeth: number;
  depth?: number;
  spokes?: number;
  ratio: number;
  /** In teeth. */
  phase?: number;
  mat?: MaterialName;
  tint?: string;
  axle?: number;
}) {
  const ref = useRef<THREE.Group>(null);
  const train = useTrain();
  useFrame(() => {
    ref.current!.rotation.z = ((train.current * ratio + phase) / teeth) * TAU;
  });
  return (
    <group position={[...position]} rotation={rotation ? [...rotation] : undefined}>
      <group ref={ref}>
        <mesh geometry={wheelGeometry(teeth, depth, spokes)} material={material(mat, tint)} castShadow receiveShadow />
        <mesh geometry={arbor} material={material('blackSteel')} rotation={[Math.PI / 2, 0, 0]} scale={[radiusOf(teeth) * 0.13 + 0.03, axle, radiusOf(teeth) * 0.13 + 0.03]} castShadow />
        <mesh geometry={arbor} material={material('steel')} rotation={[Math.PI / 2, 0, 0]} position={[0, 0, axle / 2]} scale={[0.05, 0.05, 0.05]} />
      </group>
    </group>
  );
}

/** A plain turned shaft between two points. */
export function Shaft({ from, to, radius = 0.09, mat = 'steel' }: { from: V3; to: V3; radius?: number; mat?: MaterialName }) {
  const [a, b] = [new THREE.Vector3(...from), new THREE.Vector3(...to)];
  const d = b.clone().sub(a);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
  return <mesh geometry={arbor} material={material(mat)} position={a.add(b).multiplyScalar(0.5)} quaternion={q} scale={[radius, d.length(), radius]} castShadow receiveShadow />;
}
