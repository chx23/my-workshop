import { useFrame } from '@react-three/fiber';
import { useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../platform/audio/sfx.ts';
import { useHot, useSpring } from '../../../platform/three/kit/controls.tsx';
import { Block } from '../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../platform/three/kit/Engraving.tsx';
import type { V3 } from '../../../platform/three/primitives.tsx';
import { DESK } from './layout.ts';

/** Printed labels stand up from the slope, so they face the eye. */
export const UP = -Math.PI / 2 + 0.36;

/** The sloping desk in front of a table. Its children stand on the slope. */
export function Desk({ width = 16.6, children }: { width?: number; children: ReactNode }) {
  return (
    <group position={[0, DESK.y, DESK.z]} rotation={[DESK.lean, 0, 0]}>
      <Block mat="enamel" tint="#22343a" size={[width, 0.24, DESK.depth]} position={[0, -0.12, 0]} bevel={0.06} />
      <Block mat="aluminium" tint="#9aa3ad" size={[width + 0.1, 0.05, 0.07]} position={[0, 0.0, DESK.depth / 2 - 0.02]} bevel={0.02} cast={false} />
      {[-1, 1].map((k) => (
        <Block key={k} mat="blackSteel" size={[0.2, 0.46, DESK.depth + 0.3]} position={[k * (width / 2 + 0.1), -0.08, 0]} bevel={0.06} />
      ))}
      {children}
    </group>
  );
}

/** A paper strip or a lit window lying on the desk. */
export function Plate({ text, position, width, height = 0.32, lit = false, color }: { text: string; position: V3; width: number; height?: number; lit?: boolean; color?: string }) {
  return (
    <group position={[...position]} rotation={[UP, 0, 0]}>
      <Block mat={lit ? 'rubber' : 'paper'} tint={lit ? '#06090b' : '#9aa6a8'} size={[width, height + 0.12, 0.06]} bevel={0.04} />
      <Engraving glow={lit} text={text} height={height} weight={700} color={color ?? (lit ? '#ffc466' : '#0a0f11')} position={[0, 0, 0.04]} />
    </group>
  );
}

/** A square key of milk glass with its lamp inside. */
export function Key({ position, text, width = 1.5, depth = 0.66, on = false, color = '#ffc466', disabled = false, call = false, onPress }: { position: V3; text: string; width?: number; depth?: number; on?: boolean; color?: string; disabled?: boolean; /** The step that comes next. */ call?: boolean; onPress: () => void }) {
  const [down, setDown] = useState(false);
  const { hot, handlers } = useHot(!disabled);
  const cap = useRef<THREE.Group>(null);
  const travel = useSpring(down || on ? 1 : 0, 800, 40);
  useFrame(() => {
    cap.current!.position.y = 0.17 - 0.08 * travel.current;
  });
  const next = call && !disabled;
  return (
    <group position={[...position]}>
      <Block mat="blackSteel" size={[width + 0.16, 0.1, depth + 0.16]} position={[0, 0.04, 0]} bevel={0.03} cast={false} />
      <group
        ref={cap}
        {...handlers}
        onPointerDown={(e) => {
          if (disabled || e.button !== 0) return;
          e.stopPropagation();
          setDown(true);
          window.addEventListener('pointerup', () => setDown(false), { once: true });
        }}
        onClick={(e) => {
          e.stopPropagation();
          if (disabled || e.delta > 6) return;
          sfx('press');
          onPress();
        }}
      >
        <Block mat="plastic" tint={disabled ? (on ? '#86704a' : '#2f3a3f') : on ? '#dcb979' : hot ? '#b9c6c7' : '#93a3a6'} size={[width, 0.26, depth]} bevel={0.07} />
        <mesh position={[0, 0.132, depth / 2 - 0.09]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[width * 0.74, next ? 0.09 : 0.05]} />
          <meshBasicMaterial color={on || next ? color : disabled ? '#2c3438' : '#7c898c'} toneMapped={false} />
        </mesh>
        <Engraving text={text} height={0.4} weight={700} color={disabled && !on ? '#7f8c90' : '#070b0d'} position={[0, 0.134, -0.05]} rotation={[-Math.PI / 2, 0, 0]} />
      </group>
    </group>
  );
}
