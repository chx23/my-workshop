import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import type { V3 } from '../../../../platform/three/primitives.tsx';

/** A look from one word at another: a bow of brass wire, as thick as the attention it carries. */
const glow = {
  first: new THREE.MeshPhysicalMaterial({ color: '#ffc45e', emissive: '#7a4a08', roughness: 0.35, clearcoat: 0.5 }),
  second: new THREE.MeshPhysicalMaterial({ color: '#7fc6d8', emissive: '#0f4350', roughness: 0.35, clearcoat: 0.5 }),
  leak: new THREE.MeshPhysicalMaterial({ color: '#ff7a5f', emissive: '#6b1709', roughness: 0.35, clearcoat: 0.5 }),
};

export function Arc({ from, to, weight, tone, rise = 1 }: { from: V3; to: V3; weight: number; tone: keyof typeof glow; rise?: number }) {
  const g = useMemo(() => {
    const span = Math.abs(to[0] - from[0]);
    const top = Math.max(from[1], to[1]) + (0.55 + span * 0.3) * rise;
    const curve = new THREE.CubicBezierCurve3(new THREE.Vector3(...from), new THREE.Vector3(from[0] + (to[0] - from[0]) * 0.12, top, from[2]), new THREE.Vector3(to[0] - (to[0] - from[0]) * 0.12, top, to[2]), new THREE.Vector3(...to));
    return new THREE.TubeGeometry(curve, 36, 0.012 + 0.15 * weight, 9);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from.join(), to.join(), weight, rise]);
  useEffect(() => () => g.dispose(), [g]);
  const t = useRef(0);
  const seen = useRef('');
  const way = from.join() + to.join();
  if (seen.current !== way) {
    seen.current = way;
    t.current = 0;
  }
  useFrame((_, raw) => {
    if (t.current >= 1 && g.drawRange.count === Infinity) return;
    t.current = stageBridge.motionReduced() ? 1 : Math.min(1, t.current + Math.min(raw, 0.05) * 2.6);
    // the tube is indexed ring by ring, so a growing range lets it reach out from the asking word
    g.setDrawRange(0, t.current >= 1 ? Infinity : Math.floor(t.current * 36) * 9 * 6);
  });
  return <mesh geometry={g} material={glow[tone]} castShadow />;
}
