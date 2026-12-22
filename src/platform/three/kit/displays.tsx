import { useMemo, type ReactNode } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { V3 } from '../primitives.tsx';
import { Engraving } from './Engraving.tsx';
import { material, type MaterialName } from './materials.ts';

const blocks = new Map<string, THREE.BufferGeometry>();
/** Softly bevelled block; the geometry is shared between equal sizes and never disposed. */
export function blockGeometry(w: number, h: number, d: number, r = 0.03): THREE.BufferGeometry {
  const key = [w, h, d, r].map((n) => n.toFixed(3)).join();
  let g = blocks.get(key);
  if (!g) blocks.set(key, (g = new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.1, h / 2.1, d / 2.1))));
  return g;
}

export function Block({
  size,
  position,
  rotation,
  mat,
  tint,
  bevel,
  cast = true,
  children,
}: {
  size: V3;
  position?: V3;
  rotation?: V3;
  mat: MaterialName;
  tint?: string;
  bevel?: number;
  cast?: boolean;
  children?: ReactNode;
}) {
  return (
    <mesh geometry={blockGeometry(size[0], size[1], size[2], bevel)} material={material(mat, tint)} position={position ? [...position] : undefined} rotation={rotation ? [...rotation] : undefined} castShadow={cast} receiveShadow>
      {children}
    </mesh>
  );
}

const darkGlass = new THREE.MeshPhysicalMaterial({ color: '#0b0705', roughness: 0.16, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 0.6 });

export interface DisplayLine {
  readonly text: string;
  readonly color?: string;
  /** Line height in scene units. */
  readonly size: number;
}

/** A brass-framed window of dark glass with glowing text behind it. Faces +z. */
export function GlassDisplay({ position, rotation, width, height, lines, frame = 'brass' }: { position: V3; rotation?: V3; width: number; height: number; lines: readonly DisplayLine[]; frame?: MaterialName }) {
  const rows = useMemo(() => {
    const total = lines.reduce((s, l) => s + l.size, 0) + (lines.length - 1) * 0.06;
    let y = total / 2;
    return lines.map((l) => {
      const mid = y - l.size / 2;
      y -= l.size + 0.06;
      return { ...l, y: mid };
    });
  }, [lines]);
  const t = 0.09;
  return (
    <group position={[...position]} rotation={rotation ? [...rotation] : undefined}>
      <Block mat="blackSteel" size={[width + t * 2, height + t * 2, 0.24]} position={[0, 0, -0.14]} bevel={0.05} />
      {[-1, 1].map((s) => (
        <group key={s}>
          <Block mat={frame} size={[width + t * 2.2, t, 0.1]} position={[0, (s * (height + t)) / 2, 0.02]} />
          <Block mat={frame} size={[t, height, 0.1]} position={[(s * (width + t)) / 2, 0, 0.02]} />
        </group>
      ))}
      <mesh material={darkGlass} position={[0, 0, -0.005]}>
        <planeGeometry args={[width, height]} />
      </mesh>
      {rows.map((r, i) => (
        <Engraving key={i} glow text={r.text} height={r.size} color={r.color ?? '#ffb347'} position={[0, r.y, 0.012]} weight={600} />
      ))}
    </group>
  );
}

const holeGeometry = new THREE.CircleGeometry(0.5, 24);
const punched = new THREE.MeshBasicMaterial({ color: '#0a0706' });

/** A byte kept in brass: a hole for every 1, a shallow mark for every 0. Lies in the XY plane. */
export function PunchPlate({ pattern, bits = 8, width = 1.5, caption }: { pattern: number; bits?: number; width?: number; caption?: string }) {
  const gap = width / (bits + 0.6);
  const h = caption ? 0.52 : 0.34;
  return (
    <group>
      <Block mat="brass" size={[width, h, 0.05]} bevel={0.02} />
      {Array.from({ length: bits }, (_, i) => {
        const one = (pattern >> (bits - 1 - i)) & 1;
        return <mesh key={i} geometry={holeGeometry} material={one ? punched : material('brass', '#8a6830')} position={[(i - (bits - 1) / 2) * gap, caption ? 0.1 : 0, 0.027]} scale={gap * (one ? 0.66 : 0.3)} />;
      })}
      {caption ? <Engraving text={caption} height={0.2} position={[0, -0.14, 0.03]} color="#2a1a06" /> : null}
    </group>
  );
}

export interface TaskCard {
  readonly label: string;
  readonly state: 'todo' | 'done' | 'fail';
}

/** An enamel sign on the wall: what this machine is, and the one thing it shows. */
export function Sign({ position, rotation, title, line, width = 5.1 }: { position: V3; rotation?: V3; title: string; line: string; width?: number }) {
  return (
    <group position={[...position]} rotation={rotation ? [...rotation] : undefined}>
      <Block mat="brass" size={[width, 1.12, 0.07]} bevel={0.03} />
      <Block mat="enamel" tint="#14201f" size={[width - 0.16, 0.96, 0.07]} position={[0, 0, 0.02]} bevel={0.02} cast={false} />
      <Engraving text={title} height={0.46} color="#f3e6c8" position={[0, 0.17, 0.07]} />
      <Engraving text={line} height={0.33} color="#c8b48b" weight={500} position={[0, -0.25, 0.07]} />
    </group>
  );
}
