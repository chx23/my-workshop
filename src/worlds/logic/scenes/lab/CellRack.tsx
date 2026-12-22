import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import * as THREE from 'three';
import { useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import type { Signal } from '../../engine/contracts.ts';
import { FlipDots } from './Chip.tsx';
import { FACE_TILT } from './Readout.tsx';

export interface Cell {
  readonly name: string;
  readonly bits: number;
  readonly value: Signal | undefined;
  /** Its word line is up. */
  readonly on: boolean;
  /** The next tick will write it. */
  readonly open: boolean;
}

const W = 4;
const ROW = 0.74;
const rod = new THREE.CylinderGeometry(0.035, 0.035, 1, 10).rotateZ(Math.PI / 2);
const rodCold = new THREE.Color('#7a6a48');
const rodHot = new THREE.Color('#ffc65a').multiplyScalar(1.7);
const rodOpen = new THREE.Color('#ff8a4a').multiplyScalar(1.7);

function Row({ cell, y }: { cell: Cell; y: number }) {
  const mat = useRef<THREE.MeshBasicMaterial>(null);
  const slab = useRef<THREE.Group>(null);
  const k = useSpring(cell.on ? 1 : 0, 240, 24);
  useFrame(() => {
    mat.current!.color.lerpColors(rodCold, cell.open ? rodOpen : rodHot, Math.min(1, Math.max(0, k.current)));
    slab.current!.position.z = 0.03 + k.current * 0.1;
  });
  const wide = cell.bits > 4;
  return (
    <group position={[0, y, 0]}>
      <mesh geometry={rod} position={[0, -ROW / 2 + 0.05, 0.06]} scale={[W - 0.2, 1, 1]}>
        <meshBasicMaterial ref={mat} toneMapped={false} />
      </mesh>
      <group ref={slab}>
        <Block mat="ceramic" tint="#cfc6b4" size={[W - 0.3, ROW - 0.18, 0.12]} position={[0, 0.03, 0]} bevel={0.04} />
        <Engraving text={cell.name} height={0.47} weight={700} color="#1d1204" align="left" position={[-W / 2 + 0.26, 0.03, 0.066]} />
        <group position={[wide ? 0.32 : 0.36, 0.03, 0.1]} rotation={[Math.PI / 2, 0, 0]}>
          <FlipDots value={cell.value} bits={cell.bits} width={wide ? 1.86 : 1.7} size={0.4} position={[0, 0, 0]} />
        </group>
        <Engraving text={typeof cell.value === 'number' ? String(cell.value) : '?'} height={0.46} weight={700} mono color="#1d1204" position={[W / 2 - 0.5, 0.03, 0.066]} />
      </group>
    </group>
  );
}

/** What the board remembers, one shelf to a word. The rod under a shelf glows while its word line is up. */
export function CellRack({ position, cells, title }: { position: V3; cells: readonly Cell[]; title: string }) {
  const h = 4 * ROW + 0.72;
  return (
    <group position={[...position]}>
      <Block mat="walnut" tint="#b98d62" size={[W - 0.3, 0.3, 1.5]} position={[0, 0.15, -0.55]} />
      <group position={[0, h * 0.41 + 0.24, -0.3]} rotation={[FACE_TILT, 0, 0]}>
        <Block mat="walnut" tint="#c9a077" size={[W + 0.2, h + 0.1, 0.28]} position={[0, 0, -0.14]} bevel={0.06} />
        <Engraving text={title} height={0.48} color="#f3e6cc" weight={700} position={[0, h / 2 - 0.34, 0.012]} />
        {cells.map((c, i) => (
          <Row key={c.name} cell={c} y={h / 2 - 0.68 - (i + 0.5) * ROW} />
        ))}
      </group>
    </group>
  );
}
