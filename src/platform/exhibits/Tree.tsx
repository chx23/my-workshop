import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { material } from '../three/kit/materials.ts';
import { Forged, type Forge } from './forge.tsx';
import { alphaBeta, BRANCH, DEPTH, leafValues, TWIGS } from './prune.ts';
import { ramp, type ExhibitProps } from './wake.ts';

const GAP = 0.86, BEAD = 0.31, FLOOR = 0.66, PITCH = 0.5;
/** Beads already on the rods, bottom up: 1 dark, 2 light. Black and white alternate; no line of four yet. */
const RODS: readonly (readonly number[])[] = [
  [1, 2], [2], [1, 2, 1], [2],
  [1], [2, 1, 2], [1, 1], [2, 1],
  [2, 1], [1, 2], [2, 1, 1], [1],
  [1], [2, 2], [1], [2, 1],
];
const TARGET = 9;
const rodAt = (i: number): [number, number] => [((i % 4) - 1.5) * GAP, (Math.floor(i / 4) - 1.5) * GAP];

function forgeRack(f: Forge) {
  f.block('walnut', [4.1, 0.34, 4.1], [0, 0.19, 0], { r: 0.09 });
  f.block('blackSteel', [3.76, 0.05, 3.76], [0, 0.375, 0], { r: 0.02 });
  for (const s of [-1, 1]) {
    f.block('brass', [3.84, 0.05, 0.05], [0, 0.39, s * 1.9], { r: 0.012 });
    f.block('brass', [0.05, 0.05, 3.84], [s * 1.9, 0.39, 0], { r: 0.012 });
  }
  RODS.forEach((beads, i) => {
    const [x, z] = rodAt(i);
    f.rod('steel', 0.055, 2.36, [x, 0.4 + 1.18, z]);
    f.ball('steel', 0.055, [x, 2.76, z]);
    f.turned('brass', [[0, 0.07], [0.12, 0.07], [0.17, 0.03], [0.17, 0]], [x, 0.4, z], { sides: 24 });
    beads.forEach((b, k) => bead(f, b, [x, FLOOR + k * PITCH, z]));
  });
}
function bead(f: Forge, side: number, at: [number, number, number]) {
  const p: [number, number][] = [[0.07, 0.235]];
  for (let k = 0; k <= 12; k += 1) {
    const a = Math.PI / 2 - (k / 12) * Math.PI;
    p.push([0.075 + (BEAD - 0.075) * Math.cos(a) ** 0.8, 0.235 * Math.sin(a)]);
  }
  p.push([0.07, -0.235]);
  f.turned(side === 1 ? 'enamel' : 'ceramic', p, at, { sides: 28, tint: side === 1 ? '#a8382a' : '#efe4cc' });
}

const SEARCH = alphaBeta(leafValues(12));
/** The tree grows out of the rack like a crown: each depth a wider, higher ring. */
const RINGS = [[0, 3.35], [1.25, 4.3], [2.55, 5.35], [3.6, 6.5]] as const;
const SPOTS = TWIGS.map((t) => {
  let a = 0;
  for (let n = t; n.parent >= 0; n = TWIGS[n.parent]) a += ((n.nth - (BRANCH - 1) / 2) * Math.PI * 2) / BRANCH ** n.level * (n.level === 1 ? 1 : 0.92);
  const [r, y] = RINGS[t.level];
  return new THREE.Vector3(Math.sin(a) * r, y + (t.level === DEPTH ? 0.24 * Math.cos(a * 3) : 0), Math.cos(a) * r);
});
const RANK = new Map(SEARCH.order.map((id, i) => [id, i]));
const LINE = new Set(SEARCH.line);
const node = new THREE.MeshBasicMaterial({ toneMapped: false });
const edge = new THREE.MeshBasicMaterial({ toneMapped: false });
const SLEEP = new THREE.Color('#2f6f78'), SEEN = new THREE.Color('#58d3e0').multiplyScalar(1.15), HEAD = new THREE.Color('#ffffff').multiplyScalar(1.9), GONE = new THREE.Color('#2a2c33'), GOLD = new THREE.Color('#ffc04f').multiplyScalar(2.1);
const SPEED = 9, LOOP = SEARCH.order.length / SPEED + 5.5;

/** Four in a row in three dimensions, and the tree of moves the machine thinks through before it drops a bead. */
export function TreeExhibit({ wake }: ExhibitProps) {
  const nodes = useRef<THREE.InstancedMesh>(null), edges = useRef<THREE.InstancedMesh>(null), crown = useRef<THREE.Group>(null), drop = useRef<THREE.Group>(null);
  const tools = useMemo(() => ({ m: new THREE.Matrix4(), q: new THREE.Quaternion(), up: new THREE.Vector3(0, 1, 0), dir: new THREE.Vector3(), mid: new THREE.Vector3(), size: new THREE.Vector3(), c: new THREE.Color(), set: false }), []);
  useEffect(() => {
    nodes.current!.frustumCulled = edges.current!.frustumCulled = false;
  }, []);
  useFrame((_, raw) => {
    const w = wake.current;
    if (!w.live && tools.set) return;
    tools.set = true;
    const { m, q, up, dir, mid, size, c } = tools;
    const still = w.since > 50;
    if (!still) crown.current!.rotation.y += Math.min(raw, 0.05) * (0.1 + 0.16 * w.k);
    const t = still ? 40 : w.since % LOOP;
    const reached = t * SPEED;
    const settled = ramp(t, SEARCH.order.length / SPEED, SEARCH.order.length / SPEED + 0.7);
    const fade = still ? 1 : 1 - ramp(t, LOOP - 0.8, LOOP);
    const pulse = (w.t * 0.7) % (DEPTH + 1.6);
    for (const twig of TWIGS) {
      const rank = RANK.get(twig.id);
      const gone = rank === undefined;
      const age = gone ? 0 : reached - rank;
      const lit = gone ? 0 : THREE.MathUtils.clamp(age * 0.8, 0, 1);
      c.copy(SLEEP);
      if (LINE.has(twig.id)) c.lerp(GOLD, 0.35 * Math.max(0, 1 - Math.abs(pulse - twig.level) * 1.2) * (1 - w.k));
      if (gone) c.lerp(GONE, w.k * settled * fade);
      else {
        c.lerp(SEEN, w.k * lit * fade);
        c.lerp(HEAD, w.k * lit * Math.max(0, 1 - age / 5) * fade);
        if (LINE.has(twig.id)) c.lerp(GOLD, w.k * settled * fade);
      }
      const p = SPOTS[twig.id];
      const strong = LINE.has(twig.id) ? w.k * settled * fade : 0;
      const r = [0.17, 0.135, 0.1, 0.075][twig.level] * (1 + 0.45 * strong) * (gone ? 1 - 0.5 * w.k * settled : 1);
      m.makeScale(r, r, r).setPosition(p);
      nodes.current!.setMatrixAt(twig.id, m);
      nodes.current!.setColorAt(twig.id, c);
      if (twig.parent < 0) {
        m.makeScale(0, 0, 0);
      } else {
        const a = SPOTS[twig.parent];
        dir.subVectors(p, a);
        const len = dir.length();
        // a cut branch ends half way: nobody went to look what is at its end
        const reach = gone ? 1 - 0.62 * w.k * settled * fade : 1;
        mid.copy(a).addScaledVector(dir, reach / 2);
        q.setFromUnitVectors(up, dir.normalize());
        const thick = [0, 0.03, 0.022, 0.014][twig.level] * (1 + 1.3 * strong);
        m.compose(mid, q, size.set(thick, len * reach, thick));
      }
      edges.current!.setMatrixAt(twig.id, m);
      edges.current!.setColorAt(twig.id, c.multiplyScalar(0.62));
    }
    for (const mesh of [nodes.current!, edges.current!]) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor!.needsUpdate = true;
    }
    // the chosen bead falls once the search has settled
    const fall = ramp(t, SEARCH.order.length / SPEED + 0.8, SEARCH.order.length / SPEED + 1.35) ** 2 * w.k * fade;
    const [x, z] = rodAt(TARGET);
    drop.current!.position.set(x, THREE.MathUtils.lerp(3.35 + 0.05 * Math.sin(w.t * 1.6), FLOOR + RODS[TARGET].length * PITCH, fall), z);
  });
  return (
    <group rotation={[0, 0.42, 0]}>
      <Forged name="rack" make={forgeRack} />
      <group ref={drop}><Forged name="bead" make={(f) => bead(f, 1, [0, 0, 0])} /></group>
      <group ref={crown}>
        <instancedMesh ref={nodes} args={[undefined, node, TWIGS.length]} raycast={() => undefined}><sphereGeometry args={[1, 18, 14]} /></instancedMesh>
        <instancedMesh ref={edges} args={[undefined, edge, TWIGS.length]} raycast={() => undefined}><cylinderGeometry args={[1, 1, 1, 8]} /></instancedMesh>
      </group>
      <mesh position={[0, 0.02, 0]} material={material('blackSteel')} receiveShadow raycast={() => undefined}><cylinderGeometry args={[3.1, 3.1, 0.04, 72]} /></mesh>
    </group>
  );
}
