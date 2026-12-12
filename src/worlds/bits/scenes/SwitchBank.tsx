import { useFrame } from '@react-three/fiber';
import { useRef, type ReactNode } from 'react';
import type * as THREE from 'three';
import { springStep } from './stageMath.ts';
import { sfx } from '../../../platform/audio/sfx.ts';
import { ChipBlock, COLORS, Label, glowColor, type V3 } from '../../../platform/three/primitives.tsx';

/**
 * A row of chunky toggle switches with an LED in front of each — the tactile "bit" of the
 * bits world. Bit n−1 sits on the left. Levers swing with a short damped motion.
 */

export interface SwitchBankProps {
  readonly pattern: number;
  readonly bits: number;
  readonly position?: V3;
  readonly spacing?: number;
  readonly onToggle?: (bit: number) => void;
  /** Label above each switch, leftmost first (null hides it). */
  readonly captions?: readonly (ReactNode | null)[] | null;
  /** Colour of the "on" state per switch, leftmost first. */
  readonly tints?: readonly string[];
  /** Index (bit number) of a switch to emphasise. */
  readonly pulseBit?: number;
  readonly scale?: number;
  readonly reducedMotion?: boolean;
}

function Lever({ on, tint, reducedMotion }: { on: boolean; tint: string; reducedMotion?: boolean }) {
  const ref = useRef<THREE.Group>(null);
  const target = on ? -0.55 : 0.55;
  const swing = useRef({ x: target, v: 0 });
  useFrame((_, dt) => {
    const s = swing.current;
    if (!ref.current || (s.x === target && !s.v)) return;
    [s.x, s.v] = springStep(s.x, s.v, target, 410, 25, dt);
    if (reducedMotion || (Math.abs(s.x - target) < 0.001 && Math.abs(s.v) < 0.01)) {
      s.x = target;
      s.v = 0;
    }
    ref.current.rotation.x = s.x;
  });
  return (
    <group position={[0, 0.27, 0]}>
      <mesh>
        <cylinderGeometry args={[0.18, 0.24, 0.12, 6]} />
        <meshStandardMaterial metalness={0.87} roughness={0.3} color={COLORS.ink2} />
      </mesh>
      <mesh position={[0, 0.072, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.12, 0.03, 6, 20]} />
        <meshStandardMaterial color={COLORS.wafer} roughness={0.6} />
      </mesh>
      <group ref={ref} rotation={[swing.current.x, 0, 0]}>
        <mesh position={[0, 0.27, 0]} castShadow>
          <cylinderGeometry args={[0.082, 0.064, 0.54, 16]} />
          <meshStandardMaterial color={COLORS.ink} metalness={0.92} roughness={0.19} />
        </mesh>
        <mesh position={[0, 0.57, 0]} castShadow>
          <capsuleGeometry args={[0.135, 0.21, 4, 16]} />
          <meshPhysicalMaterial color={on ? tint : COLORS.ink2} clearcoat={1} roughness={0.4} emissive={on ? tint : COLORS.bit0} emissiveIntensity={on ? 0.56 : 0.1} />
        </mesh>
        <mesh position={[0, 0.44, 0]}>
          <cylinderGeometry args={[0.137, 0.115, 0.06, 16]} />
          <meshStandardMaterial color={COLORS.gold} metalness={0.86} roughness={0.18} />
        </mesh>
      </group>
    </group>
  );
}

export function SwitchBank({ pattern, bits, position = [0, 0, 0], spacing = 1.15, onToggle, captions, tints, pulseBit, scale = 1, reducedMotion }: SwitchBankProps) {
  const x0 = -((bits - 1) * spacing) / 2;
  return (
    <group position={[...position]} scale={scale}>
      {Array.from({ length: bits }, (_, pos) => {
        const bit = bits - 1 - pos;
        const on = ((pattern >> bit) & 1) === 1;
        const tint = tints?.[pos] ?? COLORS.gold;
        const x = x0 + pos * spacing;
        const caption = captions === null ? null : (captions?.[pos] ?? String(2 ** bit));
        const emph = pulseBit === bit;
        const toggle = onToggle ? (e: import('@react-three/fiber').ThreeEvent<MouseEvent>) => {
          e.stopPropagation();
          if (e.delta > 4) return;
          sfx('toggle', { pitch: on ? 0.84 : 1.08 });
          onToggle(bit);
        } : undefined;
        return (
          <group key={bit} onClick={toggle} position={[x, 0, 0]}>
            <ChipBlock
              position={[0, 0.12, 0]}
              size={[0.86, 0.24, 1.25]}
              color={on ? tint : COLORS.bit0}
              glow={on ? 0.7 : emph ? 0.5 : 0.1}
              onClick={toggle}
            />
            <Lever on={on} tint={tint} reducedMotion={reducedMotion} />
            <mesh position={[0, 0.3, 0.5]}>
              <sphereGeometry args={[0.09, 12, 12]} />
              <meshBasicMaterial color={on ? glowColor(tint, 2.6) : COLORS.bit0} toneMapped={false} />
            </mesh>
            {caption !== null ? (
              <Label position={[0, 0.05, 0.95]} tone={on ? 'gold' : 'dim'} size="sm">
                {caption}
              </Label>
            ) : null}
          </group>
        );
      })}
    </group>
  );
}
