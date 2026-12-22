import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import type * as THREE from 'three';
import { useHot, useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import type { TttBoard } from '../../engine/search/tictactoe.ts';
import { TrayFrame, slotAt } from './Tray.tsx';

/** Noughts and crosses with wooden pieces. Pieces drop in when the position gains them. */
export function GameTray({ board, live, onCell }: { board: TttBoard; live: boolean; onCell: (cell: number) => void }) {
  return (
    <TrayFrame tint="#7c5f49">
      {board.map((v, i) => (
        <Square key={i} cell={i} live={live && v === 0} onPick={() => onCell(i)} />
      ))}
      {board.map((v, i) => (v === 0 ? null : <Piece key={`${i}-${v}`} cell={i} cross={v === 1} />))}
    </TrayFrame>
  );
}

function Square({ cell, live, onPick }: { cell: number; live: boolean; onPick: () => void }) {
  const [x, y] = slotAt(cell);
  const { hot, handlers } = useHot(live);
  return (
    <group position={[x, y, 0.02]} {...handlers} onClick={live ? (e) => (e.stopPropagation(), e.delta < 6 && onPick()) : undefined}>
      <Block mat="beech" tint={hot ? '#fff0c8' : (cell & 1) === 0 ? '#e9d2ae' : '#c9a67c'} size={[0.84, 0.84, 0.08]} bevel={0.02} />
    </group>
  );
}

function Piece({ cell, cross }: { cell: number; cross: boolean }) {
  const ref = useRef<THREE.Group>(null);
  const first = useRef(true);
  const [x, y] = slotAt(cell);
  const drop = useRef(1.4);
  const z = useSpring(0, 260, 20);
  useFrame((_, dt) => {
    if (first.current) first.current = false;
    drop.current = Math.max(0, drop.current - dt * 6);
    ref.current!.position.set(x, y, 0.16 + drop.current + z.current);
  });
  return (
    <group ref={ref}>
      {cross ? (
        [Math.PI / 4, -Math.PI / 4].map((r) => <Block key={r} mat="enamel" tint="#2f5b86" size={[0.74, 0.17, 0.17]} rotation={[0, 0, r]} bevel={0.05} />)
      ) : (
        <mesh material={material('enamel', '#c4502c')} castShadow>
          <torusGeometry args={[0.25, 0.09, 14, 40]} />
        </mesh>
      )}
    </group>
  );
}
