import { useFrame } from '@react-three/fiber';
import { useRef, type ReactNode } from 'react';
import type * as THREE from 'three';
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
  useFrame((_, dt) => {
    const g = ref.current;
    if (!g) return;
    g.rotation.x = reducedMotion ? target : g.rotation.x + (target - g.rotation.x) * Math.min(1, dt * 14);
  });
  return (
    <group ref={ref} position={[0, 0.16, 0]} rotation={[target, 0, 0]}>
      <mesh position={[0, 0.34, 0]}>
        <boxGeometry args={[0.2, 0.62, 0.2]} />
        <meshStandardMaterial color={on ? tint : COLORS.ink3} emissive={on ? tint : COLORS.bit0} emissiveIntensity={on ? 0.9 : 0.2} metalness={0.4} roughness={0.35} />
      </mesh>
      <mesh position={[0, 0.7, 0]}>
        <sphereGeometry args={[0.17, 16, 16]} />
        <meshStandardMaterial color={on ? tint : COLORS.ink2} emissive={on ? tint : COLORS.bit0} emissiveIntensity={on ? 1.2 : 0.15} metalness={0.3} roughness={0.3} />
      </mesh>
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
        return (
          <group key={bit} position={[x, 0, 0]}>
            <ChipBlock
              position={[0, 0.12, 0]}
              size={[0.86, 0.24, 1.25]}
              color={on ? tint : COLORS.bit0}
              glow={on ? 0.7 : emph ? 0.5 : 0.1}
              onClick={
                onToggle
                  ? (e) => {
                      e.stopPropagation();
                      onToggle(bit);
                    }
                  : undefined
              }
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
