import type { ThreeEvent } from '@react-three/fiber';
import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import type * as THREE from 'three';
import { sfx } from '../../audio/sfx.ts';
import { Engraving } from './Engraving.tsx';
import { useHot, useSpring } from './controls.tsx';
import { Block, type TaskCard } from './displays.tsx';
import type { V3 } from '../primitives.tsx';

/** A leaning walnut board with one ivory card per question. The current card stands proud. */
export function CardBoard({ position, rotation = [-0.42, 0.24, 0], cards, value, live, onPick }: { position: V3; rotation?: V3; cards: readonly TaskCard[]; value: number; live: boolean; onPick: (i: number) => void }) {
  const h = cards.length * 0.46 + 0.24;
  return (
    <group position={[...position]} rotation={[...rotation]}>
      <Block mat="walnut" size={[2.5, h, 0.14]} position={[0, h / 2, -0.09]} bevel={0.05} />
      <Block mat="brass" size={[2.5, 0.06, 0.2]} position={[0, 0.02, -0.02]} />
      {cards.map((c, i) => (
        <Card key={i} card={c} y={h - 0.35 - i * 0.46} current={i === value} live={live} onPick={() => onPick(i)} />
      ))}
    </group>
  );
}

function Card({ card, y, current, live, onPick }: { card: TaskCard; y: number; current: boolean; live: boolean; onPick: () => void }) {
  const ref = useRef<THREE.Group>(null);
  const { hot, handlers } = useHot(live && !current);
  const out = useSpring(current ? 1 : hot ? 0.45 : 0, 240, 20);
  useFrame(() => {
    ref.current!.position.set(0.12 * out.current, y, 0.03 + 0.12 * out.current);
  });
  const lamp = card.state === 'done' ? '#f5c451' : card.state === 'fail' ? '#ff6f61' : '#3a3028';
  return (
    <group ref={ref} {...handlers} onClick={live ? (e: ThreeEvent<MouseEvent>) => (e.stopPropagation(), e.delta < 6 && (sfx('press'), onPick())) : undefined}>
      <Block mat="paper" tint={current ? '#e2c688' : '#b0a58c'} size={[2.2, 0.39, 0.06]} bevel={0.03} />
      <Engraving text={card.label} height={0.29} weight={700} color="#0d0703" position={[-0.98, 0, 0.034]} align="left" />
      <mesh position={[0.94, 0, 0.035]}>
        <circleGeometry args={[0.065, 20]} />
        <meshBasicMaterial color={lamp} toneMapped={false} />
      </mesh>
    </group>
  );
}
