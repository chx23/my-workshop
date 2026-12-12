import { useFrame } from '@react-three/fiber';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import { stageBridge } from '../../../platform/three/stageBridge.ts';
import type { V3 } from '../../../platform/three/primitives.tsx';

/**
 * A group that glides to `to` whenever it changes (critically damped), so objects move in
 * response to player actions instead of teleporting. Snaps under reduced motion.
 */
export function Glide({ to, speed = 7, scale = 1, children }: { to: V3; speed?: number; scale?: number; children: ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  const target = useRef(new THREE.Vector3(...to));
  const first = useRef(true);
  target.current.set(to[0], to[1], to[2]);
  useFrame((_, dt) => {
    const g = ref.current;
    if (!g) return;
    if (first.current || stageBridge.motionReduced()) {
      first.current = false;
      g.position.copy(target.current);
      g.scale.setScalar(scale);
      return;
    }
    const k = 1 - Math.exp(-speed * Math.min(dt, 0.1));
    g.position.lerp(target.current, k);
    const s = g.scale.x + (scale - g.scale.x) * k;
    g.scale.setScalar(s);
  });
  return <group ref={ref}>{children}</group>;
}

/**
 * Seconds since `trigger` last changed, re-rendering at ~30 fps until `end`. Starts at `end`
 * on mount and under reduced motion, so a freshly opened level shows the settled state.
 */
export function useReplayClock(trigger: unknown, end: number): number {
  const [t, setT] = useState(end);
  const start = useRef<number | null>(null);
  const first = useRef(true);
  const last = useRef(0);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (stageBridge.motionReduced()) return;
    start.current = performance.now();
    last.current = 0;
    setT(0);
  }, [trigger]);
  useFrame(() => {
    if (start.current === null) return;
    const e = (performance.now() - start.current) / 1000;
    if (stageBridge.motionReduced() || e >= end) {
      start.current = null;
      setT(end);
    } else if (e - last.current > 1 / 30) {
      last.current = e;
      setT(e);
    }
  });
  return t;
}

/** Eases 0→1. */
export const ease = (x: number) => {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
};

/** A thin arrow (shaft + cone) pointing down at `at` from `height` above it. */
export function DownArrow({ at, color, height = 0.9 }: { at: V3; color: string; height?: number }) {
  return (
    <group position={[at[0], at[1] + height / 2 + 0.12, at[2]]}>
      <mesh position={[0, height * 0.12, 0]}>
        <cylinderGeometry args={[0.03, 0.03, height * 0.7, 8]} />
        <meshBasicMaterial color={new THREE.Color(color).multiplyScalar(1.6)} toneMapped={false} />
      </mesh>
      <mesh position={[0, -height * 0.32, 0]} rotation={[Math.PI, 0, 0]}>
        <coneGeometry args={[0.11, 0.24, 14]} />
        <meshBasicMaterial color={new THREE.Color(color).multiplyScalar(1.8)} toneMapped={false} />
      </mesh>
    </group>
  );
}

/** Points along a raised arc between two points (for pointer arcs and flying records). */
export function arcPoints(a: V3, b: V3, lift = 1, segments = 24): V3[] {
  const pts: V3[] = [];
  for (let k = 0; k <= segments; k += 1) {
    const t = k / segments;
    const y = a[1] + (b[1] - a[1]) * t + Math.sin(Math.PI * t) * lift;
    pts.push([a[0] + (b[0] - a[0]) * t, y, a[2] + (b[2] - a[2]) * t]);
  }
  return pts;
}
