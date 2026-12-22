import { useFrame } from '@react-three/fiber';
import { useRef, type ReactNode } from 'react';
import type * as THREE from 'three';
import { material } from '../../../../platform/three/kit/materials.ts';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { alongPath } from './geometry.ts';

type Path = readonly (readonly [number, number, number])[];

/**
 * Carries a piece of work along the rail to the next machine. Stage 0: still part of this machine.
 * Stage 1: lifted up to the rail. Stage 2: delivered, and from then on the next machine shows it.
 */
export function Traveller({ stage, lift, ride, rod = 0, onArrive, children }: { stage: 0 | 1 | 2; lift: Path; ride: Path; /** Length of the hook above the thing, up to the rail. */
  rod?: number; onArrive?: () => void; children: ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  const at = useRef<number>(stage);
  useFrame((_, dt) => {
    const before = at.current;
    at.current = stage < before || stageBridge.motionReduced() ? stage : Math.min(stage, before + Math.min(dt, 0.05) / (before < 1 ? 1.1 : 2.6));
    const s = at.current;
    const g = ref.current!;
    g.visible = s > 0 && s < 2;
    if (g.visible) g.position.fromArray(s < 1 ? alongPath(lift, s) : alongPath(ride, s - 1));
    if (before < 2 && s >= 2) onArrive?.();
  });
  return (
    <group ref={ref} visible={false}>
      {children}
      {rod ? (
        <mesh material={material('steel')} position={[0, rod / 2, -0.05]}>
          <cylinderGeometry args={[0.03, 0.03, rod, 8]} />
        </mesh>
      ) : null}
    </group>
  );
}
