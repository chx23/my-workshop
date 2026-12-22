import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { material } from '../../../platform/three/kit/materials.ts';
import { stageBridge } from '../../../platform/three/stageBridge.ts';
import type { StageSet } from '../../../platform/three/sets/types.ts';
import { rng } from '../../../platform/three/textures.ts';

/** Parts used by more than one room of this world. */

export type P2 = readonly [x: number, z: number];

/** Enamel colours of the processes: the same process keeps its colour in every room. */
export const TASK_TINTS = ['#d8952f', '#3d86ad', '#5f9d58', '#b9583c', '#a88a5c'] as const;
export const taskTint = (i: number) => TASK_TINTS[i % TASK_TINTS.length];
/** The same colours, bright enough for lamps and screens. */
const TASK_LIGHTS = ['#ffc46a', '#7fcdf0', '#96dd8d', '#ff9a78', '#e6cf9c'] as const;
export const taskLight = (i: number) => TASK_LIGHTS[i % TASK_LIGHTS.length];

export const OK_LIGHT = '#86e2a6';
export const BAD_LIGHT = '#ff7a68';

/**
 * Turns the room's own lights up and down. The set decides colour and place; `level` only scales
 * them, so nothing has to be compiled when the power comes on.
 */
export function RoomPower({ set, tier, level }: { set: StageSet; tier: 'high' | 'low'; level: () => { sun: number; lamp: number; fill: number } }) {
  const scene = useThree((s) => s.scene);
  const lights = useRef<THREE.Light[]>([]);
  const apply = useMemo(
    () => (k: { sun: number; lamp: number; fill: number }) => {
      for (const l of lights.current) {
        if (l instanceof THREE.DirectionalLight) l.intensity = set.sun.intensity * k.sun;
        else if (l instanceof THREE.PointLight) l.intensity = set.lamp.intensity * k.lamp;
        else if (l instanceof THREE.HemisphereLight) l.intensity = set.sky[2] * k.fill;
        else if (l instanceof THREE.AmbientLight) l.intensity = set.ambient * k.fill;
      }
      scene.environmentIntensity = set.env.intensity * (tier === 'high' ? 1 : 0.75) * k.fill;
    },
    [scene, set, tier]
  );
  useEffect(() => {
    const found: THREE.Light[] = [];
    scene.traverse((o) => o instanceof THREE.Light && found.push(o));
    lights.current = found;
    return () => apply({ sun: 1, lamp: 1, fill: 1 });
  }, [scene, apply]);
  useFrame(() => apply(level()));
  return null;
}

/** Seconds since `key` last changed, held still when motion is reduced. */
export function useClock(key: unknown, still = 99) {
  const t = useRef(still);
  const seen = useRef(key);
  if (seen.current !== key) {
    seen.current = key;
    t.current = stageBridge.motionReduced() ? still : 0;
  }
  useFrame((_, dt) => {
    if (t.current < still) t.current += Math.min(dt, 0.05);
  });
  return t;
}

/** A flat strip along a polyline, with an arrow head at its end. Lies just above y = 0. */
export function ribbonGeometry(points: readonly P2[], width: number, head = width * 2.6): THREE.BufferGeometry {
  const pos: number[] = [];
  const quad = (a: P2, b: P2, w: number, grow: number) => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const dx = (b[0] - a[0]) / len, dz = (b[1] - a[1]) / len;
    const p = (q: P2, along: number, side: number) => pos.push(q[0] + dx * along - dz * side, 0, q[1] + dz * along + dx * side);
    p(a, -grow, -w); p(a, -grow, w); p(b, grow, w);
    p(a, -grow, -w); p(b, grow, w); p(b, grow, -w);
  };
  const n = points.length;
  const [e0, e1] = [points[n - 2], points[n - 1]];
  const len = Math.hypot(e1[0] - e0[0], e1[1] - e0[1]) || 1;
  const d: P2 = [(e1[0] - e0[0]) / len, (e1[1] - e0[1]) / len];
  const neck: P2 = [e1[0] - d[0] * head, e1[1] - d[1] * head];
  for (let i = 0; i < n - 1; i += 1) quad(points[i], i === n - 2 ? neck : points[i + 1], width / 2, i === n - 2 ? 0 : width / 2);
  if (head > 0) {
    const s = head * 0.62;
    pos.push(neck[0] - d[1] * -s, 0, neck[1] + d[0] * -s, neck[0] - d[1] * s, 0, neck[1] + d[0] * s, e1[0], 0, e1[1]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((pos.length / 3) * 2).fill(0), 2));
  return g;
}

/** Where a point is after travelling `u` (0…1) of a polyline. Writes x and z into `out`. */
export function along(points: readonly P2[], u: number, out: THREE.Vector3): THREE.Vector3 {
  let total = 0;
  for (let i = 1; i < points.length; i += 1) total += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  let left = Math.min(1, Math.max(0, u)) * total;
  for (let i = 1; i < points.length; i += 1) {
    const [a, b] = [points[i - 1], points[i]];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (left <= d || i === points.length - 1) {
      const k = d ? Math.min(1, left / d) : 0;
      return out.setX(a[0] + (b[0] - a[0]) * k).setZ(a[1] + (b[1] - a[1]) * k);
    }
    left -= d;
  }
  return out;
}

/** Breaks a line of Chinese text at `max` pixels; Latin words and numbers stay whole. */
export function wrapText(c: CanvasRenderingContext2D, text: string, max: number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const piece of para.match(/[A-Za-z0-9_.×=()-]+|[，。、；：？！」）]|./gu) ?? ['']) {
      const closes = /^[，。、；：？！」）]$/u.test(piece);
      if (line && !closes && c.measureText(line + piece).width > max) {
        out.push(line);
        line = piece.trimStart();
      } else line += piece;
    }
    out.push(line);
  }
  return out;
}

const screwHead = new THREE.CylinderGeometry(0.09, 0.09, 0.05, 20);
const screwSlot = new THREE.BoxGeometry(0.13, 0.012, 0.022);
/** A slotted screw, head up. */
export function Screw({ at, turn = 0.6, scale = 1 }: { at: readonly [number, number, number]; turn?: number; scale?: number }) {
  return (
    <group position={[...at]} rotation={[0, turn, 0]} scale={scale}>
      <mesh geometry={screwHead} material={material('steel')} />
      <mesh geometry={screwSlot} material={material('rubber')} position={[0, 0.026, 0]} />
    </group>
  );
}

/** A board whose surface shows one plank of the wood texture instead of the whole sheet. */
function plankGeometry(): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(1, 1, 1);
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i += 1) uv.setXY(i, uv.getX(i) * 0.9 + 0.04, 0.025 + uv.getY(i) * 0.15);
  return g;
}
const plank = plankGeometry();

/** Floor boards along x with staggered joints. One draw call. */
export function Boards({ x0, x1, z0, z1, y = 0, width = 0.92, length = 6.4, tint, wood = 'walnut' }: { x0: number; x1: number; z0: number; z1: number; y?: number; width?: number; length?: number; tint: string; wood?: 'walnut' | 'beech' }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const list = useMemo(() => {
    const r = rng(77);
    const base = new THREE.Color(tint);
    const out: { m: THREE.Matrix4; c: THREE.Color }[] = [];
    let row = 0;
    for (let z = z0; z < z1 - 0.01; z += width, row += 1) {
      for (let x = x0 - (row % 3) * (length / 3); x < x1; x += length) {
        const m = new THREE.Matrix4().makeScale(length - 0.02, 0.2, width - 0.022).setPosition(x + length / 2, y - 0.1 - r() * 0.006, z + width / 2);
        out.push({ m, c: base.clone().multiplyScalar(0.78 + r() * 0.36) });
      }
    }
    return out;
  }, [x0, x1, z0, z1, y, width, length, tint]);
  useLayoutEffect(() => {
    const mesh = ref.current!;
    list.forEach(({ m, c }, i) => {
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, c);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor!.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [list]);
  return <instancedMesh key={list.length} ref={ref} args={[plank, undefined, list.length]} material={material(wood)} receiveShadow />;
}
