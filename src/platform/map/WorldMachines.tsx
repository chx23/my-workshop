import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type { Group } from 'three';
import type { WorldId } from '../contracts.ts';
import { COLORS, type V3 } from '../three/primitives.tsx';
import { stageBridge } from '../three/stageBridge.ts';
import { Parts, Frame, GOLD, COPPER, STEEL, GRAPHITE, CERAMIC } from './Hardware.tsx';

export function positionFor(world: WorldId, i: number, n: number): V3 {
  const t = i / Math.max(n - 1, 1);
  const a = (i / n) * Math.PI * 2;
  const perRow = world === 'ai' ? 4 : 5;
  const row = Math.floor(i / perRow),
    column = i % 5;
  // A chapter map has a handful of nodes: they take the middle row instead of the far edge.
  const depth = row - (Math.ceil(n / perRow) - 1) / 2;
  switch (world) {
    case 'os':
      return [Math.sin(a) * 6.1, 0.35, -Math.cos(a) * 6.1];
    case 'cpu':
      return [(column - 2) * 3, 0.16, depth * 4];
    case 'bits':
      return [(t - 0.5) * 15, 0.22, 2 + Math.cos(t * Math.PI * 2) * 1.1];
    case 'logic':
      return [((row % 2 ? 4 - column : column) - 2) * 3.15, 0.26 * (depth + 1), depth * 4];
    case 'compiler': {
      if (i === n - 1) return [0, 0.3, 5.6];
      const level = Math.floor(Math.log2(i + 1));
      return [((i + 1) / 2 ** level - 1) * 14 - 7 + 7 / 2 ** level, 0.3, -5 + level * 3.5];
    }
    case 'algo':
      if (n <= 6) return [(i - (n - 1) / 2) * 3.4, 0.25, 2.4];
      return [((i % 6) - 2.5) * 2.6, 0.25 + Number(i < 6) * 1.1, i < 6 ? -2.4 : 2.4];
    case 'ai':
      return [((i % 4) - 1.5) * 3.6, 0.12 + (1 - depth) * 0.86, depth * 4.3];
    case 'theory':
      return [(t - 0.5) * 14, 0.45, Math.sin(t * Math.PI) * 0.8];
  }
}

export function nodesFor(world: WorldId, n: number): [number, number][] {
  const links: [number, number][] = [];
  for (let i = 1; i < n; i++) {
    if (world === 'ai' && n > 4 && i < 4) continue;
    if (world === 'ai' && i >= 4) {
      for (let j = 0; j < 4; j++) links.push([Math.floor(i / 4) * 4 - 4 + j, i]);
    } else if (world === 'compiler' && i < n - 1) links.push([Math.floor((i - 1) / 2), i]);
    else if (world === 'cpu' && i % 5 === 0) links.push([i - 5, i]);
    else if (world === 'algo' && i === 6) links.push([0, i]);
    else links.push([i - 1, i]);
  }
  if (world === 'os') links.push([n - 1, 0]);
  return links;
}

type Part = [V3, V3, string, number?];
function hardware(world: WorldId, points: V3[], accent: string) {
  const parts: Part[] = [];
  const add = (x: number, y: number, z: number, w: number, h: number, d: number, color: string, angle = 0) =>
    parts.push([[x, y, z], [w, h, d], color, angle]);
  const dial = (x: number, z: number, r: number, n: number) => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      add(x + r * Math.sin(a), 0.31, z + r * Math.cos(a), 0.11, 0.17, i % 5 === 0 ? 0.6 : 0.3, i % 5 === 0 ? GOLD : STEEL, a);
    }
  };
  switch (world) {
    case 'bits':
      dial(0, -3.5, 3, 48);
      for (let i = 0; i < 8; i++)
        for (let j = 0; j < 8; j++)
          add((i < 4 ? -7.6 : 2.15) + i * 0.78, 0.12, -6 + j * 0.58, 0.54, 0.18, 0.36, ((i * 7 + 1) >> j) & 1 ? GOLD : GRAPHITE);
      break;
    case 'cpu':
      for (let i = -1; i <= 1; i++) {
        for (let j = 0; j < 44; j++) add((j - 21.5) * 0.37, 0.04, i * 4, 0.27, 0.12, 2.36, j % 4 ? GRAPHITE : CERAMIC);
        for (const side of [-1, 1]) {
          add(0, 0.23, i * 4 + side * 1.23, 16.6, 0.16, 0.14, STEEL);
          for (let j = 0; j < 32; j++) add((j - 15.5) * 0.51, 0.32, i * 4 + side * 1.46, 0.28, 0.31, 0.3, j % 8 === 0 ? GOLD : COPPER);
        }
      }
      break;
    case 'compiler':
      for (let i = 0; i < 40; i++) {
        add((i - 19.5) * 0.41, 0.16, 5.6, 0.34, 0.34, 1.4, i % 5 === 0 ? COPPER : GRAPHITE);
        add((i - 19.5) * 0.41, 0.38, 5.6, 0.16, 0.07, 0.6, i % 3 === 0 ? accent : STEEL);
      }
      break;
    case 'os':
      dial(0, 0, 4.25, 60);
      dial(0, 0, 2.4, 36);
      for (let i = 0; i < 8; i++) add(0, 0.07, 0, 0.08, 0.13, 15.6, COPPER, (i * Math.PI) / 8);
      break;
    case 'algo':
      for (const z of [-2.4, 2.4]) {
        const y = z < 0 ? 1.1 : 0;
        add(0, y, z, 16.5, 0.3, 2.9, STEEL);
        for (let i = 0; i < 104; i++) {
          const h = 0.96 + ((i * 37) % 17) * 0.075;
          add((i - 51.5) * 0.155, y + h / 2, z - 1.06, 0.128, h, 0.55, [COPPER, STEEL, GRAPHITE, accent][i % 4]);
        }
      }
      break;
    case 'ai':
      for (let i = 0; i < 3; i++) {
        const y = (2 - i) * 0.86;
        add(0, y, (i - 1) * 4.3, 15, 0.14, 2.7, GRAPHITE);
        for (const side of [-1, 1]) add(0, y + 0.1, (i - 1) * 4.3 + side * 1.29, 15, 0.08, 0.07, accent);
      }
      break;
    case 'theory':
      add(0, 0.2, 0, 17.4, 0.2, 4.1, STEEL);
      for (const side of [-1, 1]) {
        for (let i = 0; i < 43; i++) add((i - 21) * 0.4, 0.31, 1.78 * side, 0.18, 0.04, 0.23, GRAPHITE);
        add(0, 0.48, 2.6 * side, 17, 0.21, 0.21, COPPER);
      }
      break;
    case 'logic':
      for (let i = 0; i < 3; i++) add(0, -0.32 + i * 0.26, (i - 1) * 4, 16.4, 0.39, 3.64, GRAPHITE);
      for (let i = 0; i < 34; i++) add((i - 16.5) * 0.48, 0.05, 0, 0.065, 0.04, 12, COPPER);
      break;
  }
  for (const [x, y, z] of points) {
    add(x, y, z, 1.98, 0.25, 1.84, GRAPHITE);
    for (const side of [-1, 1]) for (let k = 0; k < 8; k++) add(x + (k - 3.5) * 0.21, y + 0.18, z + 0.81 * side, 0.1, 0.15, 0.46, GOLD);
  }
  return parts;
}
function Dial({ world }: { world: WorldId }) {
  const hand = useRef<Group>(null);
  useFrame((_, dt) => {
    if (!stageBridge.motionReduced()) hand.current!.rotation.y -= Math.min(dt, 0.1) * 0.3;
  });
  const r = world === 'os' ? 3.6 : 2.4;
  return (
    <group position={[0, 0, world === 'os' ? 0 : -3.5]}>
      <mesh>
        <cylinderGeometry args={[r, r, 0.42, 72]} />
        <meshStandardMaterial color={GRAPHITE} metalness={0.85} roughness={0.3} />
      </mesh>
      <mesh position={[0, 0.38, 0]}>
        <cylinderGeometry args={[0.72, 0.8, 0.5, 48]} />
        <meshStandardMaterial color={COPPER} metalness={0.8} roughness={0.24} />
      </mesh>
      <group ref={hand}>
        <mesh position={[0, 0.38, -r / 2]}>
          <boxGeometry args={[0.1, 0.11, r]} />
          <meshStandardMaterial color={GOLD} emissive={COLORS.gold} emissiveIntensity={0.55} />
        </mesh>
      </group>
    </group>
  );
}
export function Machine({ world, points, focus }: { world: WorldId; points: V3[]; focus: number }) {
  const color = COLORS.world[world];
  const parts = useMemo(() => hardware(world, points, color), [world, points, color]);
  const head = useRef<Group>(null);
  useFrame((_, dt) => {
    if (!head.current) return;
    const x = points[Math.max(0, focus)][0];
    head.current.position.x += (x - head.current.position.x) * (stageBridge.motionReduced() ? 1 : 1 - Math.exp(-dt * 9));
  });
  return (
    <>
      <group scale={[1, 1, world === 'theory' ? 0.55 : world === 'algo' ? 0.72 : 0.92]}>
        <Frame outer={9.18} inner={0} y={-0.94} height={0.76} color={GRAPHITE} />
        <Frame outer={9.25} inner={8.8} y={-0.28} height={0.29} color={STEEL} />
        <Frame outer={8.75} inner={8.62} y={-0.17} height={0.17} color={COPPER} />
      </group>
      <Parts parts={parts} />
      {(world === 'os' || world === 'bits') && <Dial world={world} />}
      {world === 'theory' && (
        <group ref={head}>
          <mesh position={[0, 1.5, -2.45]}>
            <boxGeometry args={[1.76, 2.3, 1.28]} />
            <meshStandardMaterial color={STEEL} metalness={0.7} roughness={0.32} />
          </mesh>
          <mesh position={[0, 2.3, -1.4]}>
            <boxGeometry args={[0.54, 0.54, 2]} />
            <meshStandardMaterial color={GOLD} metalness={0.7} roughness={0.3} />
          </mesh>
        </group>
      )}
    </>
  );
}
