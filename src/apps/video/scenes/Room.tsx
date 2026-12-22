import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Block, blockGeometry } from '../../../platform/three/kit/displays.tsx';
import { material, type MaterialName } from '../../../platform/three/kit/materials.ts';
import { useParts } from '../../../platform/three/kit/useParts.ts';
import type { V3 } from '../../../platform/three/primitives.tsx';
import { rng } from '../../../platform/three/textures.ts';
import { PLACES, ROOM } from './layout.ts';

const LENGTH = ROOM.x1 - ROOM.x0, MID = (ROOM.x0 + ROOM.x1) / 2;

/** Repeated blocks of one size and one material, drawn in a single call. */
export function Rows({ at, size, mat, tint, bevel = 0.03, cast = false, turn }: { at: readonly V3[]; size: V3; mat: MaterialName; tint?: string; bevel?: number; cast?: boolean; turn?: readonly V3[] }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1);
    at.forEach((p, i) => ref.current!.setMatrixAt(i, m.compose(new THREE.Vector3(...p), q.setFromEuler(turn ? e.set(...turn[i]) : e.set(0, 0, 0)), one)));
    ref.current!.instanceMatrix.needsUpdate = true;
    ref.current!.computeBoundingSphere();
  }, [at, turn]);
  return <instancedMesh ref={ref} args={[blockGeometry(size[0], size[1], size[2], bevel), material(mat, tint), at.length]} castShadow={cast} receiveShadow />;
}

/** Heavy blackout cloth in deep folds, gathered by hand: no two folds alike. */
function cloth() {
  const n = 1500, high = 22, r = rng(77), at: number[] = [], index: number[] = [], x0 = ROOM.x0 - 10, w = LENGTH + 20;
  const waves = Array.from({ length: 5 }, () => [0.7 + r() * 0.5, r() * 6.3, 0.06 + r() * 0.1] as const);
  for (let i = 0; i <= n; i += 1) {
    const x = x0 + (i / n) * w, phase = x * 3.1 + Math.sin(x * 0.61) * 1.2 + Math.sin(x * 0.23 + 1) * 1.6;
    for (const k of [0, 1, 2]) {
      const open = 0.75 + 0.16 * k;
      let z = Math.sin(phase + 0.12 * k) * 0.34 * open + Math.sin(phase * 2 + 0.7) * 0.07;
      for (const [f, p, a] of waves) z += Math.sin(x * f + p) * a;
      at.push(x + Math.cos(phase) * 0.09, ROOM.floor + high * (1 - k / 2) - 0.2 * (k === 2 ? 1 : 0), ROOM.wall + z);
      if (i < n && k < 2) {
        const a = i * 3 + k;
        index.push(a, a + 1, a + 3, a + 1, a + 4, a + 3);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return { g, m: new THREE.MeshStandardMaterial({ color: '#24505a', roughness: 0.94, metalness: 0, envMapIntensity: 0.6, side: THREE.DoubleSide }) };
}

/** A studio lamp with barn doors, hanging from the truss. */
function Lamp({ position, turn, color }: { position: V3; turn: V3; color: string }) {
  return (
    <group position={[...position]}>
      <Block mat="blackSteel" size={[0.12, 1.1, 0.12]} position={[0, 0.85, 0]} bevel={0.03} />
      <group rotation={[...turn]}>
        <mesh material={material('blackSteel')} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.56, 0.44, 1.05, 32]} />
        </mesh>
        <mesh position={[0, 0, 0.535]}>
          <circleGeometry args={[0.46, 32]} />
          <meshBasicMaterial color={color} toneMapped={false} />
        </mesh>
        {[0, 1, 2].map((i) => (
          <mesh key={i} position={[0, 0, 0.54]}>
            <ringGeometry args={[0.13 + i * 0.12, 0.145 + i * 0.12, 32]} />
            <meshBasicMaterial color="#8a6a3c" toneMapped={false} />
          </mesh>
        ))}
        {[0, 1, 2, 3].map((i) => (
          <group key={i} rotation={[0, 0, (i * Math.PI) / 2]}>
            <Block mat="blackSteel" size={[0.86, 0.5, 0.03]} position={[0, 0.72, 0.72]} rotation={[-0.9, 0, 0]} bevel={0.01} />
          </group>
        ))}
      </group>
    </group>
  );
}

/** The sound stage: dark cloth all round, a lamp truss above, a painted floor with tape marks. */
export function Room() {
  const { g, m } = useParts(cloth);
  const { chords, struts, turns, boards, marks } = useMemo(() => {
    const chords: V3[] = [], struts: V3[] = [], turns: V3[] = [], boards: V3[] = [], marks: V3[] = [];
    for (let x = ROOM.x0; x <= ROOM.x1; x += 8) for (const [y, z] of [[13.4, -3.6], [14.3, -3.6], [13.4, -4.5], [14.3, -4.5]]) chords.push([x, y, z]);
    for (let i = 0, x = ROOM.x0; x <= ROOM.x1; x += 0.9, i += 1) {
      struts.push([x, 13.85, -3.6]);
      turns.push([0, 0, i % 2 ? 0.78 : -0.78]);
    }
    for (let x = ROOM.x0 - 6; x < ROOM.x1 + 8; x += 4) for (let k = 0; k < 5; k += 1) boards.push([x + (k % 2) * 2, ROOM.floor - 0.1, ROOM.wall + 1.2 + k * 2.4]);
    for (const x of Object.values(PLACES)) marks.push([x - 8.4, ROOM.floor + 0.012, 0], [x + 8.4, ROOM.floor + 0.012, 0]);
    return { chords, struts, turns, boards, marks };
  }, []);
  return (
    <group>
      <mesh geometry={g} material={m} receiveShadow />
      <Rows at={boards} size={[3.98, 0.2, 2.38]} mat="walnut" tint="#566069" bevel={0.02} />
      <Rows at={marks} size={[0.7, 0.01, 0.09]} mat="paper" tint="#e0b64e" bevel={0.004} />
      <Rows at={chords} size={[8, 0.11, 0.11]} mat="aluminium" tint="#8c97a3" />
      <Rows at={struts} turn={turns} size={[0.06, 1.3, 0.06]} mat="aluminium" tint="#8c97a3" />
      {Object.values(PLACES).map((x) => (
        <group key={x}>
          <Lamp position={[x - 8.2, 12.1, -3.6]} turn={[0.75, 0.6, 0]} color="#ffe2b0" />
          <Lamp position={[x + 5.6, 12.1, -3.6]} turn={[0.75, -0.35, 0]} color="#ffe2b0" />
        </group>
      ))}
      <Block mat="aluminium" tint="#8c97a3" size={[LENGTH + 20, 0.16, 0.16]} position={[MID, 15.6, ROOM.wall]} cast={false} />
    </group>
  );
}
