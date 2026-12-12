import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { glowColor } from '../../../platform/three/primitives.tsx';

/**
 * A band that follows a curve in the x–y plane and has `width` along z: a 3D "ribbon" plot of
 * y = f(x). Built once per `deps`.
 */
export function Ribbon({ points, z, width, color, opacity = 0.9, glow = 0.6, deps }: { points: readonly (readonly [number, number])[]; z: number; width: number; color: string; opacity?: number; glow?: number; deps: unknown }) {
  const geom = useMemo(() => {
    const pos: number[] = [];
    const idx: number[] = [];
    points.forEach(([x, y], i) => {
      pos.push(x, y, z - width / 2, x, y, z + width / 2);
      if (i > 0) {
        const a = (i - 1) * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deps, z, width]);
  const edge = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(points.flatMap(([x, y]) => [x, y, z + width / 2]), 3));
    return g;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deps, z, width]);
  useEffect(() => () => geom.dispose(), [geom]);
  useEffect(() => () => edge.dispose(), [edge]);
  return (
    <group>
      <mesh geometry={geom}>
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={glow} side={THREE.DoubleSide} transparent opacity={opacity} roughness={0.4} />
      </mesh>
      <line>
        <primitive object={edge} attach="geometry" />
        <lineBasicMaterial color={glowColor(color, 1.6)} toneMapped={false} />
      </line>
    </group>
  );
}
