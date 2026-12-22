import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import type * as THREE from 'three';
import { useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { toI16 } from '../../engine/isa.ts';
import { AMBER, GREEN, Window } from '../hall/parts.tsx';

/** Memory as a chest of drawers. The one being read slides out; the pointer R1 is a brass hand under a drawer. */

const PITCH_X = 1.24;
const PITCH_Y = 1.32;
const CELLS = 8;
const spot = (i: number): V3 => [((i % 4) - 1.5) * PITCH_X, 1.22 - Math.floor(i / 4) * PITCH_Y, 0];
const BASE = 0x600;
const RESULT = 0x620;

export function Drawers({ position, read, pointer, hot, kind }: { position: V3; read: (addr: number) => number; pointer: number; hot: number | null; kind: 'read' | 'write' | null }) {
  const hand = useRef<THREE.Group>(null);
  const i = pointer - BASE;
  const inside = i >= 0 && i < CELLS;
  const at = spot(Math.max(0, Math.min(CELLS - 1, i)));
  const x = useSpring(at[0], 190, 17);
  const y = useSpring(at[1], 190, 17);
  useFrame(() => {
    hand.current!.position.set(x.current, y.current - 0.58, 0.2);
  });
  const n = read(BASE);
  return (
    <group position={[...position]}>
      <Block mat="walnut" size={[5.12, 3.96, 0.14]} position={[0, -0.02, -0.08]} bevel={0.06} />
      {Array.from({ length: CELLS }, (_, k) => {
        const addr = BASE + k;
        return <Drawer key={k} at={spot(k)} addr={addr} value={toI16(read(addr))} open={hot === addr} label={k === 0 ? '个数' : addr.toString(16).toUpperCase()} color={k === 0 ? '#9fd8ff' : k <= n ? AMBER : '#7a6a48'} />;
      })}
      <group position={[0, -1.52, 0]}>
        <Drawer at={[-0.62, 0, 0]} wide addr={RESULT} value={toI16(read(RESULT))} open={hot === RESULT} label="" color={kind === 'write' && hot === RESULT ? GREEN : '#c7a566'} />
        <Engraving text="总和写进 620" height={0.3} color="#f0e2bd" position={[1.35, 0, 0.02]} />
      </group>
      <group ref={hand} visible={inside}>
        <mesh material={material('brass')} rotation={[0, 0, 0]} castShadow>
          <coneGeometry args={[0.13, 0.24, 4]} />
        </mesh>
        <Engraving text="R1" mono height={0.27} weight={700} color="#ffd489" position={[0.3, -0.02, 0.04]} />
      </group>
      {inside ? null : <Engraving glow text={`R1 指到了 ${pointer.toString(16).toUpperCase().padStart(3, '0')}，不在这排抽屉里`} height={0.29} color="#ffd489" position={[0, -0.86, 0.06]} />}
    </group>
  );
}

function Drawer({ at, addr, value, open, label, color, wide = false }: { at: V3; addr: number; value: number; open: boolean; label: string; color: string; wide?: boolean }) {
  const ref = useRef<THREE.Group>(null);
  const out = useSpring(open ? 0.42 : 0, 240, 16);
  useFrame(() => {
    ref.current!.position.z = out.current;
  });
  const w = wide ? 1.7 : 1.1;
  return (
    <group position={[...at]}>
      <mesh material={material('blackSteel')} position={[0, 0, 0]}>
        <planeGeometry args={[w, 0.76]} />
      </mesh>
      <group ref={ref} userData={{ drawer: addr }}>
        <Block mat="enamel" tint={open ? '#f0d9a0' : '#c4b48d'} size={[w - 0.04, 0.74, 0.5]} position={[0, 0, -0.2]} bevel={0.04} />
        <Window position={[0, label ? -0.1 : 0, 0.08]} width={w - 0.24} height={0.38} size={0.36} text={String(value)} color={color} frame="steel" />
        {label ? <Engraving text={label} mono={label !== '个数'} height={0.28} weight={700} color="#2b1f0d" position={[0, 0.25, 0.056]} /> : null}
      </group>
    </group>
  );
}
