import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../platform/audio/sfx.ts';
import { Engraving } from '../../../platform/three/kit/Engraving.tsx';
import { useHot } from '../../../platform/three/kit/controls.tsx';
import { Block, blockGeometry } from '../../../platform/three/kit/displays.tsx';
import { material } from '../../../platform/three/kit/materials.ts';
import { useParts } from '../../../platform/three/kit/useParts.ts';
import { cellsOf } from '../engine/board.ts';
import { PUZZLES } from '../engine/exam.ts';
import { DARK, LIGHT } from './Rack.tsx';

const SIZE = 1.5, GAP = 0.33, RISE = 0.17, SCALE = 0.72;
const still = () => undefined;
/** Eight little racks in two rows on a stand behind the left lectern. */
const PLACES = PUZZLES.map((_, i): readonly [number, number, number, number] => [-8.62 + (i % 4) * 1.24, i < 4 ? 5.5 : 4.02, -1.1, 0.2]);

export function Minis({ marks, focus, live, onPick }: { marks: readonly boolean[] | null; focus: number; live: boolean; onPick: (i: number) => void }) {
  const parts = useParts(() => ({
    bead: new THREE.SphereGeometry(0.135, 14, 10).scale(1, 0.62, 1),
    rod: new THREE.CylinderGeometry(0.014, 0.014, 0.82, 6).translate(0, 0.41, 0),
  }));
  const beads = [useRef<THREE.InstancedMesh>(null), useRef<THREE.InstancedMesh>(null)] as const, rods = useRef<THREE.InstancedMesh>(null);
  const table = useMemo(() => PUZZLES.map((p) => cellsOf(p.moves)), []);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4(), base = new THREE.Matrix4(), e = new THREE.Euler(), size = new THREE.Vector3(), n = [0, 0];
    let k = 0;
    PLACES.forEach(([x, y, z, a], i) => {
      base.makeRotationFromEuler(e.set(0.5, a, 0, 'YXZ')).multiply(m.makeRotationY(0.26)).scale(size.setScalar(SCALE)).setPosition(x, y, z);
      for (let r = 0; r < 16; r += 1) rods.current!.setMatrixAt(k++, m.makeTranslation(((r & 3) - 1.5) * GAP, 0.05, (1.5 - (r >> 2)) * GAP).premultiply(base));
      table[i].forEach((cell, j) => beads[j & 1].current!.setMatrixAt(n[j & 1]++, m.makeTranslation(((cell & 3) - 1.5) * GAP, 0.15 + (cell >> 4) * RISE, (1.5 - ((cell >> 2) & 3)) * GAP).premultiply(base)));
    });
    for (const [mesh, count] of [[rods.current!, k], [beads[0].current!, n[0]], [beads[1].current!, n[1]]] as const) {
      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }, [table, beads]);
  return (
    <group>
      <Stand />
      <instancedMesh ref={rods} args={[parts.rod, material('brass'), PUZZLES.length * 16]} raycast={still} />
      <instancedMesh ref={beads[0]} args={[parts.bead, material('beech', LIGHT), PUZZLES.length * 32]} castShadow raycast={still} />
      <instancedMesh ref={beads[1]} args={[parts.bead, material('enamel', DARK), PUZZLES.length * 32]} castShadow raycast={still} />
      {PLACES.map((place, i) => (
        <Mini key={i} place={place} index={i} mark={marks ? marks[i] : null} on={focus === i} live={live} onPick={() => onPick(i)} />
      ))}
    </group>
  );
}

function Mini({ place: [x, y, z, a], index, mark, on, live, onPick }: { place: readonly [number, number, number, number]; index: number; mark: boolean | null; on: boolean; live: boolean; onPick: () => void }) {
  const { hot, handlers } = useHot(live && !on);
  const lamp = mark === null ? '#5a6890' : mark ? '#43e08a' : '#ff5a3c';
  return (
    <group position={[x, y, z]} rotation={[0, a, 0]} scale={SCALE}>
      <group rotation={[0.5, 0, 0]}>
        <group rotation={[0, 0.26, 0]}>
          <Block mat="walnut" size={[SIZE, 0.11, SIZE]} bevel={0.03} />
          <mesh geometry={blockGeometry(SIZE - 0.12, 0.02, SIZE - 0.12, 0.01)} material={material('felt', on ? '#7a5210' : hot ? '#2b4585' : '#16264f')} position={[0, 0.056, 0]} raycast={still} />
        </group>
        {/* the number with its lamp, on the front edge */}
        <group position={[0, -0.32, SIZE / 2 + 0.1]} rotation={[-0.5, 0, 0]}>
          <Block mat="walnut" size={[1.0, 0.46, 0.1]} bevel={0.04} />
          <mesh position={[-0.22, 0, 0.056]} raycast={still}>
            <circleGeometry args={[0.13, 24]} />
            <meshBasicMaterial color={lamp} toneMapped={false} />
          </mesh>
          <Engraving glow text={String(index + 1)} height={0.46} weight={700} color="#fff1d0" position={[0.2, 0, 0.056]} />
        </group>
        <mesh visible={false} position={[0, 0.4, 0.2]} {...handlers} onClick={live && !on ? (e) => (e.stopPropagation(), e.delta < 6 && (sfx('press'), onPick())) : undefined}>
          <boxGeometry args={[SIZE + 0.2, 1.5, SIZE + 0.4]} />
        </mesh>
      </group>
    </group>
  );
}

/** Two walnut shelves between brass posts. */
function Stand() {
  const x = -8.62 + 1.5 * 1.24;
  return (
    <group position={[x, 0, -1.25]} rotation={[0, 0.04, 0]}>
      {[4.72, 3.24].map((y) => (
        <group key={y}>
          <Block mat="walnut" tint="#a07c5e" size={[5.2, 0.12, 1.2]} position={[0, y, 0]} bevel={0.04} />
          <Block mat="brass" size={[5.2, 0.05, 0.04]} position={[0, y, 0.61]} bevel={0.01} cast={false} />
        </group>
      ))}
      {[-1, 1].map((s) => (
        <mesh key={s} material={material('brass')} position={[s * 2.5, 2.55, -0.4]} castShadow raycast={still}>
          <cylinderGeometry args={[0.05, 0.05, 5.1, 16]} />
        </mesh>
      ))}
    </group>
  );
}
