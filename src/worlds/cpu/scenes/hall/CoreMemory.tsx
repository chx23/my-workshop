import type { ThreeEvent } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import { Painting, codeFont } from '../../../../platform/three/kit/Painting.tsx';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { hex2 } from '../../engine/v8.ts';

/**
 * A woven core plane behind glass: 256 cells, sixteen to a row, with a ferrite ring at every
 * crossing of its wires. The numbers are painted on one sheet, so a step costs one repaint.
 */
export const CELL_W = 0.41;
export const CELL_H = 0.3;
const LEFT = 0.42;
const TOP = 0.32;
export const CORE_SIZE = [LEFT + 16 * CELL_W + 0.08, TOP + 16 * CELL_H + 0.08] as const;

/** Middle of a cell, relative to the middle of the plane. */
export const cellPoint = (addr: number, z = 0): V3 => [-CORE_SIZE[0] / 2 + LEFT + ((addr & 15) + 0.5) * CELL_W, CORE_SIZE[1] / 2 - TOP - ((addr >> 4) + 0.5) * CELL_H, z];
export function cellAt(x: number, y: number): number | null {
  const col = Math.floor((x + CORE_SIZE[0] / 2 - LEFT) / CELL_W);
  const row = Math.floor((CORE_SIZE[1] / 2 - TOP - y) / CELL_H);
  return col >= 0 && col < 16 && row >= 0 && row < 16 ? row * 16 + col : null;
}

const ring = new THREE.TorusGeometry(0.038, 0.016, 6, 14).rotateY(0.9);

function Weave() {
  const rings = useRef<THREE.InstancedMesh>(null);
  const wires = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    const x0 = -CORE_SIZE[0] / 2 + LEFT;
    const y0 = CORE_SIZE[1] / 2 - TOP;
    for (let r = 0; r <= 16; r += 1) for (let c = 0; c <= 16; c += 1) rings.current!.setMatrixAt(r * 17 + c, m.makeTranslation(x0 + c * CELL_W, y0 - r * CELL_H, 0.03));
    for (let i = 0; i <= 16; i += 1) {
      wires.current!.setMatrixAt(i, m.makeScale(16 * CELL_W, 0.012, 0.012).setPosition(0.17, y0 - i * CELL_H, 0.024));
      wires.current!.setMatrixAt(17 + i, m.makeScale(0.012, 16 * CELL_H, 0.012).setPosition(x0 + i * CELL_W, y0 - 8 * CELL_H, 0.036));
    }
    for (const mesh of [rings.current!, wires.current!]) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }, []);
  return (
    <group>
      <instancedMesh ref={rings} args={[ring, material('blackSteel', '#6b5548'), 289]} />
      <instancedMesh ref={wires} args={[undefined, undefined, 34]} material={material('copper')}>
        <boxGeometry />
      </instancedMesh>
    </group>
  );
}

export interface Mark {
  readonly addrs: readonly number[];
  readonly fill: string;
  readonly ink?: string;
}

export function CoreMemory({ position, mem, code, marks, onPick }: { position: V3; mem: readonly number[]; code: ReadonlySet<number>; marks: readonly Mark[]; onPick?: (addr: number) => void }) {
  const root = useRef<THREE.Group>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [w, h] = CORE_SIZE;
  const key = useMemo(() => marks.map((m) => m.addrs.join() + m.fill).join('|'), [marks]);
  const over = (e: ThreeEvent<PointerEvent>) => {
    const p = root.current!.worldToLocal(e.point.clone());
    const a = cellAt(p.x, p.y);
    if (a !== hover) setHover(a);
    document.body.style.cursor = a === null ? '' : 'pointer';
  };
  return (
    <group ref={root} position={[...position]}>
      <Block mat="brass" size={[w + 0.34, h + 0.34, 0.1]} position={[0, 0, -0.06]} bevel={0.05} />
      <Block mat="blackSteel" size={[w + 0.12, h + 0.12, 0.08]} position={[0, 0, -0.04]} bevel={0.03} />
      <Painting
        width={w}
        height={h}
        px={170}
        position={[0, 0, 0.012]}
        lit
        text="0123456789ABCDEF_"
        deps={[mem, code, key]}
        draw={(c, cw, ch) => {
          const k = cw / w;
          c.fillStyle = '#0c1412';
          c.fillRect(0, 0, cw, ch);
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          c.font = codeFont(0.205 * k);
          c.fillStyle = '#a58f63';
          for (let i = 0; i < 16; i += 1) {
            const d = i.toString(16).toUpperCase();
            c.fillText(`_${d}`, (LEFT + (i + 0.5) * CELL_W) * k, (TOP / 2 + 0.02) * k);
            c.fillText(`${d}_`, (LEFT / 2) * k, (TOP + (i + 0.5) * CELL_H) * k);
          }
          const style = new Map<number, Mark>();
          for (const m of marks) for (const a of m.addrs) style.set(a, m);
          c.font = codeFont(0.225 * k, 700);
          for (let a = 0; a < 256; a += 1) {
            const x = LEFT + (a & 15) * CELL_W;
            const y = TOP + (a >> 4) * CELL_H;
            const m = style.get(a);
            if (m || code.has(a)) {
              c.fillStyle = m ? m.fill : '#1d3a31';
              c.fillRect((x + 0.02) * k, (y + 0.02) * k, (CELL_W - 0.04) * k, (CELL_H - 0.04) * k);
            }
            c.fillStyle = m?.ink ?? (code.has(a) ? '#ffd489' : mem[a] ? '#dfe6d8' : '#4d5a52');
            c.fillText(hex2(mem[a]), (x + CELL_W / 2) * k, (y + CELL_H / 2 + 0.008) * k);
          }
        }}
      />
      <Weave />
      {hover !== null && onPick ? (
        <mesh position={[...cellPoint(hover, 0.05)]}>
          <planeGeometry args={[CELL_W, CELL_H]} />
          <meshBasicMaterial color="#ffdf9a" transparent opacity={0.35} depthWrite={false} toneMapped={false} />
        </mesh>
      ) : null}
      <mesh
        visible={false}
        position={[0, 0, 0.07]}
        onPointerMove={onPick ? over : undefined}
        onPointerOut={onPick ? () => (setHover(null), void (document.body.style.cursor = '')) : undefined}
        onClick={
          onPick &&
          ((e) => {
            e.stopPropagation();
            if (e.delta > 6) return;
            const p = root.current!.worldToLocal(e.point.clone());
            const a = cellAt(p.x, p.y);
            if (a === null) return;
            sfx('tick');
            onPick(a);
          })
        }
      >
        <planeGeometry args={[w, h]} />
      </mesh>
    </group>
  );
}
