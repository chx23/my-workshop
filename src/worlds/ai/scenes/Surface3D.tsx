import { useMemo } from 'react';
import * as THREE from 'three';

/**
 * A height-field surface y = height(x, z) over a rectangle, with per-vertex colours. The
 * geometry is rebuilt only when `deps` changes, never per frame.
 */
export function Surface3D({
  height,
  color,
  x,
  z,
  res,
  opacity = 0.85,
  wire = false,
  deps,
}: {
  height: (x: number, z: number) => number;
  /** RGB in 0..1 for a vertex. */
  color: (y: number, x: number, z: number) => readonly [number, number, number];
  x: readonly [number, number];
  z: readonly [number, number];
  res: number;
  opacity?: number;
  wire?: boolean;
  deps: unknown;
}) {
  const geom = useMemo(() => {
    const g = new THREE.PlaneGeometry(x[1] - x[0], z[1] - z[0], res, res);
    g.rotateX(-Math.PI / 2);
    g.translate((x[0] + x[1]) / 2, 0, (z[0] + z[1]) / 2);
    const pos = g.attributes.position as THREE.BufferAttribute;
    const cols = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i += 1) {
      const px = pos.getX(i);
      const pz = pos.getZ(i);
      const y = height(px, pz);
      pos.setY(i, y);
      const c = color(y, px, pz);
      cols[i * 3] = c[0];
      cols[i * 3 + 1] = c[1];
      cols[i * 3 + 2] = c[2];
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    g.computeVertexNormals();
    return g;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deps, res]);
  return (
    <group>
      <mesh geometry={geom}>
        <meshStandardMaterial vertexColors transparent opacity={opacity} side={THREE.DoubleSide} roughness={0.55} metalness={0.05} emissive="#ffffff" emissiveIntensity={0.08} depthWrite={opacity >= 1} />
      </mesh>
      {wire ? (
        <mesh geometry={geom}>
          <meshBasicMaterial wireframe vertexColors transparent opacity={0.22} toneMapped={false} />
        </mesh>
      ) : null}
    </group>
  );
}

/** Hex colour to linear RGB triple, cached. */
const cache = new Map<string, readonly [number, number, number]>();
export function rgb(hex: string): readonly [number, number, number] {
  let v = cache.get(hex);
  if (!v) {
    const c = new THREE.Color(hex);
    v = [c.r, c.g, c.b];
    cache.set(hex, v);
  }
  return v;
}
export function mixRgb(a: readonly [number, number, number], b: readonly [number, number, number], t: number): [number, number, number] {
  const k = Math.max(0, Math.min(1, t));
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
}
