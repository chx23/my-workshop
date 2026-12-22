import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { useHot, useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import type { V3 } from '../../../../platform/three/primitives.tsx';

/** Things that travel between the three corners of the flat, and the boards that carry writing. */

const round = new THREE.SphereGeometry(1, 28, 20);
const cut = new THREE.CapsuleGeometry(0.022, 0.2, 4, 10);
export function Loaf({ scale = 1 }: { scale?: number }) {
  return (
    <group scale={scale}>
      <mesh geometry={round} material={material('plastic', '#bf7a38')} position={[0, 0.17, 0]} scale={[0.42, 0.2, 0.23]} castShadow receiveShadow />
      {[-0.18, 0, 0.18].map((x) => (
        <mesh key={x} geometry={cut} material={material('paper', '#f0d29a')} position={[x, 0.355 - Math.abs(x) * 0.13, 0]} rotation={[Math.PI / 2, 0, 0.55]} scale={[1.3, 1, 1]} />
      ))}
    </group>
  );
}

/** The only key of whatever has to be used by one person at a time. */
export function Key({ scale = 1 }: { scale?: number }) {
  const m = material('brass', '#f0c060');
  return (
    <group scale={scale}>
      <mesh material={m} castShadow>
        <torusGeometry args={[0.13, 0.042, 12, 30]} />
      </mesh>
      <mesh material={m} position={[0, -0.36, 0]} castShadow>
        <cylinderGeometry args={[0.035, 0.035, 0.46, 14]} />
      </mesh>
      {[-0.44, -0.54].map((y) => (
        <mesh key={y} material={m} position={[0.075, y, 0]} castShadow>
          <boxGeometry args={[0.13, 0.055, 0.05]} />
        </mesh>
      ))}
      <mesh material={material('felt', '#b8412f')} position={[-0.09, -0.24, 0.02]} rotation={[0, 0, 0.35]} castShadow>
        <boxGeometry args={[0.1, 0.24, 0.03]} />
      </mesh>
    </group>
  );
}

/** Pops in and out instead of blinking. */
export function Pop({ on, position, rotation, children }: { on: boolean; position?: V3; rotation?: V3; children: React.ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  const k = useSpring(on ? 1 : 0, 320, 20);
  useFrame(() => {
    const g = ref.current!;
    g.visible = k.current > 0.02;
    g.scale.setScalar(Math.max(0.001, k.current));
  });
  return (
    <group ref={ref} position={position ? [...position] : undefined} rotation={rotation ? [...rotation] : undefined}>
      {children}
    </group>
  );
}

/** Dinner in a paper box. The band round it is the only colour, so a full rack reads at a glance. */
export function MealBox({ scale = 1, band = '#c2492f' }: { scale?: number; band?: string }) {
  return (
    <group scale={scale}>
      <Block mat="paper" tint="#d9cfb8" size={[0.72, 0.5, 0.62]} position={[0, 0.25, 0]} bevel={0.04} />
      <Block mat="paper" tint="#cfc4aa" size={[0.76, 0.09, 0.66]} position={[0, 0.53, 0]} bevel={0.03} />
      <Block mat="enamel" tint={band} size={[0.735, 0.16, 0.635]} position={[0, 0.27, 0]} bevel={0.02} cast={false} />
      <mesh material={material('steel')} position={[0, 0.57, 0]}>
        <torusGeometry args={[0.2, 0.02, 8, 24, Math.PI]} />
      </mesh>
    </group>
  );
}

const disc = new THREE.CylinderGeometry(0.23, 0.23, 0.05, 36);
const hole = new THREE.CylinderGeometry(0.06, 0.06, 0.06, 16);
/** One token for one place on the rack. Blue side up: the place is free. Amber: food is waiting. */
export function Token({ kind, scale = 1 }: { kind: 'empty' | 'full'; scale?: number }) {
  return (
    <group scale={scale} rotation={[Math.PI / 2, 0, 0]}>
      <mesh geometry={disc} material={material('enamel', kind === 'empty' ? '#3f8fb5' : '#e0a23c')} castShadow />
      <mesh geometry={hole} material={material('blackSteel')} position={[0, 0, -0.13]} />
    </group>
  );
}

const chalk = new Map<string, THREE.Material>();
function board(tint: string) {
  let m = chalk.get(tint);
  if (!m) chalk.set(tint, (m = new THREE.MeshStandardMaterial({ color: tint, roughness: 0.92, metalness: 0, envMapIntensity: 0.4 })));
  return m;
}
export interface ChalkLine { readonly text: string; readonly color?: string; readonly size?: number }
/** A framed blackboard with a few written lines, centred. Faces +z. */
export function Chalkboard({ position, rotation, width, height, lines, tint = '#24352f' }: { position: V3; rotation?: V3; width: number; height: number; lines: readonly ChalkLine[]; tint?: string }) {
  const sizes = lines.map((l) => l.size ?? 0.44);
  const total = sizes.reduce((s, x) => s + x, 0) + (lines.length - 1) * 0.06;
  let y = total / 2;
  return (
    <group position={[...position]} rotation={rotation ? [...rotation] : undefined}>
      <Block mat="beech" tint="#a47a4e" size={[width + 0.26, height + 0.26, 0.12]} position={[0, 0, -0.07]} bevel={0.04} />
      <mesh material={board(tint)} receiveShadow>
        <boxGeometry args={[width, height, 0.03]} />
      </mesh>
      {lines.map((l, i) => {
        const mid = y - sizes[i] / 2;
        y -= sizes[i] + 0.06;
        return <Engraving key={i} text={l.text} height={sizes[i]} color={l.color ?? '#d3ccb8'} weight={600} position={[0, mid, 0.03]} />;
      })}
    </group>
  );
}

/** A person's list of steps on a clipboard. The next step is marked; a click takes it. */
export function StepList({ position, rotation, title, tint, lines, next, blocked, live, row = 0.3, width = 3.3, onPick, onSwap }: {
  position: V3;
  rotation?: V3;
  title: string;
  tint: string;
  lines: readonly string[];
  /** Index of the step that comes next; `lines.length` when everything is done. */
  next: number;
  blocked: boolean;
  live: boolean;
  row?: number;
  width?: number;
  onPick: () => void;
  /** Exchanges the first two steps. */
  onSwap?: () => void;
}) {
  const { hot, handlers } = useHot(live && next < lines.length);
  const h = (lines.length + 1) * row + 0.22;
  const mark = useRef<THREE.Mesh>(null);
  const rowY = (i: number) => h / 2 - 0.12 - row * (i + 1.5);
  const y = useSpring(rowY(next), 300, 26);
  useFrame(() => {
    mark.current!.position.y = y.current;
  });
  const done = next >= lines.length;
  return (
    <group position={[...position]} rotation={rotation ? [...rotation] : undefined} {...handlers} onClick={live && !done ? (e) => (e.stopPropagation(), e.delta < 6 && (sfx('press'), onPick())) : undefined}>
      <Block mat="walnut" tint="#8f6444" size={[width + 0.16, h + 0.14, 0.1]} position={[0, 0, -0.07]} bevel={0.04} />
      <Block mat="paper" tint="#a5987a" size={[width, h, 0.03]} bevel={0.01} cast={false} />
      <mesh position={[0, h / 2 - 0.12 - row / 2, 0.017]} material={material('enamel', tint)}>
        <planeGeometry args={[width - 0.08, row]} />
      </mesh>
      <Block mat="brass" size={[0.7, 0.14, 0.12]} position={[0, h / 2 + 0.03, 0.03]} bevel={0.04} />
      <Engraving text={done ? `${title}，做完了` : title} height={row} weight={700} color="#170e04" position={[-width / 2 + 0.12, h / 2 - 0.12 - row / 2, 0.02]} align="left" />
      <mesh ref={mark} visible={!done} position={[0, 0, 0.018]}>
        <planeGeometry args={[width - 0.08, row]} />
        <meshBasicMaterial color={blocked ? '#d98672' : hot ? '#efcb74' : '#d9ae4c'} toneMapped={false} />
      </mesh>
      {lines.map((t, i) => (
        <Engraving key={i} text={t} height={row} weight={i === next ? 700 : 500} color={i < next ? '#6b6049' : '#1a1206'} position={[-width / 2 + 0.12, rowY(i), 0.022]} align="left" />
      ))}
      {onSwap ? <Swap position={[width / 2 - 0.4, (rowY(0) + rowY(1)) / 2, 0.05]} live={live} onPress={onSwap} /> : null}
    </group>
  );
}

/** A brass turnbuckle beside two lines: a press makes them change places. */
function Swap({ position, live, onPress }: { position: V3; live: boolean; onPress: () => void }) {
  const ref = useRef<THREE.Group>(null);
  const { hot, handlers } = useHot(live);
  const turns = useRef(0);
  const a = useSpring(turns.current * Math.PI, 120, 14);
  useFrame(() => {
    ref.current!.rotation.z = a.current;
  });
  return (
    <group position={[...position]} {...handlers} onClick={live ? (e) => {
      e.stopPropagation();
      if (e.delta >= 6) return;
      turns.current += 1;
      sfx('relay');
      onPress();
    } : undefined}>
      <mesh material={material('brass', hot ? '#f2cb80' : '#c99a4c')} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <cylinderGeometry args={[0.38, 0.4, 0.09, 40]} />
      </mesh>
      <group ref={ref} position={[0, 0, 0.05]}>
        {[-1, 1].map((s) => (
          <group key={s} position={[s * 0.12, 0, 0]} rotation={[0, 0, s > 0 ? 0 : Math.PI]}>
            <mesh material={material('blackSteel')} position={[0, -0.05, 0]}>
              <boxGeometry args={[0.06, 0.3, 0.02]} />
            </mesh>
            <mesh material={material('blackSteel')} position={[0, 0.13, 0]} rotation={[-Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.13, 0.13, 0.02, 3]} />
            </mesh>
          </group>
        ))}
      </group>
    </group>
  );
}

const bead = new THREE.SphereGeometry(0.145, 24, 18);
/** Who moved, in order: one bead per step on a steel rod. The newest twelve stay in view. */
export function Beads({ position, order, tints, slots = 12 }: { position: V3; order: readonly number[]; tints: readonly string[]; slots?: number }) {
  const gap = 0.31;
  const w = slots * gap + 0.3;
  const from = Math.max(0, order.length - slots);
  return (
    <group position={[...position]}>
      <Block mat="walnut" tint="#8f6444" size={[w + 0.3, 0.16, 0.5]} position={[0, -0.24, 0]} bevel={0.05} />
      {[-1, 1].map((s) => (
        <Block key={s} mat="brass" size={[0.09, 0.42, 0.24]} position={[(s * w) / 2, -0.02, 0]} />
      ))}
      <mesh material={material('steel')} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.025, 0.025, w, 12]} />
      </mesh>
      {order.slice(from).map((p, i) => (
        <mesh key={from + i} geometry={bead} material={material('enamel', tints[p % tints.length])} position={[-w / 2 + 0.3 + i * gap, 0, 0]} castShadow />
      ))}
    </group>
  );
}
