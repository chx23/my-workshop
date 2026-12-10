import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { ChipBlock, COLORS, DieFloor, InstancedCells, Label, PulseRing, glowColor, lerpColor, type CellSpec, type V3 } from '../../../platform/three/primitives.tsx';
import { prefersReducedMotion } from '../../../platform/three/quality.ts';
import { COURSE_RLE_IMAGE, huffmanCodes, rleEncode, type HuffTree } from '../engine/compression.ts';
import { D05_PUZZLES, RLE_ROUND, summarizeForest, type D05Action, type D05State } from '../levels/D05.runtime.ts';

/*
 * The forest stands on the floor: leaves in a row, every merged node floating above its two
 * children at a height equal to its subtree height. When two roots are merged the new parent
 * rises out of the gap between them and the children slide together underneath it.
 */

const SLOT = 1.45;
const LEVEL = 1.15;
const BASE_Y = 0.45;

interface LayoutNode {
  readonly id: number;
  readonly tree: HuffTree;
  readonly pos: V3;
  readonly parent: number | null;
  /** Bit on the edge from the parent ("0" / "1"). */
  readonly bit: '0' | '1' | null;
  readonly isRoot: boolean;
  readonly childIds: readonly number[];
}

function heightOf(t: HuffTree): number {
  return t.kind === 'leaf' ? 0 : 1 + Math.max(heightOf(t.left), heightOf(t.right));
}

export function layoutForest(roots: readonly HuffTree[]): LayoutNode[] {
  const leafCount = roots.reduce((n, r) => n + countLeaves(r), 0);
  let slot = 0;
  const out: LayoutNode[] = [];
  const x0 = -((leafCount - 1) * SLOT) / 2;
  const walk = (t: HuffTree, parent: number | null, bit: '0' | '1' | null, isRoot: boolean): number => {
    let x: number;
    if (t.kind === 'leaf') {
      x = x0 + slot * SLOT;
      slot += 1;
    } else {
      const lx = walk(t.left, t.id, '0', false);
      const rx = walk(t.right, t.id, '1', false);
      x = (lx + rx) / 2;
    }
    out.push({ id: t.id, tree: t, pos: [x, BASE_Y + heightOf(t) * LEVEL, 0], parent, bit, isRoot, childIds: t.kind === 'node' ? [t.left.id, t.right.id] : [] });
    return x;
  };
  for (const r of roots) walk(r, null, null, true);
  return out;
}

function countLeaves(t: HuffTree): number {
  return t.kind === 'leaf' ? 1 : countLeaves(t.left) + countLeaves(t.right);
}

const UP = new THREE.Vector3(0, 1, 0);

function Forest({ roots, selected, total, onPick, codes, tick }: { roots: readonly HuffTree[]; selected: number | null; total: number; onPick?: (id: number) => void; codes: Record<string, string> | null; tick: number }) {
  const layout = useMemo(() => layoutForest(roots), [roots]);
  const anim = useRef(new Map<number, THREE.Vector3>());
  const nodeRefs = useRef(new Map<number, THREE.Group>());
  const edgeRefs = useRef(new Map<number, THREE.Mesh>());
  const reduced = prefersReducedMotion();
  const tmp = useMemo(() => ({ dir: new THREE.Vector3(), mid: new THREE.Vector3(), target: new THREE.Vector3() }), []);
  const byId = useMemo(() => new Map(layout.map((n) => [n.id, n])), [layout]);

  useFrame((_, dt) => {
    const k = reduced ? 1 : 1 - Math.exp(-dt * 7);
    // Children first (layout is post-order), so a new parent can start between them.
    for (const n of layout) {
      tmp.target.set(n.pos[0], n.pos[1], n.pos[2]);
      let p = anim.current.get(n.id);
      if (!p) {
        p = tmp.target.clone();
        if (n.childIds.length === 2) {
          const a = anim.current.get(n.childIds[0]);
          const b = anim.current.get(n.childIds[1]);
          if (a && b) p.copy(a).add(b).multiplyScalar(0.5);
        }
        anim.current.set(n.id, p);
      }
      p.lerp(tmp.target, k);
      nodeRefs.current.get(n.id)?.position.copy(p);
    }
    for (const n of layout) {
      if (n.parent === null) continue;
      const mesh = edgeRefs.current.get(n.id);
      const a = anim.current.get(n.id);
      const b = anim.current.get(n.parent);
      if (!mesh || !a || !b) continue;
      tmp.dir.copy(b).sub(a);
      const len = tmp.dir.length();
      tmp.mid.copy(a).add(b).multiplyScalar(0.5);
      mesh.position.copy(tmp.mid);
      mesh.scale.set(1, Math.max(0.001, len), 1);
      if (len > 1e-6) mesh.quaternion.setFromUnitVectors(UP, tmp.dir.normalize());
    }
  });

  return (
    <group>
      {layout.map((n) => {
        const leaf = n.tree.kind === 'leaf' ? n.tree : null;
        const size = 0.42 + 0.5 * Math.sqrt(n.tree.weight / total);
        const isSel = selected === n.id;
        const color = isSel ? COLORS.gold : leaf ? lerpColor(COLORS.world.bits, COLORS.ink, 0.1) : COLORS.cyan;
        return (
          <group key={n.id} ref={(g) => (g ? nodeRefs.current.set(n.id, g) : nodeRefs.current.delete(n.id))}>
            <ChipBlock
              position={[0, 0, 0]}
              size={[size, size * (leaf ? 0.8 : 0.6), size]}
              color={color}
              glow={isSel ? 1 : n.isRoot ? 0.55 : 0.2}
              onClick={
                onPick
                  ? (e) => {
                      e.stopPropagation();
                      onPick(n.id);
                    }
                  : undefined
              }
            />
            <Label position={[0, size * 0.5 + 0.28, 0]} tone={isSel ? 'gold' : leaf ? 'default' : 'cyan'} size={leaf ? 'md' : 'sm'}>
              {leaf ? `${leaf.symbol} ${leaf.weight}` : n.tree.weight}
            </Label>
            {leaf && codes ? (
              <Label position={[0, -0.6, 0.45]} tone="gold" size="sm">
                <span className="mono">{codes[leaf.symbol]}</span>
              </Label>
            ) : null}
            {n.bit && byId.get(n.parent ?? -1) ? (
              <Label position={[n.bit === '0' ? 0.32 : -0.32, size * 0.5 + 0.62, 0]} tone="dim" size="sm">
                {n.bit}
              </Label>
            ) : null}
          </group>
        );
      })}
      {layout.map((n) =>
        n.parent === null ? null : (
          <mesh key={`e${n.id}`} ref={(m) => (m ? edgeRefs.current.set(n.id, m) : edgeRefs.current.delete(n.id))}>
            <cylinderGeometry args={[0.035, 0.035, 1, 8]} />
            <meshBasicMaterial color={glowColor(n.bit === '0' ? COLORS.cyan : COLORS.world.bits, 1.3)} toneMapped={false} />
          </mesh>
        ),
      )}
      {roots.length === 1 ? <PulseRing position={[0, 0.04, 0]} color={COLORS.green} radius={3.4} trigger={tick} /> : null}
    </group>
  );
}

const RLE_CELL = 0.42;

function RleView({ bits }: { bits: number | null }) {
  const img = useMemo<CellSpec[]>(
    () =>
      COURSE_RLE_IMAGE.map((v, i) => ({
        position: [-5.2 + (i % 7) * RLE_CELL, 0.25 + (6 - Math.floor(i / 7)) * RLE_CELL, -0.6] as V3,
        scale: [0.92, 0.92, 0.4] as V3,
        color: v ? COLORS.gold : COLORS.bit0,
      })),
    [],
  );
  const enc = bits === null ? null : rleEncode(COURSE_RLE_IMAGE, bits);
  // One tape cell per pixel, gaps between groups.
  const tape = useMemo<{ cells: CellSpec[]; groups: { x: number; code: string }[] }>(() => {
    const cells: CellSpec[] = [];
    const groups: { x: number; code: string }[] = [];
    if (!enc) return { cells, groups };
    let x = -2.2;
    const w = 0.11;
    enc.groups.forEach((g, gi) => {
      const start = x;
      for (let k = 0; k < g.length; k += 1) {
        cells.push({ position: [x, 0.2, 0.6], scale: [0.8, 1.4, 2], color: g.value ? lerpColor(COLORS.gold, COLORS.ink, gi % 2 ? 0.25 : 0) : lerpColor(COLORS.bit0, COLORS.ink3, gi % 2 ? 0.5 : 0.2) });
        x += w;
      }
      groups.push({ x: (start + x - w) / 2, code: g.code });
      x += 0.12;
    });
    return { cells, groups };
  }, [enc]);
  return (
    <group>
      <InstancedCells cells={img} size={RLE_CELL * 0.9} emissive={0.7} />
      <Label position={[-5.2 + 3 * RLE_CELL, 0.05, 0.3]} tone="dim" size="sm">
        课本的 7 × 7 图（49 位）
      </Label>
      {enc ? (
        <>
          <InstancedCells cells={tape.cells} size={0.11} emissive={0.6} />
          {tape.groups.map((g, i) => (
            <Label key={i} position={[g.x, 0.75 + (i % 2) * 0.42, 0.6]} tone="default" size="sm">
              <span className="mono">{g.code}</span>
            </Label>
          ))}
          <Label position={[2.4, 2.6, 0.2]} tone="gold" size="lg">
            {enc.groups.length} 组 × {1 + (bits as number)} 位 = {enc.totalBits} 位
          </Label>
        </>
      ) : (
        <Label position={[2.4, 1.2, 0.2]} tone="dim" size="md">
          选一个长度字段的位数
        </Label>
      )}
    </group>
  );
}

export function HuffmanScene({ state, dispatch, autoPlaying }: LevelViewProps<D05State, D05Action>) {
  const isRle = state.round === RLE_ROUND;
  const puzzle = D05_PUZZLES[Math.min(state.round, D05_PUZZLES.length - 1)];
  const roots = state.forests[Math.min(state.round, D05_PUZZLES.length - 1)];
  const total = puzzle.weights.reduce((n, w) => n + w.weight, 0);
  const sum = isRle ? null : summarizeForest(state, state.round);
  return (
    <group>
      <DieFloor size={36} color={COLORS.world.bits} />
      {isRle ? (
        <RleView bits={state.rleBits} />
      ) : (
        <>
          <Forest
            key={state.round}
            roots={roots}
            selected={state.selected}
            total={total}
            codes={roots.length === 1 ? huffmanCodes(roots[0]) : null}
            tick={state.tick}
            onPick={autoPlaying ? undefined : (id) => dispatch({ type: 'pick', id })}
          />
          <Label position={[0, 0.05, 1.7]} tone={sum?.done ? 'green' : 'dim'} size="md">
            {sum?.done
              ? puzzle.percent
                ? `平均码长 ${((sum.cost as number) / 100).toFixed(2)} 位，定长要 2 位`
                : `${puzzle.message} 编码后 ${sum.cost} 位，定长 3 位要 ${sum.fixedBits} 位`
              : state.selected === null
                ? '点一棵子树，再点另一棵，把它们合并'
                : '再点一棵，和选中的合并'}
          </Label>
        </>
      )}
    </group>
  );
}
