import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type ReactNode, type RefObject } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { useHot } from '../../../../platform/three/kit/controls.tsx';
import { Block, blockGeometry } from '../../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import { Label } from '../../../../platform/three/primitives.tsx';
import type { HuffTree } from '../../engine/compression.ts';
import { rootOf } from '../../levels/D05.runtime.ts';
import { motionReduced } from '../stageKit.tsx';
import { springStep } from '../stageMath.ts';
import { hangForest, type HungNode } from './geometry.ts';
import { LIT } from './parts.tsx';
import { useHangDrag } from './useHangDrag.ts';

/**
 * Huffman's forest as weights under a rail. Every group hangs from its own spring scale; joining
 * two of them hangs both on one arm under one scale, which then sinks under the sum.
 */
type Places = Map<number, { p: THREE.Vector3; v: THREE.Vector3 }>;

const SCALE_Y = -0.62;
const up = new THREE.Vector3(0, 1, 0);

const coil = (() => {
  const turns = 9;
  const pts = Array.from({ length: turns * 14 + 1 }, (_, i) => {
    const t = i / (turns * 14);
    return new THREE.Vector3(Math.cos(t * turns * Math.PI * 2) * 0.13, -t, Math.sin(t * turns * Math.PI * 2) * 0.13);
  });
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 260, 0.022, 7);
})();
const wire = new THREE.CylinderGeometry(0.018, 0.018, 1, 8);
const eye = new THREE.TorusGeometry(0.1, 0.028, 10, 24);
const arm = blockGeometry(1, 0.09, 0.12, 0.03);
const badge = new THREE.CylinderGeometry(0.2, 0.2, 0.07, 32).rotateX(Math.PI / 2);
const dial = new THREE.CylinderGeometry(0.43, 0.43, 0.24, 44).rotateX(Math.PI / 2);
const rim = new THREE.TorusGeometry(0.43, 0.05, 12, 44);
const bead = new THREE.SphereGeometry(0.1, 16, 12);
/** A classic round weight with a waist and a knob; one unit tall, hanging from its top. */
const body = new THREE.LatheGeometry(
  ([[0, -1], [0.4, -1], [0.44, -0.96], [0.44, -0.3], [0.4, -0.24], [0.16, -0.2], [0.12, -0.12], [0.17, -0.06], [0.12, 0], [0, 0]] as const).map(([x, y]) => new THREE.Vector2(x, y)),
  44
);
/** Middle of the weight below its eye: where the hand takes it. */
const bodySize = (weight: number, total: number) => 0.98 + 0.52 * Math.sqrt(weight / total);

export function Forest({ x, y, z, roots, selected, codes, onPick, front }: {
  x: number;
  y: number;
  z: number;
  roots: readonly HuffTree[];
  selected: number | null;
  codes: Record<string, string> | null;
  onPick?: (id: number) => void;
  /** Readouts are drawn only for the group in front. */
  front: boolean;
}) {
  const total = useMemo(() => roots.reduce((n, r) => n + r.weight, 0), [roots]);
  const nodes = useMemo(() => hangForest(roots), [roots]);
  const places = useRef<Places>(new Map());
  const grips = useRef(new Map<number, THREE.Vector3>());
  const pieces = useRef(new Map<number, THREE.Group>());
  const root = useRef<THREE.Group>(null);
  const drag = useHangDrag(roots, grips, selected, onPick);
  const owner = useMemo(() => new Map(nodes.map((n) => [n.id, rootOf(roots, n.id)!.id])), [nodes, roots]);
  const goal = useMemo(() => new THREE.Vector3(), []);

  const count = useRef(roots.length);
  useEffect(() => {
    if (roots.length < count.current) sfx(roots.length === 1 ? 'success' : 'relay', { gain: 0.8, pitch: 0.8 });
    count.current = roots.length;
  }, [roots]);

  useFrame((_, dt) => {
    const still = motionReduced();
    for (const n of nodes) {
      goal.set(n.x, n.y, 0);
      const mine = owner.get(n.id)!;
      if (selected === mine) goal.y += 0.34;
      const held = drag.held.current;
      if (held && held.root === mine) goal.add(held.by).setZ(0.7);
      let a = places.current.get(n.id);
      if (!a) {
        a = { p: goal.clone(), v: new THREE.Vector3() };
        const [l, r] = n.children ? [places.current.get(n.children[0]), places.current.get(n.children[1])] : [];
        // a new arm is hung where the two groups were, then everything sinks together
        if (l && r) a.p.set((l.p.x + r.p.x) / 2, Math.max(l.p.y, r.p.y) + 0.4, 0);
        places.current.set(n.id, a);
      }
      if (still) {
        a.p.copy(goal);
        a.v.set(0, 0, 0);
      } else {
        const stiff = held?.root === mine ? 260 : 74;
        const damp = held?.root === mine ? 26 : 9.5;
        for (const ax of ['x', 'y', 'z'] as const) [a.p[ax], a.v[ax]] = springStep(a.p[ax], a.v[ax], goal[ax], stiff, damp, dt);
      }
      const g = pieces.current.get(n.id);
      g?.position.copy(a.p);
      let grip = grips.current.get(n.id);
      if (!grip) grips.current.set(n.id, (grip = new THREE.Vector3()));
      grip.copy(a.p);
      if (n.tree.kind === 'leaf') grip.y -= bodySize(n.tree.weight, total) * 0.62;
      root.current!.localToWorld(grip);
    }
    if (places.current.size > nodes.length) {
      for (const id of places.current.keys()) if (!owner.has(id)) (places.current.delete(id), grips.current.delete(id));
    }
  });

  const grab = (id: number): Grab => ({ active: Boolean(onPick), moved: drag.moved, onDown: (e) => drag.start(e, id), onPick: () => onPick?.(id) });
  return (
    <group ref={root} position={[x, y, z]}>
      {nodes.map((n) => (
        <Piece key={n.id} grab={grab(n.id)} set={(g) => (g ? pieces.current.set(n.id, g) : pieces.current.delete(n.id))}>
          {(hot) => (
            <>
              {n.tree.kind === 'leaf' ? <Weight symbol={n.tree.symbol} size={bodySize(n.tree.weight, total)} lit={selected === n.id || drag.snap?.id === n.id} hot={hot} code={codes?.[n.tree.symbol] ?? null} /> : null}
              <mesh geometry={eye} material={material('steel')} castShadow />
              {n.parent === null && front ? (
                <Label position={[0, 0.02, 0.5]} tone={selected === n.id ? 'gold' : 'default'}>
                  {n.tree.kind === 'leaf' ? `${n.tree.symbol} ${n.tree.weight}` : String(n.tree.weight)}
                </Label>
              ) : null}
              {drag.snap?.id === n.id && front ? (
                <Label position={[0, -0.62, 0.9]} tone="green">
                  松开合并成 {drag.snap.sum}
                </Label>
              ) : null}
            </>
          )}
        </Piece>
      ))}
      {nodes.map((n) => (n.parent === null ? <Scale key={`s${n.id}`} node={n} weight={n.tree.weight} places={places} /> : null))}
      {nodes.map((n) => (n.children ? <Arm key={`a${n.id}`} node={n} places={places} grab={grab(n.id)} /> : null))}
      {codes && roots.length === 1 ? <Couriers nodes={nodes} places={places} /> : null}
    </group>
  );
}

interface Grab {
  readonly active: boolean;
  readonly moved: RefObject<boolean>;
  readonly onDown: (e: ThreeEvent<PointerEvent>) => void;
  readonly onPick: () => void;
}

/** Any part of a group can be taken hold of, or clicked to choose the whole group. */
function useGrab({ active, moved, onDown, onPick }: Grab) {
  const { hot, handlers } = useHot(active, 'grab');
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (!moved.current) (sfx('tick'), onPick());
  };
  return { hot, props: active ? { ...handlers, onPointerDown: onDown, onClick } : {} };
}

function Piece({ grab, set, children }: { grab: Grab; set: (g: THREE.Group | null) => void; children: (hot: boolean) => ReactNode }) {
  const { hot, props } = useGrab(grab);
  return (
    <group ref={set} {...props}>
      {children(hot)}
    </group>
  );
}

function Weight({ symbol, size, lit, hot, code }: { symbol: string; size: number; lit: boolean; hot: boolean; code: string | null }) {
  const r = size * 0.44;
  return (
    <group>
      <mesh geometry={body} material={material('brass', lit ? '#ffdf94' : hot ? '#e9c583' : undefined)} scale={size} position={[0, -0.08, 0]} castShadow receiveShadow />
      <mesh geometry={badge} material={material('ceramic')} position={[0, -0.08 - size * 0.63, r - 0.01]} scale={size * 1.5} castShadow />
      <Engraving text={symbol} height={size * 0.56} weight={700} color="#1c140b" position={[0, -0.08 - size * 0.63, r - 0.01 + size * 0.055]} />
      <mesh visible={false} position={[0, -size * 0.5, 0]}>
        <boxGeometry args={[Math.max(1.1, r * 2.4), size + 0.7, 1]} />
      </mesh>
      {code ? (
        <group position={[0, -size - 0.4, 0.12]}>
          <mesh geometry={wire} material={material('steel')} position={[0, 0.24, -0.02]} scale={[1, 0.26, 1]} />
          <Block mat="paper" tint="#e2c688" size={[0.32 + code.length * 0.21, 0.42, 0.04]} bevel={0.015} />
          <Engraving text={code} mono height={0.42} weight={700} color="#1c1206" position={[0, 0, 0.025]} />
        </group>
      ) : null}
    </group>
  );
}

/** Trolley, dial and spring: the more it carries, the longer the spring. */
function Scale({ node, weight, places }: { node: HungNode; weight: number; places: RefObject<Places> }) {
  const ref = useRef<THREE.Group>(null);
  const spring = useRef<THREE.Mesh>(null);
  useFrame(() => {
    const a = places.current.get(node.id);
    if (!a) return;
    ref.current!.position.set(a.p.x, 0, 0);
    spring.current!.scale.y = Math.max(0.1, SCALE_Y - 0.42 - a.p.y - 0.08);
  });
  return (
    <group ref={ref}>
      <Block mat="iron" size={[0.7, 0.24, 0.56]} position={[0, -0.2, 0]} bevel={0.05} />
      <group position={[0, SCALE_Y, 0]}>
        <mesh geometry={dial} material={material('brass')} castShadow />
        <mesh geometry={rim} material={material('brass')} position={[0, 0, 0.12]} />
        <mesh material={material('ceramic')} position={[0, 0, 0.125]}>
          <circleGeometry args={[0.4, 40]} />
        </mesh>
        <Engraving text={String(weight)} height={0.52} weight={700} color="#1c140b" position={[0, 0, 0.135]} />
      </group>
      <mesh ref={spring} geometry={coil} material={material('steel')} position={[0, SCALE_Y - 0.42, 0]} castShadow />
    </group>
  );
}

const BITS = [
  { text: '0', tint: '#25607d' },
  { text: '1', tint: '#b8651c' },
] as const;

/** One arm with two strings. It leans to the heavier side by itself: its ends are where the strings pull. */
function Arm({ node, places, grab }: { node: HungNode; places: RefObject<Places>; grab: Grab }) {
  const { hot, props } = useGrab(grab);
  const bar = useRef<THREE.Mesh>(null);
  const strings = [useRef<THREE.Mesh>(null), useRef<THREE.Mesh>(null)];
  const marks = [useRef<THREE.Group>(null), useRef<THREE.Group>(null)];
  const t = useMemo(() => ({ a: new THREE.Vector3(), b: new THREE.Vector3(), d: new THREE.Vector3() }), []);
  useFrame(() => {
    const me = places.current.get(node.id);
    const l = places.current.get(node.children![0]);
    const r = places.current.get(node.children![1]);
    if (!me || !l || !r) return;
    // the arm goes through its own eye, with the slope of the line between the two loads
    const slope = (r.p.y - l.p.y) / Math.max(0.2, r.p.x - l.p.x);
    t.a.set(l.p.x, me.p.y + slope * (l.p.x - me.p.x), me.p.z);
    t.b.set(r.p.x, me.p.y + slope * (r.p.x - me.p.x), me.p.z);
    const m = bar.current!;
    t.d.copy(t.b).sub(t.a);
    m.position.copy(t.a).add(t.b).multiplyScalar(0.5);
    m.scale.x = t.d.length() + 0.16;
    m.rotation.z = Math.atan2(t.d.y, t.d.x);
    [t.a, t.b].forEach((end, i) => {
      const kid = i ? r.p : l.p;
      const s = strings[i].current!;
      t.d.copy(end).sub(kid);
      const len = t.d.length();
      s.position.copy(end).add(kid).multiplyScalar(0.5);
      s.scale.y = Math.max(0.01, len);
      if (len > 1e-4) s.quaternion.setFromUnitVectors(up, t.d.divideScalar(len));
      marks[i].current!.position.copy(me.p).lerp(end, 0.62).setZ(me.p.z + 0.1);
    });
  });
  return (
    <group {...props}>
      <mesh ref={bar} geometry={arm} material={material(hot ? 'brass' : 'blackSteel')} castShadow />
      {BITS.map((b, i) => (
        <group key={b.text}>
          <mesh ref={strings[i]} geometry={wire} material={material('steel')} />
          <group ref={marks[i]}>
            <mesh geometry={badge} material={material('enamel', b.tint)} castShadow />
            <Engraving text={b.text} mono height={0.4} weight={700} color="#fff4de" position={[0, 0, 0.042]} />
          </group>
        </group>
      ))}
    </group>
  );
}

/** Once the tree is whole, a light runs from the top to every symbol: the turns it takes are the code. */
function Couriers({ nodes, places }: { nodes: readonly HungNode[]; places: RefObject<Places> }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const paths = useMemo(() => {
    const byId = new Map(nodes.map((n) => [n.id, n]));
    return nodes
      .filter((n) => n.tree.kind === 'leaf')
      .map((n) => {
        const ids = [n.id];
        for (let at = n.parent; at !== null; at = byId.get(at)!.parent) ids.unshift(at);
        return ids;
      });
  }, [nodes]);
  const t = useMemo(() => ({ m: new THREE.Matrix4(), p: new THREE.Vector3(), s: new THREE.Vector3(), q: new THREE.Quaternion() }), []);
  useFrame(({ clock }) => {
    const mesh = ref.current!;
    paths.forEach((ids, i) => {
      const legs = ids.length - 1;
      const cycle = (clock.elapsedTime * 0.8 + i * 0.37) % (paths.length * 0.6 + 1.4);
      const at = Math.min(legs, cycle * 2.4);
      const leg = Math.min(legs - 1, Math.floor(at));
      const a = places.current.get(ids[leg])?.p;
      const b = places.current.get(ids[leg + 1])?.p;
      const on = a && b && at < legs && !motionReduced();
      if (on) {
        const f = at - leg;
        // along the arm first, then down the string
        t.p.set(THREE.MathUtils.lerp(a.x, b.x, Math.min(1, f * 1.5)), THREE.MathUtils.lerp(a.y, b.y, Math.max(0, f * 3 - 2)), a.z + 0.16);
      }
      mesh.setMatrixAt(i, t.m.compose(t.p, t.q, t.s.setScalar(on ? 1 : 0)));
    });
    mesh.instanceMatrix.needsUpdate = true;
  });
  return <instancedMesh ref={ref} args={[bead, LIT.amber, paths.length]} frustumCulled={false} />;
}
