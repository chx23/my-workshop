import { useFrame } from '@react-three/fiber';
import { useRef, type ReactNode } from 'react';
import type * as THREE from 'three';
import { useSpring } from '../../../../platform/three/kit/controls.tsx';

/** Things hung on the rail are hoisted out of the way when it is not their turn. */
export function Hoist({ down, children }: { down: boolean; children: ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  const k = useSpring(down ? 0 : 1, 34, 10);
  useFrame(() => {
    ref.current!.position.y = k.current * 9;
    ref.current!.visible = k.current < 0.96;
  });
  return <group ref={ref}>{children}</group>;
}
