import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import { useParts } from '../../../../platform/three/kit/useParts.ts';
import { rng } from '../../../../platform/three/textures.ts';
import { BENCH_Z, STEP, WALL_Z } from './layout.ts';

const M = new THREE.Matrix4();
const C = new THREE.Color();

/** Glazed tiles up to eye height, as in rooms where things get spilled. One draw for the whole wall. */
function Tiles({ x0, x1 }: { x0: number; x1: number }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const [tw, th] = [1.5, 0.75];
  const cols = Math.ceil((x1 - x0) / tw);
  const rows = 6;
  useLayoutEffect(() => {
    const r = rng(41);
    const mesh = ref.current!;
    for (let i = 0; i < cols * rows; i += 1) {
      const row = Math.floor(i / cols);
      mesh.setMatrixAt(i, M.makeTranslation(x0 + ((i % cols) + (row % 2 ? 0.5 : 0)) * tw, th * (row + 0.5) - 0.1, WALL_Z));
      mesh.setColorAt(i, C.set('#51686a').multiplyScalar(0.86 + r() * 0.28));
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor!.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [x0, cols]);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, cols * rows]} material={tile} receiveShadow>
      <boxGeometry args={[tw - 0.035, th - 0.035, 0.12]} />
    </instancedMesh>
  );
}
const tile = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.36, clearcoat: 0.6, clearcoatRoughness: 0.2, envMapIntensity: 0.7 });
const plaster = new THREE.MeshStandardMaterial({ color: '#5d6b6c', roughness: 0.95 });

const CORDS = ['#b0453a', '#2f6f8f', '#d2a23c', '#3d7d5a', '#d8d2c4', '#26292c'];

/** Test leads hanging from a rail: the lab's oldest decoration. */
function LeadRack({ x }: { x: number }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const n = 26;
  const geometry = useMemo(() => {
    const path = new THREE.CatmullRomCurve3([[-0.16, 0, 0], [-0.19, -1.1, 0.03], [-0.13, -2.05, 0.05], [0, -2.3, 0.06], [0.13, -2.05, 0.05], [0.19, -1.1, 0.03], [0.16, 0, 0]].map((p) => new THREE.Vector3(...p)));
    return new THREE.TubeGeometry(path, 24, 0.045, 6);
  }, []);
  useLayoutEffect(() => {
    const r = rng(7 + Math.round(x));
    const mesh = ref.current!;
    for (let i = 0; i < n; i += 1) {
      const s = 0.7 + r() * 0.42;
      M.makeRotationZ((r() - 0.5) * 0.06).scale(new THREE.Vector3(1, s, 1)).setPosition((i - (n - 1) / 2) * 0.27, 0, 0.16 + r() * 0.08);
      mesh.setMatrixAt(i, M);
      mesh.setColorAt(i, C.set(CORDS[Math.floor(r() * CORDS.length)]));
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor!.needsUpdate = true;
    mesh.computeBoundingSphere();
    return () => geometry.dispose();
  }, [geometry, x]);
  return (
    <group position={[x, 6.6, WALL_Z + 0.16]}>
      <Block mat="walnut" tint="#8f7354" size={[n * 0.27 + 0.6, 0.36, 0.14]} position={[0, 0.05, 0]} />
      <instancedMesh ref={ref} args={[geometry, cord, n]} castShadow receiveShadow />
    </group>
  );
}
const cord = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.5 });

/** The frames of the high windows. They only throw their shadow. */
function WindowFrames({ stops }: { stops: number }) {
  return (
    <group>
      {Array.from({ length: stops }, (_, i) => (
        // square to the sun, so the bars fall as a clean window and not as a lattice
        <group key={i} position={[i * STEP - 9.6, 12.2, 4]} rotation={[0, Math.atan2(15.4, -8.6), 0]}>
          {[-4.4, 3.6].map((x) => (
            <mesh key={x} position={[x, 0, 0]} castShadow material={frame}>
              <boxGeometry args={[0.26, 12, 0.2]} />
            </mesh>
          ))}
          {[-0.4].map((y) => (
            <mesh key={y} position={[0, y, 0]} castShadow material={frame}>
              <boxGeometry args={[14.4, 0.26, 0.2]} />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}
// on a wide stage they would stand in the picture: nothing of them is drawn but the shadow
const frame = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });

export const DRAWER = { w: 1.5, h: 0.78 } as const;

/** Small steel drawers for parts, stacked against the wall. */
function Drawers({ x, cols, rows, seed }: { x: number; cols: number; rows: number; seed: number }) {
  const fronts = useRef<THREE.InstancedMesh>(null);
  const pulls = useRef<THREE.InstancedMesh>(null);
  const cards = useRef<THREE.InstancedMesh>(null);
  const n = cols * rows;
  useLayoutEffect(() => {
    const r = rng(seed);
    for (let i = 0; i < n; i += 1) {
      const px = ((i % cols) - (cols - 1) / 2) * DRAWER.w;
      const py = (Math.floor(i / cols) + 0.5) * DRAWER.h + 0.12;
      const out = r() > 0.93 ? 0.34 : 0;
      fronts.current!.setMatrixAt(i, M.makeTranslation(px, py, 0.62 + out));
      cards.current!.setMatrixAt(i, M.makeTranslation(px, py + 0.12, 0.695 + out));
      pulls.current!.setMatrixAt(i, M.makeTranslation(px, py - 0.16, 0.73 + out));
      cards.current!.setColorAt(i, C.set('#e6ddc6').multiplyScalar(0.8 + r() * 0.25));
    }
    for (const m of [fronts.current!, pulls.current!, cards.current!]) {
      m.instanceMatrix.needsUpdate = true;
      m.computeBoundingSphere();
    }
    cards.current!.instanceColor!.needsUpdate = true;
  }, [cols, n, seed]);
  return (
    <group position={[x, 0, WALL_Z + 0.75]}>
      <Block mat="enamel" tint="#3f5154" size={[cols * DRAWER.w + 0.2, rows * DRAWER.h + 0.24, 1.2]} position={[0, (rows * DRAWER.h + 0.24) / 2, 0]} bevel={0.05} />
      <instancedMesh ref={fronts} args={[undefined, undefined, n]} material={material('enamel', '#5c7276')} castShadow receiveShadow>
        <boxGeometry args={[DRAWER.w - 0.08, DRAWER.h - 0.08, 0.12]} />
      </instancedMesh>
      <instancedMesh ref={cards} args={[undefined, undefined, n]} material={material('paper', '#ffffff')}>
        <boxGeometry args={[0.8, 0.24, 0.02]} />
      </instancedMesh>
      <instancedMesh ref={pulls} args={[undefined, undefined, n]} material={material('brass')} castShadow>
        <boxGeometry args={[0.44, 0.08, 0.12]} />
      </instancedMesh>
    </group>
  );
}

/** A lamp on a gooseneck, bent over the player's right hand. The set's one warm light sits in its shade. */
function Gooseneck({ x }: { x: number }) {
  const neck = useParts(() => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[9.2, 0.3, 1.6], [9.5, 3.4, 1.9], [9.2, 5.9, 2.8], [8.3, 6.9, 4], [7.55, 6.55, 5]].map((p) => new THREE.Vector3(...p))), 40, 0.11, 10));
  return (
    <group position={[x, 0, 0]}>
      <mesh geometry={neck} material={material('blackSteel')} castShadow />
      <mesh material={material('iron')} position={[9.2, 0.14, 1.6]} castShadow receiveShadow>
        <cylinderGeometry args={[0.95, 1.05, 0.28, 36]} />
      </mesh>
      <group position={[7.4, 6.35, 5.25]} rotation={[0.5, 0, 0.35]}>
        <mesh material={shade} castShadow>
          <coneGeometry args={[0.95, 1.15, 36, 1, true]} />
        </mesh>
        <mesh position={[0, -0.32, 0]} material={bulb}>
          <sphereGeometry args={[0.3, 20, 14]} />
        </mesh>
      </group>
    </group>
  );
}
const shade = new THREE.MeshPhysicalMaterial({ color: '#24544a', roughness: 0.35, clearcoat: 0.8, side: THREE.DoubleSide });
const bulb = new THREE.MeshBasicMaterial({ color: '#ffe4ba', toneMapped: false });

/** Bench, wall and light fittings along `stops` places. */
export function Room({ stops }: { stops: number }) {
  const x0 = -24;
  const x1 = (stops - 1) * STEP + 26;
  const mid = (x0 + x1) / 2;
  const depth = BENCH_Z[1] - BENCH_Z[0];
  return (
    <group>
      <Block mat="beech" tint="#8d7258" size={[x1 - x0, 0.6, depth]} position={[mid, -0.3, (BENCH_Z[0] + BENCH_Z[1]) / 2]} cast={false} />
      <Block mat="aluminium" size={[x1 - x0, 0.66, 0.16]} position={[mid, -0.3, BENCH_Z[1] + 0.06]} cast={false} />
      <mesh position={[mid, 8, WALL_Z - 0.12]} material={plaster} receiveShadow>
        <boxGeometry args={[x1 - x0 + 40, 24, 0.1]} />
      </mesh>
      <Tiles x0={x0} x1={x1} />
      <Block mat="enamel" tint="#2f4446" size={[x1 - x0, 0.2, 0.26]} position={[mid, 4.5, WALL_Z + 0.02]} />
      <WindowFrames stops={stops} />
      {Array.from({ length: stops }, (_, i) => (
        <group key={i}>
          <Block mat="felt" tint="#3a4750" size={[15.2, 0.09, 21.6]} position={[i * STEP, 0.045, -0.7]} bevel={0.04} cast={false} />
          <Gooseneck x={i * STEP} />
          <LeadRack x={i * STEP + 9.4} />
          <Drawers x={i * STEP - 9.4} cols={4} rows={5} seed={3 + i} />
        </group>
      ))}
    </group>
  );
}
