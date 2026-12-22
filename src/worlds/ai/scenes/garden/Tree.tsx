import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { fanPoint } from './fan.ts';

/**
 * A search tree trained on the fan. Nodes and twigs are two instanced meshes; each one eases from
 * where it is to where the layout wants it, so a new branch pushes its neighbours aside.
 */
export interface Twig {
  readonly parent: number | null;
  /** 0…1 across the fan, and the distance from the hub. */
  readonly angle: number;
  readonly radius: number;
  readonly size: number;
  readonly girth: number;
  readonly node: THREE.Color;
  readonly bark: THREE.Color;
  /** Turn in the growing order. */
  readonly turn: number;
  /** Something else is drawn on this node: keep its place, leave out the button. */
  readonly bare?: boolean;
}

/** Live positions, shared with whatever rides on the nodes. */
export interface TreePose {
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly s: Float32Array;
}

const TREE_MAX = 2048;
const button = new THREE.CylinderGeometry(0.44, 0.5, 0.3, 12).rotateX(Math.PI / 2);
const twig = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true);
const nodeMaterial = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.2 });
const barkMaterial = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.62, metalness: 0.15 });

const Z = 0.16;

export function Tree({ twigs, seed, pace = 60, z = 0, onPick, onHover, reach, children }: {
  twigs: readonly Twig[];
  /** A new value makes the tree grow again from the root. */
  seed: string | number;
  /** Nodes per second while growing. */
  pace?: number;
  z?: number;
  onPick?: (id: number) => void;
  onHover?: (id: number | null) => void;
  /** Radius within which the pointer finds a node. */
  reach?: number;
  children?: (pose: TreePose) => ReactNode;
}) {
  const nodes = useRef<THREE.InstancedMesh>(null);
  const bark = useRef<THREE.InstancedMesh>(null);
  const cur = useMemo(() => ({ a: new Float32Array(TREE_MAX), r: new Float32Array(TREE_MAX), s: new Float32Array(TREE_MAX), g: new Float32Array(TREE_MAX), x: new Float32Array(TREE_MAX), y: new Float32Array(TREE_MAX), born: new Float32Array(TREE_MAX), n: 0 }), []);
  const clock = useRef(0);
  const awake = useRef(true);
  const tick = useRef(0);
  const grown = useRef<string | number | null>(null);
  const work = useMemo(() => ({ m: new THREE.Matrix4(), p: new THREE.Vector3(), q: new THREE.Quaternion(), s: new THREE.Vector3(), up: new THREE.Vector3(0, 0, 1), pts: new Float32Array(6) }), []);

  useLayoutEffect(() => {
    const fresh = grown.current !== seed;
    grown.current = seed;
    if (fresh) {
      clock.current = 0;
      cur.n = 0;
    }
    const n = Math.min(TREE_MAX, twigs.length);
    let late = 0;
    for (let i = 0; i < n; i += 1) {
      if (i < cur.n) continue;
      const p = twigs[i].parent;
      // a new node comes out of its parent, wherever that stands right now
      cur.a[i] = p === null ? 0.5 : p < cur.n ? cur.a[p] : twigs[p].angle;
      cur.r[i] = p === null ? 0 : p < cur.n ? cur.r[p] : twigs[p].radius;
      cur.s[i] = 0;
      cur.g[i] = 0;
      cur.born[i] = clock.current + (fresh ? twigs[i].turn : late) / (fresh ? pace : 14);
      late += 1;
    }
    cur.n = n;
    const m = nodes.current!;
    const b = bark.current!;
    m.count = n;
    b.count = n * 2;
    for (let i = 0; i < n; i += 1) {
      m.setColorAt(i, twigs[i].node);
      b.setColorAt(i * 2, twigs[i].bark);
      b.setColorAt(i * 2 + 1, twigs[i].bark);
    }
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    if (b.instanceColor) b.instanceColor.needsUpdate = true;
    awake.current = true;
  }, [twigs, seed, pace, cur]);

  useFrame((_, raw) => {
    if (!awake.current) return;
    const still = stageBridge.motionReduced();
    const dt = Math.min(raw, 0.05);
    clock.current += still ? 1e6 : dt;
    const k = still ? 1 : 1 - Math.exp(-11 * dt);
    const { m, p, q, s, up } = work;
    let moving = false;
    let bornNow = 0;
    const m1 = nodes.current!;
    const m2 = bark.current!;
    for (let i = 0; i < cur.n; i += 1) {
      const t = twigs[i];
      if (!t) break;
      if (clock.current >= cur.born[i]) {
        if (cur.s[i] === 0) bornNow += 1;
        const da = t.angle - cur.a[i];
        const dr = t.radius - cur.r[i];
        const ds = t.size - cur.s[i];
        const dg = t.girth - cur.g[i];
        if (Math.abs(da) > 1e-4 || Math.abs(dr) > 1e-3 || Math.abs(ds) > 1e-3 || Math.abs(dg) > 1e-4) moving = true;
        cur.a[i] += da * k;
        cur.r[i] += dr * k;
        cur.s[i] += ds * k;
        cur.g[i] += dg * k;
      } else moving = true;
      const [x, y] = fanPoint(cur.a[i], cur.r[i]);
      cur.x[i] = x;
      cur.y[i] = y;
      m1.setMatrixAt(i, m.compose(p.set(x, y, Z), q.identity(), s.setScalar(t.bare ? 1e-4 : Math.max(1e-4, cur.s[i]))));
      const par = t.parent;
      if (par === null || cur.g[i] < 1e-4) {
        m.makeScale(0, 0, 0);
        m2.setMatrixAt(i * 2, m);
        m2.setMatrixAt(i * 2 + 1, m);
        continue;
      }
      // out along the parent's ray first, then across: the bend of a branch tied to a rail
      const rp = cur.r[par];
      const [px, py] = fanPoint(cur.a[par], rp);
      const bend = rp < 0.05 ? cur.a[i] : cur.a[par] + (cur.a[i] - cur.a[par]) * 0.7;
      const [bx, by] = fanPoint(bend, rp + (cur.r[i] - rp) * 0.5);
      const line = work.pts;
      line.set([px, py, bx, by, x, y]);
      for (let h = 0; h < 2; h += 1) {
        const x0 = line[h * 2], y0 = line[h * 2 + 1], x1 = line[h * 2 + 2], y1 = line[h * 2 + 3];
        const len = Math.hypot(x1 - x0, y1 - y0);
        q.setFromAxisAngle(up, Math.atan2(y1 - y0, x1 - x0) - Math.PI / 2);
        m2.setMatrixAt(i * 2 + h, m.compose(p.set((x0 + x1) / 2, (y0 + y1) / 2, 0.1), q, s.set(cur.g[i], len + cur.g[i] * 0.8, cur.g[i])));
      }
    }
    if (bornNow > 0 && clock.current - tick.current > 0.055 && !still) {
      tick.current = clock.current;
      sfx('tick', { gain: Math.min(0.5, 0.2 + bornNow * 0.02), pitch: 0.9 + ((clock.current * 7) % 1) * 0.3 });
    }
    m1.instanceMatrix.needsUpdate = true;
    m2.instanceMatrix.needsUpdate = true;
    if (!moving) {
      awake.current = false;
      m1.computeBoundingSphere();
      m2.computeBoundingSphere();
    }
  });

  const root = useRef<THREE.Group>(null);
  const over = useRef<number | null>(null);
  useEffect(() => () => void (over.current !== null && (document.body.style.cursor = '')), []);
  const find = (e: ThreeEvent<PointerEvent | MouseEvent>): number | null => {
    const at = root.current!.worldToLocal(e.point.clone());
    let best: number | null = null;
    let d0 = Infinity;
    for (let i = 0; i < cur.n; i += 1) {
      if (cur.s[i] < 0.01) continue;
      const d = Math.hypot(cur.x[i] - at.x, cur.y[i] - at.y);
      if (d < Math.max(cur.s[i] * 0.62, reach ?? 0.16) && d < d0) [best, d0] = [i, d];
    }
    return best;
  };
  const hover = (id: number | null) => {
    if (id === over.current) return;
    over.current = id;
    document.body.style.cursor = id === null ? '' : 'pointer';
    onHover?.(id);
  };
  return (
    <group ref={root} position={[0, 0, z]}>
      <instancedMesh ref={bark} args={[twig, barkMaterial, TREE_MAX * 2]} castShadow frustumCulled={false} raycast={() => null} />
      <instancedMesh ref={nodes} args={[button, nodeMaterial, TREE_MAX]} castShadow frustumCulled={false} raycast={() => null} />
      {onPick ? (
        <mesh
          visible={false}
          position={[0, 2.6, 0.3]}
          onPointerMove={(e) => {
            e.stopPropagation();
            hover(find(e));
          }}
          onPointerOut={() => hover(null)}
          onClick={(e) => {
            if (e.delta > 6) return;
            const id = find(e);
            if (id === null) return;
            e.stopPropagation();
            onPick(id);
          }}
        >
          <planeGeometry args={[12, 6.8]} />
        </mesh>
      ) : null}
      {children?.(cur)}
    </group>
  );
}
