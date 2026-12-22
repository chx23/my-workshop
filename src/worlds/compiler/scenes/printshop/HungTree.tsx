import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { material } from '../../../../platform/three/kit/materials.ts';
import type { TreeNode } from '../../../../platform/relics.ts';
import { glyph } from '../pipelineLayout.ts';
import { FACES, Result, TypeBlock, rodGeometry, setRod } from './parts.tsx';

interface Spot {
  readonly tree: TreeNode;
  readonly op: string;
  readonly leaf: boolean;
  readonly at: readonly [number, number, number];
  readonly parent: number | null;
}

/** A finished syntax tree hung in a frame `width` wide, root on top. */
function layHungTree(tree: TreeNode, width: number, height: number): Spot[] {
  const raw: { tree: TreeNode; op: string; leaf: boolean; x: number; d: number; parent: number | null }[] = [];
  let leaf = 0;
  let deep = 0;
  const visit = (t: TreeNode, d: number, parent: number | null): number => {
    const i = raw.push({ tree: t, op: t.op, leaf: !t.kids.length, x: 0, d, parent }) - 1;
    deep = Math.max(deep, d);
    const xs = t.kids.map((k) => visit(k, d + 1, i));
    raw[i].x = xs.length ? (xs[0] + xs[xs.length - 1]) / 2 : leaf++;
    return raw[i].x;
  };
  visit(tree, 0, null);
  const dx = Math.min(0.95, width / Math.max(1, leaf - 1));
  const dy = Math.min(1.1, height / Math.max(1, deep));
  return raw.map((n) => ({ tree: n.tree, op: n.op, leaf: n.leaf, parent: n.parent, at: [(n.x - (leaf - 1) / 2) * dx, -n.d * dy, 0] as const }));
}

export function HungTree({ tree, position, width, height, scale = 1, worth, covered = false }: {
  tree: TreeNode;
  position: readonly [number, number, number];
  width: number;
  height: number;
  scale?: number;
  /** What a part of the tree comes to, hung beside every sum. */
  worth?: (t: TreeNode) => string;
  covered?: boolean;
}) {
  const spots = useMemo(() => layHungTree(tree, width / scale, height / scale), [tree, width, height, scale]);
  const rods = useRef<THREE.Group>(null);
  useLayoutEffect(() => {
    const [a, b] = [new THREE.Vector3(), new THREE.Vector3()];
    let k = 0;
    for (const s of spots) if (s.parent !== null) setRod(rods.current!.children[k++], a.set(...spots[s.parent].at).setZ(-0.1), b.set(...s.at).setZ(-0.1));
  }, [spots]);
  return (
    <group position={[...position]} scale={scale}>
      <group ref={rods}>
        {spots.map((s, i) => (s.parent === null ? null : <mesh key={i} geometry={rodGeometry} material={material('brass')} castShadow />))}
      </group>
      {spots.map((s, i) => (
        <group key={i} position={[...s.at]}>
          <TypeBlock text={glyph(s.op)} width={Math.max(0.56, s.op.length * 0.2 + 0.2)} height={0.52} size={s.op.length > 2 ? 0.32 : 0.44} face={s.leaf ? (/^\d/.test(s.op) ? FACES.number : FACES.ident) : FACES.operator} />
          {worth && (i === 0 || !s.leaf) ? <Result value={worth(s.tree)} top={i === 0} covered={covered} at={i === 0 ? [0, 0.5, 0.06] : [0.62, 0.02, 0.06]} /> : null}
        </group>
      ))}
    </group>
  );
}
