import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { useHot, useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { CARDS } from '../../levels/cards.ts';
import { textWidth } from './boardPlan.ts';
import { TRAY, wells } from './layout.ts';

function Card({ text, x, z, w, d, disabled, onPlay }: { text: string; x: number; z: number; w: number; d: number; disabled: boolean; onPlay: () => void }) {
  const ref = useRef<THREE.Group>(null);
  const { hot, handlers } = useHot(!disabled);
  const up = useSpring(hot ? 1 : 0, 420, 26);
  const kick = useRef(0);
  useFrame((_, dt) => {
    kick.current = Math.max(0, kick.current - dt * 3);
    ref.current!.position.y = 0.2 + up.current * 0.1 + Math.sin(kick.current * Math.PI) * 0.7;
    ref.current!.rotation.x = -up.current * 0.12;
  });
  const big = /:/.test(text);
  return (
    <group position={[x, 0, z]}>
      <group
        ref={ref}
        {...handlers}
        userData={{ card: text }}
        onClick={(e) => {
          e.stopPropagation();
          if (disabled || e.delta > 6) return;
          kick.current = 1;
          sfx('pluck');
          onPlay();
        }}
      >
        <Block mat="paper" tint={big ? '#b39a62' : '#a9a792'} size={[w - 0.1, 0.05, d - 0.1]} position={[0, 0, 0]} bevel={0.02} />
        <Engraving text={text} height={Math.min(0.5, (w - 0.2) / textWidth(text))} weight={700} color="#0b1013" position={[0, 0.031, 0]} rotation={[-Math.PI / 2, 0, 0]} />
      </group>
    </group>
  );
}

/** Instructions as cards. Play one and it is written into the listing after the marked line. */
export function CardTray({ disabled, onPlay }: { disabled: boolean; onPlay: (card: string) => void }) {
  const { w, d, at } = wells(CARDS.length);
  return (
    <group>
      <Block mat="walnut" tint="#c9a077" size={[TRAY.width, 0.14, TRAY.depth]} position={[0, 0.07, 0]} bevel={0.03} />
      <Block mat="felt" tint="#1d3a46" size={[TRAY.width - 0.24, 0.03, TRAY.depth - 0.24]} position={[0, 0.15, 0]} cast={false} />
      {CARDS.map((c, i) => (
        <Card key={c} text={c} x={at(i)[0]} z={at(i)[1]} w={w} d={d} disabled={disabled} onPlay={() => onPlay(c)} />
      ))}
    </group>
  );
}
