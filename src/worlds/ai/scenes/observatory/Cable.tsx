import type { ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useHot } from '../../../../platform/three/kit/controls.tsx';
import type { V3 } from '../../../../platform/three/primitives.tsx';

/** A flexible lead between two terminals. It arches up from both ends, thick or thin as asked. */
const live = new THREE.MeshPhysicalMaterial({ color: '#d98a2c', roughness: 0.42, clearcoat: 0.6 });
const cold = new THREE.MeshPhysicalMaterial({ color: '#3f6da8', roughness: 0.42, clearcoat: 0.6 });
const hotSkin = new THREE.MeshPhysicalMaterial({ color: '#ffd487', roughness: 0.35, clearcoat: 0.6, emissive: '#6b4310' });
const ghost = new THREE.MeshBasicMaterial({ color: '#f3d9a4', transparent: true, opacity: 0.34, depthWrite: false });

export function cableCurve(a: V3, b: V3, sag = 0.5): THREE.CubicBezierCurve3 {
  const reach = Math.hypot(b[0] - a[0], b[2] - a[2]) * 0.36;
  return new THREE.CubicBezierCurve3(new THREE.Vector3(...a), new THREE.Vector3(a[0] + reach, a[1] + sag, a[2]), new THREE.Vector3(b[0] - reach, b[1] + sag, b[2]), new THREE.Vector3(...b));
}

export function Cable({ from, to, via, radius = 0.055, tone, sag, onPress }: { from: V3; to: V3; /** Points to pass on the way, for a lead laid along the bench. */ via?: readonly V3[]; radius?: number; tone: 'plus' | 'minus' | 'ghost'; sag?: number; onPress?: () => void }) {
  const [tube, grip] = useMemo(() => {
    const c = via ? new THREE.CatmullRomCurve3([from, ...via, to].map((p) => new THREE.Vector3(...p))) : cableCurve(from, to, sag);
    return [new THREE.TubeGeometry(c, via ? 72 : 28, radius, 10), new THREE.TubeGeometry(c, via ? 36 : 14, 0.24, 6)];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from.join(), to.join(), via?.join(), radius, sag]);
  useEffect(() => () => (tube.dispose(), grip.dispose()), [tube, grip]);
  const { hot, handlers } = useHot(onPress !== undefined);
  return (
    <group>
      <mesh geometry={tube} material={tone === 'ghost' ? (hot ? hotSkin : ghost) : hot ? hotSkin : tone === 'plus' ? live : cold} castShadow={tone !== 'ghost'} />
      {onPress ? <mesh geometry={grip} visible={false} {...handlers} onClick={(e: ThreeEvent<MouseEvent>) => (e.stopPropagation(), e.delta < 6 && onPress())} /> : null}
    </group>
  );
}
