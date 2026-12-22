import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import type { V3 } from '../../../../platform/three/primitives.tsx';

/**
 * A word as the machine keeps it: sixteen numbers, one pin each. Amber pins stand above the brass
 * line, blue ones below it. All rows share one instanced mesh.
 */
export const PIN_ROW = 2.72;
const N = 16;
const STEP = 0.165;
const ZERO = 0.62;
const up = new THREE.Color('#f0a63a');
const down = new THREE.Color('#3f7fc4');
const skin = new THREE.MeshPhysicalMaterial({ roughness: 0.38, clearcoat: 0.6 });
const pin = new THREE.BoxGeometry(0.115, 1, 0.3).translate(0, 0.5, 0);
const heightOf = (v: number) => Math.min(1.5, Math.max(0.06, ZERO + v * 0.36));

export function Pins({ rows }: { rows: readonly { readonly at: V3; readonly values: readonly number[] | null }[] }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const n = rows.length * N;
  const now = useMemo(() => new Float32Array(n), [n]);
  const awake = useRef(true);
  const m = useMemo(() => new THREE.Matrix4(), []);
  const key = rows.map((r) => r.values?.map((v) => v.toFixed(3)).join() ?? '-').join('|');
  useLayoutEffect(() => {
    rows.forEach((r, i) => {
      for (let k = 0; k < N; k += 1) mesh.current!.setColorAt(i * N + k, (r.values?.[k] ?? 0) >= 0 ? up : down);
    });
    mesh.current!.instanceColor!.needsUpdate = true;
    awake.current = true;
    // the values decide, not the array holding them
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useFrame((_, raw) => {
    if (!awake.current) return;
    const k = stageBridge.motionReduced() ? 1 : 1 - Math.exp(-9 * Math.min(raw, 0.05));
    let moving = false;
    rows.forEach((r, i) => {
      for (let j = 0; j < N; j += 1) {
        const goal = r.values ? heightOf(r.values[j]) : 0.03;
        const at = i * N + j;
        now[at] += (goal - now[at]) * k;
        if (Math.abs(goal - now[at]) > 2e-3) moving = true;
        m.makeScale(1, now[at], 1).setPosition(r.at[0] + (j - (N - 1) / 2) * STEP, r.at[1] + 0.12, r.at[2]);
        mesh.current!.setMatrixAt(at, m);
      }
    });
    mesh.current!.instanceMatrix.needsUpdate = true;
    awake.current = moving;
  });
  return (
    <group>
      <instancedMesh ref={mesh} args={[pin, skin, n]} castShadow receiveShadow frustumCulled={false} />
      {rows.map((r, i) => (
        <group key={i} position={[...r.at]}>
          <Block mat="walnut" tint="#7d5f46" size={[PIN_ROW + 0.24, 0.12, 0.62]} position={[0, 0.06, 0]} bevel={0.04} />
          <Block mat="brass" size={[PIN_ROW + 0.2, 0.025, 0.03]} position={[0, 0.12 + ZERO, 0.17]} bevel={0.005} cast={false} />
          {[1, -1].map((s) => (
            <Block key={s} mat="brass" size={[0.05, ZERO + 0.1, 0.05]} position={[(s * (PIN_ROW + 0.16)) / 2, 0.12 + ZERO / 2, 0.17]} bevel={0.01} cast={false} />
          ))}
        </group>
      ))}
    </group>
  );
}
