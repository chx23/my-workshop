import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { glowColor } from '../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../platform/three/stageBridge.ts';

const MAX_COLUMNS = 16;

/**
 * Small glowing orbs rising up each token's column of light, swelling as they pass through a
 * Transformer layer: the prompt flowing up through the stack. One instanced draw call; the
 * matrices are rewritten each frame without allocating. Hidden under reduced motion.
 */
export function TokenStream({
  xs,
  colors,
  y0,
  y1,
  plates,
  perColumn,
  boost = 0,
}: {
  xs: readonly number[];
  colors: readonly string[];
  y0: number;
  y1: number;
  /** Heights of the layer plates, where an orb brightens. */
  plates: readonly number[];
  perColumn: number;
  /** 0..1: faster, brighter flow (the pass show). */
  boost?: number;
}) {
  const capacity = MAX_COLUMNS * perColumn;
  const mesh = useRef<THREE.InstancedMesh>(null);
  const tmp = useMemo(() => ({ m: new THREE.Matrix4(), q: new THREE.Quaternion(), v: new THREE.Vector3(), s: new THREE.Vector3(), c: new THREE.Color() }), []);
  const count = Math.min(MAX_COLUMNS, xs.length) * perColumn;
  const boostNow = useRef(0);
  // phase is integrated, not elapsedTime × speed, so a speed change never jumps the stream
  const phaseNow = useRef(0);
  useLayoutEffect(() => {
    const im = mesh.current;
    if (!im) return;
    for (let i = 0; i < count; i += 1) {
      const col = Math.floor(i / perColumn);
      im.setColorAt(i, tmp.c.copy(glowColor(colors[col] ?? '#ffffff', 1.5)));
    }
    im.count = count;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
  }, [count, colors, perColumn, tmp]);

  useFrame((_, dt) => {
    const im = mesh.current;
    if (!im) return;
    const reduced = stageBridge.motionReduced();
    im.visible = !reduced;
    if (reduced) return;
    boostNow.current += (boost - boostNow.current) * (1 - Math.exp(-dt * 3));
    const b = boostNow.current;
    phaseNow.current = (phaseNow.current + dt * (0.16 + 0.22 * b)) % 1000;
    const t = phaseNow.current;
    const span = y1 - y0;
    for (let i = 0; i < count; i += 1) {
      const col = Math.floor(i / perColumn);
      const k = i % perColumn;
      const phase = (t + col * 0.137 + k / perColumn) % 1;
      const y = y0 + phase * span;
      let bump = 0;
      for (const p of plates) bump += Math.exp(-(((y - p) / 0.22) ** 2));
      const fade = Math.sin(Math.PI * phase) ** 0.6;
      const r = 0.09 * fade * (1 + 0.9 * bump) * (1 + 0.5 * b);
      tmp.v.set(xs[col], y, 0);
      tmp.s.setScalar(Math.max(1e-4, r));
      im.setMatrixAt(i, tmp.m.compose(tmp.v, tmp.q, tmp.s));
    }
    im.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, capacity]} frustumCulled={false}>
      <sphereGeometry args={[1, 14, 14]} />
      <meshBasicMaterial toneMapped={false} transparent opacity={0.9} blending={THREE.AdditiveBlending} depthWrite={false} />
    </instancedMesh>
  );
}
