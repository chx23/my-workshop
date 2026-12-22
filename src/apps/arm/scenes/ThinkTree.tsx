import { useFrame } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import * as THREE from 'three';
import type { SearchResult } from '../engine/solver.ts';

export interface RoundClock {
  stage: 'idle' | 'scan' | 'read' | 'think' | 'move' | 'end';
  /** Seconds since the stage (or the current push) began. */
  t: number;
  moved: number;
}

const W = 12, H = 3.35;

/** Places the tree like a real one: the start at the foot, every leaf with its own bit of sky. */
function plant(tree: SearchResult['tree']) {
  const n = tree.parent.length;
  const kids: number[][] = Array.from({ length: n }, () => []);
  for (let i = 1; i < n; i += 1) kids[tree.parent[i]].push(i);
  const x = new Float32Array(n);
  let leaf = 0;
  const stack: [number, boolean][] = [[0, false]];
  while (stack.length) {
    const [i, done] = stack.pop()!;
    if (!kids[i].length) x[i] = leaf++;
    else if (done) x[i] = kids[i].reduce((s, k) => s + x[k], 0) / kids[i].length;
    else {
      stack.push([i, true]);
      for (let k = kids[i].length - 1; k >= 0; k -= 1) stack.push([kids[i][k], false]);
    }
  }
  const deep = Math.max(6, ...tree.depth);
  const at = Array.from({ length: n }, (_, i) => {
    const d = tree.depth[i] / deep;
    const spread = Math.min(1, 0.12 + d * 1.5);
    const u = leaf > 1 ? x[i] / (leaf - 1) - 0.5 : 0;
    return new THREE.Vector3(u * W * spread, d * H, -1.1 * Math.cos(u * 2.4) + Math.sin(i * 12.9) * 0.12);
  });
  return at;
}

const DIM = new THREE.Color('#3f5c74'), OPEN = new THREE.Color('#5fd0e8'), GOLD = new THREE.Color('#ffc63d'), HOT = new THREE.Color('#ffffff'), DEAD = new THREE.Color('#ff6f61');

/** The search as it happened: boards appear in the order they were made, then the way home lights up. */
export function ThinkTree({ plan, clock, position, seconds }: { plan: SearchResult; clock: RefObject<RoundClock>; position: readonly [number, number, number]; seconds: number }) {
  const nodes = useRef<THREE.InstancedMesh>(null);
  const group = useRef<THREE.Group>(null);
  const n = plan.tree.parent.length;
  const at = useMemo(() => plant(plan.tree), [plan]);
  const path = useMemo(() => {
    const list: number[] = [];
    for (let i = 0; i < n; i += 1) if (plan.tree.onPath[i]) list.push(i);
    return list.sort((a, b) => plan.tree.depth[a] - plan.tree.depth[b]);
  }, [plan, n]);
  const { twigs, trunk } = useMemo(() => {
    const p = new Float32Array((n - 1) * 6);
    for (let i = 1; i < n; i += 1) {
      at[plan.tree.parent[i]].toArray(p, (i - 1) * 6);
      at[i].toArray(p, (i - 1) * 6 + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const curve = path.length > 1 ? new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path.map((i) => at[i]), false, 'catmullrom', 0.2), path.length * 6, 0.035, 8) : null;
    return { twigs: g, trunk: curve };
  }, [at, n, path, plan]);
  useEffect(() => () => (twigs.dispose(), trunk?.dispose()), [twigs, trunk]);
  const twigMat = useRef<THREE.LineBasicMaterial>(null);
  const tube = useRef<THREE.Mesh>(null);
  const grown = useRef(-1);
  const scratch = useMemo(() => ({ m: new THREE.Matrix4(), c: new THREE.Color(), one: new THREE.Vector3() }), []);
  useLayoutEffect(() => {
    grown.current = -1;
    const m = nodes.current!;
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < n; i += 1) {
      m.setMatrixAt(i, zero);
      m.setColorAt(i, DIM);
    }
    m.instanceMatrix.needsUpdate = true;
    m.instanceColor!.needsUpdate = true;
    // grown in place, so it is never culled by its first, empty bounds
    m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, H / 2, 0), W);
  }, [n]);
  useFrame(() => {
    const c = clock.current;
    const thinking = c.stage === 'think';
    const u = c.stage === 'move' || c.stage === 'end' ? 1 : thinking ? Math.min(1, c.t / (seconds * 0.72)) : 0;
    group.current!.visible = u > 0;
    if (u <= 0) return;
    const count = Math.floor(n * u * u * (3 - 2 * u));
    const lit = c.stage === 'move' || c.stage === 'end' ? 1 : THREE.MathUtils.clamp((c.t / seconds - 0.74) / 0.22, 0, 1);
    const key = count + lit * 7919 + c.moved * 104729;
    if (key === grown.current) return;
    grown.current = key;
    const m = nodes.current!;
    const { m: mat, c: col, one } = scratch;
    const goldTo = lit * path.length;
    for (let i = 0; i < n; i += 1) {
      const step = plan.tree.onPath[i] ? plan.tree.depth[i] : -1;
      const gold = step >= 0 && step < goldTo;
      const here = gold && lit === 1 && step === c.moved;
      const s = i >= count ? 0 : here ? 0.3 : gold ? 0.17 : plan.tree.opened[i] >= 0 ? 0.105 : 0.07;
      mat.makeScale(s, s, s).setPosition(at[i]);
      m.setMatrixAt(i, mat);
      col.copy(here ? HOT : gold ? GOLD : !plan.found && lit === 1 ? DEAD : plan.tree.opened[i] >= 0 ? OPEN : DIM);
      m.setColorAt(i, col);
    }
    one.setScalar(1);
    m.instanceMatrix.needsUpdate = true;
    m.instanceColor!.needsUpdate = true;
    twigs.setDrawRange(0, Math.max(0, count - 1) * 2);
    twigMat.current!.opacity = 0.5 - 0.3 * lit;
    if (tube.current) {
      tube.current.visible = lit > 0;
      tube.current.geometry.setDrawRange(0, Math.floor((tube.current.geometry.index!.count * lit) / 6) * 6);
    }
  });
  return (
    <group ref={group} position={[...position]} visible={false}>
      <instancedMesh ref={nodes} args={[undefined, undefined, n]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
      <lineSegments geometry={twigs} frustumCulled={false}>
        <lineBasicMaterial ref={twigMat} color="#6fb7cc" transparent opacity={0.5} depthWrite={false} toneMapped={false} />
      </lineSegments>
      {trunk ? (
        <mesh ref={tube} geometry={trunk} visible={false}>
          <meshBasicMaterial color="#ffb82e" toneMapped={false} />
        </mesh>
      ) : null}
    </group>
  );
}
