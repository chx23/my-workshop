import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import type * as THREE from 'three';
import { COLORS, InstancedCells, type CellSpec } from '../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../platform/three/stageBridge.ts';
import { springStep } from './sceneMath.ts';

/** Brushed bezel and exposed gold edge contacts for a bank of eight registers. */
export function RegisterBank({ x, dx, z }: { x: number; dx: number; z: number }) {
  const contacts = useMemo(() => {
    const out: CellSpec[] = [];
    for (let i = 0; i < 8; i++) {
      for (let j = -2; j <= 2; j++) {
        out.push({ position: [x + i * dx + j * 0.08, 0.042, z + 0.31], scale: [0.049, 0.038, 0.15], color: COLORS.gold });
      }
      out.push({ position: [x + i * dx, 0.025, z], scale: [0.54, 0.05, 0.56], color: COLORS.ink3 });
    }
    return out;
  }, [x, dx, z]);
  return (
    <group>
      <InstancedCells cells={contacts} size={1} emissive={0.1} />
      <mesh position={[x + dx * 3.5, 0.013, z]}>
        <boxGeometry args={[dx * 8 + 0.15, 0.026, 0.9]} />
        <meshStandardMaterial metalness={0.72} roughness={0.29} color={COLORS.oxide2} />
      </mesh>
    </group>
  );
}

/** A write drives the register down against its spring-loaded socket, including repeat writes. */
export function RegisterLatch({ written, trigger, children }: { written: boolean; trigger: unknown; children: ReactNode }) {
  const group = useRef<THREE.Group>(null);
  const velocity = useRef(0);
  useLayoutEffect(() => {
    if (group.current && written && !stageBridge.motionReduced()) {
      group.current.scale.y = 0.55;
      velocity.current = 0;
    }
  }, [trigger, written]);
  useFrame((_, dt) => {
    const g = group.current;
    if (!g || (g.scale.y === 1 && !velocity.current)) return;
    [g.scale.y, velocity.current] = springStep(g.scale.y, velocity.current, 1, 390, 24, dt);
    if (stageBridge.motionReduced() || (Math.abs(g.scale.y - 1) < 0.001 && Math.abs(velocity.current) < 0.01)) {
      g.scale.y = 1;
      velocity.current = 0;
    }
  });
  return <group ref={group}>{children}</group>;
}
