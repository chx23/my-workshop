import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { Painting, codeFont } from '../../../../platform/three/kit/Painting.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { Grab, type Spot } from '../archive/Grab.tsx';
import { Rows, type At } from '../archive/parts.tsx';
import { ACROSS, BED, CELLS, PITCH, bedAt } from './bedMath.ts';

const W = ACROSS * PITCH.x;
const D = (CELLS / ACROSS) * PITCH.z;
const LIP = 0.32;

/** The tray of pigeonholes. `addresses` is printed on the lip of every cell; '' leaves it blank. */
export function Tray({ addresses, lit }: { addresses: readonly string[]; lit: ReadonlyMap<number, string> }) {
  const { across, along } = useMemo(() => {
    const a: At[] = [], b: At[] = [];
    for (let i = 0; i <= ACROSS; i += 1) a.push([(i - ACROSS / 2) * PITCH.x, 0.09, 0]);
    // the board in front of each row is broad enough to carry the numbers
    for (let j = 0; j < CELLS / ACROSS; j += 1) b.push([0, 0.08, (j + 1 - CELLS / ACROSS / 2) * PITCH.z - LIP / 2]);
    return { across: a, along: b };
  }, []);
  return (
    <group position={[BED.x, BED.y, BED.z]} rotation={[BED.tilt, 0, 0]}>
      <Block mat="walnut" tint="#a08468" size={[W + 0.6, 0.3, D + 0.6]} position={[0, -0.18, 0]} bevel={0.09} />
      <Block mat="felt" tint="#33473c" size={[W, 0.05, D]} position={[0, -0.02, 0]} bevel={0.01} cast={false} />
      <Rows at={across} size={[0.07, 0.24, D + 0.07]} mat="beech" tint="#b39470" bevel={0.02} />
      <Rows at={along} size={[W + 0.07, 0.24, LIP]} mat="beech" tint="#a8845c" bevel={0.03} />
      <Block mat="beech" tint="#b39470" size={[W + 0.07, 0.24, 0.07]} position={[0, 0.1, -D / 2]} bevel={0.02} />
      {[-1, 1].flatMap((x) => [-1, 1].map((z) => (
        <mesh key={`${x}${z}`} material={material('brass')} position={[x * (W / 2 + 0.17), -0.02, z * (D / 2 + 0.17)]} castShadow>
          <cylinderGeometry args={[0.07, 0.07, 0.06, 20]} />
        </mesh>
      )))}
      {[...lit].map(([k, tint]) => (
        <mesh key={k} position={[((k % ACROSS) - (ACROSS - 1) / 2) * PITCH.x, 0.012, (Math.floor(k / ACROSS) - 1.5) * PITCH.z]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[PITCH.x - 0.08, PITCH.z - 0.04]} />
          <meshBasicMaterial color={tint} toneMapped={false} transparent opacity={0.8} depthWrite={false} />
        </mesh>
      ))}
      <Painting
        width={W}
        height={D}
        px={140}
        position={[0, 0.206, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        transparent
        text={`0123456789ABCDEFx${addresses.join('')}`}
        deps={[addresses.join()]}
        draw={(c, w, h) => {
          c.clearRect(0, 0, w, h);
          c.font = codeFont(40, 700);
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          addresses.forEach((a, k) => {
            if (!a) return;
            const x = ((k % ACROSS) + 0.5) * (w / ACROSS), y = (Math.floor(k / ACROSS) + 1) * (h / 4) - (LIP / 2) * 140;
            const half = a.length * 12 + 12;
            c.fillStyle = '#e8d9b2';
            c.beginPath();
            c.roundRect(x - half, y - 19, half * 2, 38, 5);
            c.fill();
            c.fillStyle = '#2a1807';
            c.fillText(a, x, y + 2);
          });
        }}
      />
    </group>
  );
}

/** What a tile is and where it lies, for the act that is on. */
export interface Face {
  readonly at: V3;
  readonly rotation: V3;
  readonly scale: number;
  readonly text: string;
  readonly tint: string;
  readonly ink?: string;
  /** A pointer: it has a socket instead of a word. */
  readonly socket?: boolean;
  readonly hop?: number;
  readonly grab?: { readonly spots: readonly Spot[]; readonly onDrop: (spot: string | null) => void; readonly onTap: () => void };
}
export const TILE_W = 0.98;
export const TILE_H = 0.72;

export function TileFace({ face, hot }: { face: Face; hot: boolean }) {
  return (
    <group>
      <Block mat="ceramic" tint={hot ? '#fff3d6' : face.tint} size={[TILE_W, TILE_H, 0.2]} bevel={0.07} />
      {face.text ? <Engraving text={face.text} height={face.text.length > 3 ? 0.4 : 0.62} color={face.ink ?? '#1d1208'} weight={700} mono={face.text.length < 4} position={[0, 0, 0.105]} /> : null}
      {face.socket ? (
        <mesh material={material('brass')} position={[0, 0.1, 0.13]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <cylinderGeometry args={[0.15, 0.19, 0.1, 28]} />
        </mesh>
      ) : null}
    </group>
  );
}

/** Twenty tiles that stay the same twenty things from the first act to the last. */
export function Tiles({ faces, live, act }: { faces: readonly Face[]; live: boolean; act: number }) {
  // between two acts they cross the tray slowly enough to be followed
  const [settled, setSettled] = useState(act);
  useEffect(() => {
    const t = window.setTimeout(() => setSettled(act), 1900);
    return () => window.clearTimeout(t);
  }, [act]);
  const moving = settled !== act;
  return (
    <group>
      {faces.map((f, i) => (
        <Grab key={i} at={f.at} rotation={f.rotation} scale={f.scale} rate={moving ? 2.4 + ((i * 7) % 5) * 0.4 : 7} hop={moving ? 0.55 : (f.hop ?? 0.22)} spots={f.grab?.spots ?? []} disabled={!live || !f.grab} onDrop={(s) => f.grab?.onDrop(s)} onTap={() => f.grab?.onTap()}>
          {({ hot }) => <TileFace face={f} hot={hot} />}
        </Grab>
      ))}
    </group>
  );
}

const spike = new THREE.ConeGeometry(0.16, 0.42, 24);
/** The brass finger: it stands over the cell being read. */
export function Finger({ cell }: { cell: number | null }) {
  const ref = useRef<THREE.Group>(null);
  const last = useRef<number>(cell ?? 0);
  if (cell !== null) last.current = cell;
  const goal = useMemo(() => new THREE.Vector3(), []);
  const t = useRef(0);
  useFrame((_, dt) => {
    const g = ref.current!;
    t.current += Math.min(dt, 0.05);
    const p = bedAt(last.current, 0.95);
    const far = Math.hypot(p[0] - g.position.x, p[2] - g.position.z);
    const still = stageBridge.motionReduced();
    goal.set(p[0], p[1] + (cell === null ? 6 : 0) + (still ? 0 : Math.min(1, far * 0.3) + Math.sin(t.current * 2.6) * 0.05), p[2]);
    if (!still && g.position.y > 6 && cell !== null) g.position.set(goal.x, g.position.y, goal.z);
    g.position.lerp(goal, still ? 1 : 1 - Math.exp(-9 * Math.min(dt, 0.05)));
    g.visible = g.position.y < 7;
  });
  return (
    <group ref={ref} position={[0, 7, 0]}>
      <mesh geometry={spike} material={material('brass', '#ffdf9a')} rotation={[Math.PI, 0, 0]} castShadow />
      <mesh material={material('brass')} position={[0, 0.3, 0]} castShadow>
        <sphereGeometry args={[0.15, 24, 18]} />
      </mesh>
      <mesh material={material('steel')} position={[0, 4.3, 0]}>
        <cylinderGeometry args={[0.018, 0.018, 8, 8]} />
      </mesh>
    </group>
  );
}
