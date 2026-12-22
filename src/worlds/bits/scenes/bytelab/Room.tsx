import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Block, Sign } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import { BENCH, STATIONS } from './layout.ts';

const SIGNS = [
  ['第一台　天平', '每个开关值多少，称出来'],
  ['第二台　补码环', '最高位的分量变成负的'],
  ['第三台　浮点尺', '一部分位数管大小，一部分位数管精细'],
] as const;

function Slabs() {
  const ref = useRef<THREE.InstancedMesh>(null);
  const w = 7.5;
  const n = Math.ceil((BENCH.x1 - BENCH.x0) / w);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    for (let i = 0; i < n; i += 1) ref.current!.setMatrixAt(i, m.makeTranslation(BENCH.x0 + (i + 0.5) * w, -0.3, (BENCH.z0 + BENCH.z1) / 2));
    ref.current!.instanceMatrix.needsUpdate = true;
    ref.current!.computeBoundingSphere();
  }, [n]);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, n]} material={material('granite')} receiveShadow>
      <boxGeometry args={[w - 0.012, 0.6, BENCH.z1 - BENCH.z0]} />
    </instancedMesh>
  );
}

/** Dark panelled wall. One instanced mesh for the panels, one for the frames between them. */
function Wall() {
  const panels = useRef<THREE.InstancedMesh>(null);
  const posts = useRef<THREE.InstancedMesh>(null);
  const step = 3.14;
  const n = Math.ceil((BENCH.x1 - BENCH.x0 + 24) / step);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    for (let i = 0; i < n; i += 1) {
      const x = BENCH.x0 - 12 + i * step;
      panels.current!.setMatrixAt(i, m.makeTranslation(x, 3.4, -9.2));
      posts.current!.setMatrixAt(i, m.makeTranslation(x + step / 2, 3.4, -9.06));
    }
    for (const mesh of [panels.current!, posts.current!]) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }, [n]);
  return (
    <group>
      <instancedMesh ref={panels} args={[undefined, undefined, n]} material={material('walnut', '#6d5846')} receiveShadow>
        <boxGeometry args={[step, 13, 0.2]} />
      </instancedMesh>
      <instancedMesh ref={posts} args={[undefined, undefined, n]} material={material('walnut', '#4a3a2e')} castShadow receiveShadow>
        <boxGeometry args={[0.24, 13, 0.32]} />
      </instancedMesh>
      <Block mat="walnut" tint="#574536" size={[BENCH.x1 - BENCH.x0 + 24, 0.34, 0.5]} position={[(BENCH.x0 + BENCH.x1) / 2, 6.9, -8.95]} />
      <Block mat="brass" size={[BENCH.x1 - BENCH.x0 + 24, 0.05, 0.06]} position={[(BENCH.x0 + BENCH.x1) / 2, 6.68, -8.72]} cast={false} />
    </group>
  );
}

export function Room() {
  const rails = useMemo(() => [3.1, 4.7], []);
  const length = BENCH.x1 - BENCH.x0;
  const mid = (BENCH.x0 + BENCH.x1) / 2;
  return (
    <group>
      <Slabs />
      <Block mat="walnut" size={[length, 0.7, 0.34]} position={[mid, -0.28, BENCH.z1 + 0.17]} />
      <Block mat="brass" size={[length, 0.05, 0.4]} position={[mid, 0.075, BENCH.z1 + 0.17]} cast={false} />
      {rails.map((z) => (
        <group key={z}>
          <Block mat="blackSteel" size={[length, 0.05, 0.3]} position={[mid, 0.025, z]} cast={false} />
          <Block mat="brass" size={[length, 0.1, 0.1]} position={[mid, 0.1, z]} cast={false} />
        </group>
      ))}
      <Wall />
      {SIGNS.map(([title, line], i) => (
        <Sign key={title} position={[STATIONS[i], i === 2 ? 8.2 : 5.7, -8.66]} title={title} line={line} />
      ))}
    </group>
  );
}
