import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Block, blockGeometry } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import { Dressing, Proofs, type Wall } from './Dressing.tsx';
import { GAP } from './layout.ts';

const WALL_Z = -1.55;

/** Many equal castings in one draw call. */
export function Many({ at, size, bevel = 0.03, mat, tint, cast = false }: {
  at: readonly (readonly [number, number, number])[];
  size: readonly [number, number, number];
  bevel?: number;
  mat: Parameters<typeof material>[0];
  tint?: string;
  cast?: boolean;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    at.forEach((p, i) => ref.current!.setMatrixAt(i, m.makeTranslation(p[0], p[1], p[2])));
    ref.current!.instanceMatrix.needsUpdate = true;
    ref.current!.computeBoundingSphere();
  }, [at]);
  return <instancedMesh key={at.length} ref={ref} args={[blockGeometry(size[0], size[1], size[2], bevel), material(mat, tint), at.length]} castShadow={cast} receiveShadow />;
}

/** The wall of type cases: every drawer holds one alphabet. */
function CaseWall({ x0, x1 }: { x0: number; x1: number }) {
  const w = 2.3;
  const h = 0.56;
  const cols = Math.ceil((x1 - x0) / w);
  const cells = Array.from({ length: cols * 19 }, (_, i) => [x0 + ((i % cols) + 0.5) * w, -1.4 + (Math.floor(i / cols) + 0.5) * h] as const);
  return (
    <group>
      <Block mat="walnut" tint="#2f251c" size={[x1 - x0, 10.4, 0.2]} position={[(x0 + x1) / 2, 4.6, WALL_Z - 0.2]} cast={false} />
      <Many mat="walnut" tint="#8d6b4e" size={[w - 0.09, h - 0.07, 0.16]} bevel={0.025} at={cells.map(([x, y]) => [x, y, WALL_Z])} />
      <Many mat="paper" tint="#75664a" size={[0.62, 0.15, 0.03]} bevel={0.01} at={cells.map(([x, y]) => [x, y + 0.13, WALL_Z + 0.09])} />
      <Many mat="brass" tint="#b08d55" size={[0.5, 0.11, 0.08]} bevel={0.035} at={cells.map(([x, y]) => [x, y - 0.08, WALL_Z + 0.11])} />
    </group>
  );
}

/** Glazed bricks, laid in bond: the machine room is washed down every evening. */
function TileWall({ x0, x1 }: { x0: number; x1: number }) {
  const w = 1.0;
  const h = 0.42;
  const cols = Math.ceil((x1 - x0) / w) + 1;
  const cells = Array.from({ length: cols * 25 }, (_, i) => {
    const row = Math.floor(i / cols);
    return [x0 + ((i % cols) + (row % 2) / 2) * w, -1.4 + (row + 0.5) * h, WALL_Z - 0.9] as const;
  });
  return (
    <group>
      <Block mat="plastic" tint="#131917" size={[x1 - x0, 11, 0.2]} position={[(x0 + x1) / 2, 4, WALL_Z - 1.02]} cast={false} />
      <Many mat="ceramic" tint="#4c675a" size={[w - 0.035, h - 0.035, 0.12]} bevel={0.02} at={cells} />
    </group>
  );
}

/** Limewashed wall of the press room, with fresh sheets drying on lines. */
function PlasterWall({ x0, x1 }: { x0: number; x1: number }) {
  const n = Math.floor((x1 - x0) / 1.75);
  const sheets = useMemo(() => Array.from({ length: n * 3 }, (_, i) => [x0 + ((i % n) + 0.5) * 1.75, 9.3 - Math.floor(i / n) * 2.75, WALL_Z - 0.35] as const), [n, x0]);
  return (
    <group>
      <Block mat="ceramic" tint="#5c5041" size={[x1 - x0, 11, 0.2]} position={[(x0 + x1) / 2, 4, WALL_Z - 0.9]} cast={false} />
      {[0, 1, 2].map((i) => (
        <Block key={i} mat="iron" tint="#2b2620" size={[x1 - x0, 0.03, 0.03]} position={[(x0 + x1) / 2, 10.36 - i * 2.75, WALL_Z - 0.33]} cast={false} />
      ))}
      <Proofs at={sheets} />
      <Many mat="walnut" tint="#8a6a4c" size={[0.09, 0.22, 0.08]} at={sheets.map(([x, y, z]) => [x, y + 1.0, z + 0.03])} />
    </group>
  );
}

export function Room({ stations, wall }: { stations: number; wall: Wall }) {
  const x0 = -GAP * 0.6;
  const x1 = GAP * (stations - 1) + GAP * 0.6;
  return (
    <group>
      <Block mat="walnut" tint="#7a5b42" size={[x1 - x0, 0.4, 10]} position={[(x0 + x1) / 2, -1.9, 3]} cast={false} />
      {Array.from({ length: stations }, (_, i) => (
        <group key={i} position={[i * GAP, 0, 0]}>
          <Dressing wall={wall} />
        </group>
      ))}
      {wall === 'cases' ? <CaseWall x0={x0} x1={x1} /> : wall === 'tiles' ? <TileWall x0={x0} x1={x1} /> : <PlasterWall x0={x0} x1={x1} />}
    </group>
  );
}
