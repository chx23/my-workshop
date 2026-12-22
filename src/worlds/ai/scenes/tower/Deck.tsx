import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import { Drawers, nightSky } from '../observatory/Shell.tsx';
import { BENCH, STATIONS } from './layout.ts';

/** The dome seen from inside: boarded vault, brass-edged slits standing open to the night, a telescope at each. */
const FLOOR = -3.4;
const X0 = -34;
const X1 = 112;
const SLIT = [-1.9, 6.1] as const;
/** The vault runs along x. `a` climbs from the back wall to overhead. */
const vault = (a: number, r = 1): readonly [number, number] => [3 - 12.4 * r * Math.cos(a), 0.4 + 12.6 * r * Math.sin(a)];
const A0 = 0.06;
const A1 = 1.75;

function boards(x0: number, x1: number, r = 1): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(1, 1, 1, 26);
  const p = g.attributes.position as THREE.BufferAttribute;
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i += 1) {
    const a = A0 + (p.getY(i) + 0.5) * (A1 - A0);
    const [z, y] = vault(a, r);
    uv.setXY(i, r > 1 ? p.getX(i) + 0.5 : ((p.getX(i) + 0.5) * (x1 - x0)) / 5, r > 1 ? (a - A0) / 1.2 : (a * 12) / 5);
    p.setXYZ(i, x0 + (p.getX(i) + 0.5) * (x1 - x0), y, z);
  }
  g.computeVertexNormals();
  return g;
}

const ARC = new THREE.CatmullRomCurve3(Array.from({ length: 14 }, (_, i) => {
  const [z, y] = vault(A0 + (i / 13) * (A1 - A0), 0.985);
  return new THREE.Vector3(0, y, z);
}));
const RIB = new THREE.TubeGeometry(ARC, 26, 0.15, 6);
const EDGE = new THREE.TubeGeometry(ARC, 40, 0.09, 8);
const WALLS = [X0, ...STATIONS.flatMap((s) => [s + SLIT[0], s + SLIT[1]]), X1].reduce<THREE.BufferGeometry[]>((all, x, i, list) => (i % 2 ? [...all, boards(list[i - 1], x)] : all), []);
const SKIES = STATIONS.map((s) => boards(s + SLIT[0] - 1, s + SLIT[1] + 1, 1.05));
const night = new THREE.MeshBasicMaterial({ color: '#aab4cf', toneMapped: false, side: THREE.DoubleSide });
const lining = new THREE.MeshStandardMaterial({ color: '#66799a', roughness: 0.85, side: THREE.DoubleSide });

export function Deck() {
  useMemo(() => {
    night.map = nightSky();
    night.needsUpdate = true;
  }, []);
  const ribs = useMemo(() => {
    const all: number[] = [];
    for (let x = X0; x <= X1; x += 3.25) if (!STATIONS.some((s) => x > s + SLIT[0] - 0.4 && x < s + SLIT[1] + 0.4)) all.push(x);
    return all;
  }, []);
  const mesh = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    ribs.forEach((x, i) => mesh.current!.setMatrixAt(i, m.makeTranslation(x, 0, 0)));
    mesh.current!.instanceMatrix.needsUpdate = true;
    mesh.current!.computeBoundingSphere();
  }, [ribs]);
  const mid = (X0 + X1) / 2;
  const w = BENCH.x1 - BENCH.x0;
  const bx = (BENCH.x0 + BENCH.x1) / 2;
  const bz = (BENCH.z0 + BENCH.z1) / 2;
  const d = BENCH.z1 - BENCH.z0;
  return (
    <group>
      <mesh position={[mid, FLOOR, 6]} rotation={[-Math.PI / 2, 0, 0]} material={material('walnut', '#a98a6a')} receiveShadow>
        <planeGeometry args={[X1 - X0, 34]} />
      </mesh>
      {WALLS.map((g, i) => (
        <mesh key={i} geometry={g} material={lining} receiveShadow />
      ))}
      {SKIES.map((g, i) => (
        <mesh key={i} geometry={g} material={night} />
      ))}
      <instancedMesh ref={mesh} args={[RIB, material('walnut', '#8a6b4d'), ribs.length]} />
      {STATIONS.flatMap((s) => [s + SLIT[0], s + SLIT[1]]).map((x) => (
        <mesh key={x} geometry={EDGE} position={[x, 0, 0]} material={material('brass')} />
      ))}
      <mesh position={[mid, -1.0, -9.1]} material={lining} receiveShadow>
        <planeGeometry args={[X1 - X0, 5]} />
      </mesh>
      <Drawers x0={X0} x1={X1} y={-2.2} z={-8.2} />
      {STATIONS.map((s) => (
        <Telescope key={s} x={s + 2.6} />
      ))}
      <Block mat="walnut" tint="#a98362" size={[w, 0.4, d]} position={[bx, -0.2, bz]} bevel={0.08} />
      <Block mat="brass" size={[w + 0.05, 0.07, 0.1]} position={[bx, -0.09, BENCH.z1 + 0.02]} cast={false} />
      {STATIONS.map((s) => (
        <Block key={s} mat="felt" tint="#36485c" size={[19.6, 0.03, 11.6]} position={[s + 1.4, 0.012, bz + 0.1]} bevel={0.01} cast={false} />
      ))}
    </group>
  );
}

/** A brass refractor on an equatorial mount, pointing out through the slit. */
function Telescope({ x }: { x: number }) {
  return (
    <group position={[x, -0.6, -7.2]}>
      <Block mat="iron" size={[1.1, 1.6, 1.1]} position={[0, 0.9, 0]} bevel={0.08} />
      <mesh material={material('iron')} position={[0, 2.4, 0]} castShadow>
        <cylinderGeometry args={[0.3, 0.46, 2.2, 28]} />
      </mesh>
      <group position={[0, 3.7, 0]} rotation={[0, 0, -0.62]}>
        <mesh material={material('brass')} castShadow>
          <cylinderGeometry args={[0.34, 0.34, 1.5, 32]} />
        </mesh>
        <mesh material={material('brass', '#e6c37d')} position={[0, 0.55, 0]}>
          <torusGeometry args={[0.95, 0.07, 10, 64]} />
        </mesh>
        <mesh material={material('enamel', '#e9dfc6')} position={[0, 0.55, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.9, 0.9, 0.05, 56]} />
        </mesh>
        <group position={[0.1, 1.25, 0.2]} rotation={[-0.5, 0, 0.18]}>
          <mesh material={material('brass')} castShadow position={[0, 0.7, 0]}>
            <cylinderGeometry args={[0.46, 0.38, 5.2, 40]} />
          </mesh>
          {[-1.7, 0.2, 2.2, 3.1].map((y) => (
            <mesh key={y} material={material('brass', '#8d6a35')} position={[0, y, 0]}>
              <cylinderGeometry args={[0.52, 0.5, 0.18, 40]} />
            </mesh>
          ))}
          <mesh material={material('blackSteel')} position={[0, -2.1, 0]}>
            <cylinderGeometry args={[0.18, 0.18, 0.7, 24]} />
          </mesh>
        </group>
      </group>
    </group>
  );
}
