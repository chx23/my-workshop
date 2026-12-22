import { useFrame } from '@react-three/fiber';
import { useRef, type ReactNode } from 'react';
import type { Group } from 'three';
import { useSpring } from '../../../../platform/three/kit/controls.tsx';

/** Something that comes along when the player moves to the next place at the bench. */
export function Trolley({ x, z, scale = 1, children }: { x: number; z: number; scale?: number; children: ReactNode }) {
  const ref = useRef<Group>(null);
  const [sx, sz, k] = [useSpring(x, 26, 10), useSpring(z, 26, 10), useSpring(scale, 26, 10)];
  useFrame(() => {
    ref.current!.position.set(sx.current, 0, sz.current);
    ref.current!.scale.setScalar(k.current);
  });
  return <group ref={ref}>{children}</group>;
}
