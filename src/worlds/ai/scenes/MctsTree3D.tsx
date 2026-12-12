import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { COLORS, ChipBlock, InstancedCells, Label, glowColor, lerpColor, type CellSpec, type V3 } from '../../../platform/three/primitives.tsx';
import { winRate, type MctsState } from '../engine/search/mcts.ts';
import { CELL_NAMES, type TttBoard } from '../engine/search/tictactoe.ts';
import { radialLayout } from './treeLayout.ts';

/**
 * A Monte-Carlo tree: every node is a column whose height is its visit count and whose colour
 * is its win rate (for the player who just moved into it, cold = bad, warm = good). The path of
 * the current iteration is gold; the random playout hangs below its leaf as a dotted trail.
 */
export function MctsTree3D({
  tree,
  origin,
  maxDepth = 9,
  showPath = true,
  hiChildren,
  onPick,
}: {
  tree: MctsState;
  origin: V3;
  maxDepth?: number;
  showPath?: boolean;
  /** Children to label with their counts (usually the root's). */
  hiChildren?: readonly number[];
  onPick?: (id: number) => void;
}) {
  const depthOf = useMemo(() => {
    const d: number[] = [];
    for (const n of tree.nodes) d[n.id] = n.parent === null ? 0 : d[n.parent] + 1;
    return d;
  }, [tree]);
  const include = (id: number) => depthOf[id] <= maxDepth;
  const pos = useMemo(() => radialLayout(tree.nodes, (id) => depthOf[id] <= maxDepth, { ringGap: 2.1, levelGap: 1.5, span: Math.PI * 1.6, start: Math.PI * 0.7, top: 0 }), [tree, depthOf, maxDepth]);
  const path = useMemo(() => new Set(showPath ? tree.path : []), [tree, showPath]);
  const rootVisits = Math.max(1, tree.nodes[0].visits);
  const at = (id: number): V3 => {
    const p = pos.get(id) ?? [0, 0, 0];
    return [origin[0] + p[0], origin[1] + p[1], origin[2] + p[2]];
  };
  const height = (visits: number) => 0.12 + 1.3 * Math.sqrt(visits / rootVisits);

  const cells = useMemo(() => {
    const out: CellSpec[] = [];
    for (const n of tree.nodes) {
      if (!include(n.id) || n.id === 0) continue;
      const p = at(n.id);
      const h = height(n.visits);
      const base = n.visits === 0 ? COLORS.bit0 : lerpColor(COLORS.coral, COLORS.green, winRate(n));
      const c = path.has(n.id) ? COLORS.gold : base;
      out.push({ position: [p[0], p[1] + h / 2, p[2]], scale: [1, h / 0.4, 1], color: c });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tree, pos, path]);

  const edges = useMemo(() => {
    const pts: number[] = [];
    const cols: number[] = [];
    const gold = glowColor(COLORS.gold, 1.6);
    const dim = new THREE.Color(COLORS.ink3).multiplyScalar(0.7);
    for (const n of tree.nodes) {
      if (n.parent === null || !include(n.id)) continue;
      const a = at(n.parent);
      const b = at(n.id);
      pts.push(a[0], a[1], a[2], b[0], b[1] + height(n.visits), b[2]);
      const c = path.has(n.id) ? gold : dim;
      cols.push(c.r, c.g, c.b, c.r, c.g, c.b);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    return g;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tree, pos, path]);

  useEffect(() => () => edges.dispose(), [edges]);
  const rollout = showPath && tree.rollout && (tree.phase === 'backprop' || tree.phase === 'simulate') ? tree.rollout : null;
  const leaf = at(tree.cursor);
  const cursorRing = showPath ? at(tree.cursor) : null;

  return (
    <group>
      <ChipBlock position={[origin[0], origin[1] + 0.2, origin[2]]} size={[0.7, 0.4, 0.7]} color={COLORS.world.ai} glow={0.6} />
      <InstancedCells cells={cells} size={0.4} emissive={0.6} />
      <lineSegments geometry={edges}>
        <lineBasicMaterial vertexColors toneMapped={false} transparent opacity={0.85} />
      </lineSegments>
      {cursorRing ? (
        <mesh position={[cursorRing[0], cursorRing[1] + 0.02, cursorRing[2]]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.42, 0.52, 40]} />
          <meshBasicMaterial color={glowColor(COLORS.gold, 2.2)} toneMapped={false} side={THREE.DoubleSide} />
        </mesh>
      ) : null}
      {rollout
        ? rollout.moves.map((m, i) => (
            <mesh key={i} position={[leaf[0], leaf[1] - 0.45 * (i + 1), leaf[2]]}>
              <sphereGeometry args={[0.1, 12, 12]} />
              <meshBasicMaterial color={glowColor(i % 2 === 0 ? COLORS.cyan : COLORS.world.ai, 1.8)} toneMapped={false} />
            </mesh>
          ))
        : null}
      {rollout ? (
        <Label position={[leaf[0] + 0.8, leaf[1] - 0.45 * (rollout.moves.length + 1), leaf[2]]} size="sm" tone={rollout.result === 'draw' ? 'dim' : 'gold'}>
          {rollout.result === 'draw' ? '平局' : `${rollout.result === 1 ? 'X' : 'O'} 赢`}
        </Label>
      ) : null}
      <Label position={[origin[0], origin[1] + 0.9, origin[2]]} size="sm" tone="accent">
        根 {tree.nodes[0].visits} 次
      </Label>
      {(hiChildren ?? []).map((id) => {
        const n = tree.nodes[id];
        const p = at(id);
        return (
          <Label key={id} position={[p[0], p[1] + height(n.visits) + 0.35, p[2]]} size="sm" tone={path.has(id) ? 'gold' : 'default'} onClick={onPick ? () => onPick(id) : undefined}>
            <span className="mono">
              {CELL_NAMES[n.move ?? 0]} {Math.round(n.wins * 10) / 10}/{n.visits}
            </span>
          </Label>
        );
      })}
    </group>
  );
}

/** A 3D tic-tac-toe board: X cyan, O pink; `hi` cell gets a gold frame. */
export function TttSlab({ board, position, hi, ghost }: { board: TttBoard; position: V3; hi?: number | null; ghost?: number | null }) {
  const s = 0.9;
  return (
    <group position={[...position]}>
      {board.map((v, i) => {
        const x = ((i % 3) - 1) * s;
        const z = (Math.floor(i / 3) - 1) * s;
        return (
          <group key={i}>
            <ChipBlock position={[x, 0, z]} size={[s * 0.92, 0.12, s * 0.92]} color={i === hi ? COLORS.gold : COLORS.ink3} glow={i === hi ? 0.5 : 0.04} />
            {v !== 0 || i === ghost ? (
              <Label position={[x, 0.3, z]} size="lg" tone={v === 1 ? 'cyan' : v === 2 ? 'accent' : 'gold'}>
                {v === 1 ? 'X' : v === 2 ? 'O' : 'O?'}
              </Label>
            ) : null}
          </group>
        );
      })}
    </group>
  );
}
