import { useMemo } from 'react';
import * as THREE from 'three';
import type { ResolvedQuality } from '../../../platform/contracts.ts';
import { COLORS, InstancedCells, Label, glowColor, lerpColor, type CellSpec, type V3 } from '../../../platform/three/primitives.tsx';
import type { SearchNode } from '../engine/search/treeSearch.ts';
import { radialLayout, type RadialOptions } from './treeLayout.ts';

/**
 * A search tree hung in space. Each node is a little 3×3 board of glowing tiles (tiles already on
 * their goal cell are gold), or a single cube coloured by its heuristic when `dots` is set.
 * Nodes still in "open" are dim; expanded ones are bright; the solution path is gold.
 */

export interface SearchTree3DProps {
  readonly nodes: readonly SearchNode[];
  /** Expansions to show (nodes born after it are hidden, as in a bloom animation). */
  readonly shownExpansions: number;
  readonly path?: readonly number[];
  readonly goalId?: number | null;
  /** Node to ring in gold, e.g. the one the engine would expand next. */
  readonly hint?: number | null;
  readonly flagged?: number | null;
  readonly origin?: V3;
  readonly layout?: Partial<RadialOptions>;
  readonly dots?: boolean;
  /** Largest heuristic value, for colouring dots. */
  readonly hMax?: number;
  readonly quality: ResolvedQuality;
  readonly orderLabels?: boolean;
  /** Overrides the automatic node size. */
  readonly nodeScale?: number;
  readonly onPick?: (id: number) => void;
  readonly pickable?: (id: number) => boolean;
}

const DEFAULT_LAYOUT: RadialOptions = { ringGap: 1.7, levelGap: 1.0, span: Math.PI * 2, start: Math.PI / 2, top: 0 };

export function SearchTree3D({
  nodes,
  shownExpansions,
  path = [],
  goalId = null,
  hint = null,
  flagged = null,
  origin = [0, 0, 0],
  layout,
  dots = false,
  hMax = 20,
  quality,
  orderLabels = false,
  nodeScale,
  onPick,
  pickable,
}: SearchTree3DProps) {
  const visible = (id: number) => nodes[id] !== undefined && nodes[id].bornAt <= shownExpansions;
  const opts = { ...DEFAULT_LAYOUT, ...layout };
  // Layout over the whole tree so positions never jump while it blooms.
  const pos = useMemo(() => radialLayout(nodes, () => true, opts), [nodes, opts.ringGap, opts.levelGap, opts.span, opts.start, opts.top]);
  const onPath = useMemo(() => new Set(path), [path]);
  const many = nodes.length > 120;
  const scale = nodeScale ?? (dots ? 0.34 : many ? 0.55 : 0.9);
  const useTiles = !dots && !(quality === 'low' && many);

  const cells = useMemo(() => {
    const out: CellSpec[] = [];
    for (const n of nodes) {
      if (n.bornAt > shownExpansions) continue;
      const p = pos.get(n.id);
      if (!p) continue;
      const expanded = n.expandedAt !== null && n.expandedAt < shownExpansions;
      const dim = expanded ? 0 : 0.62;
      const x = origin[0] + p[0];
      const y = origin[1] + p[1];
      const z = origin[2] + p[2];
      if (!useTiles) {
        const base = n.id === goalId && expanded ? COLORS.green : onPath.has(n.id) && expanded ? COLORS.gold : dots ? lerpColor(COLORS.cyan, COLORS.coral, n.h / Math.max(1, hMax)) : COLORS.cyan;
        out.push({ position: [x, y, z], scale: [1, dots ? 1 : 0.35, 1], color: lerpColor(base, COLORS.bit0, dim) });
        continue;
      }
      const t = scale / 3;
      n.board.forEach((v, i) => {
        if (v === 0) return;
        const home = v === i + 1;
        const base = n.id === goalId && expanded ? COLORS.green : home ? COLORS.gold : COLORS.cyan;
        out.push({
          position: [x + ((i % 3) - 1) * t, y, z + (Math.floor(i / 3) - 1) * t],
          scale: [0.86, 0.5, 0.86],
          color: lerpColor(base, COLORS.bit0, dim),
        });
      });
    }
    return out;
  }, [nodes, pos, shownExpansions, goalId, onPath, origin, useTiles, dots, hMax, scale]);

  const edges = useMemo(() => {
    const pts: number[] = [];
    const cols: number[] = [];
    const gold = glowColor(COLORS.gold, 1.6);
    const dim = new THREE.Color(COLORS.ink3).multiplyScalar(0.7);
    for (const n of nodes) {
      if (n.parent === null || n.bornAt > shownExpansions) continue;
      const a = pos.get(n.parent);
      const b = pos.get(n.id);
      if (!a || !b) continue;
      pts.push(origin[0] + a[0], origin[1] + a[1] - 0.08, origin[2] + a[2], origin[0] + b[0], origin[1] + b[1] + 0.08, origin[2] + b[2]);
      const c = onPath.has(n.id) && onPath.has(n.parent) ? gold : dim;
      cols.push(c.r, c.g, c.b, c.r, c.g, c.b);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    return g;
  }, [nodes, pos, shownExpansions, onPath, origin]);

  const at = (id: number): V3 | null => {
    const p = pos.get(id);
    return p ? [origin[0] + p[0], origin[1] + p[1], origin[2] + p[2]] : null;
  };
  const ring = (id: number | null, color: string) => {
    if (id === null || !visible(id)) return null;
    const p = at(id);
    if (!p) return null;
    return (
      <mesh position={[p[0], p[1] - 0.12, p[2]]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[scale * 0.72, scale * 0.86, 40]} />
        <meshBasicMaterial color={glowColor(color, 2.2)} toneMapped={false} side={THREE.DoubleSide} transparent opacity={0.95} />
      </mesh>
    );
  };

  const labelled = orderLabels ? nodes.filter((n) => n.expandedAt !== null && n.expandedAt < shownExpansions).slice(0, 36) : [];
  const hits = onPick ? nodes.filter((n) => visible(n.id) && (!pickable || pickable(n.id))) : [];

  return (
    <group>
      <InstancedCells cells={cells} size={useTiles ? scale / 3.2 : dots ? 0.3 : scale * 0.8} emissive={0.55} />
      <lineSegments geometry={edges}>
        <lineBasicMaterial vertexColors toneMapped={false} transparent opacity={0.85} />
      </lineSegments>
      {ring(hint, COLORS.gold)}
      {ring(flagged, COLORS.coral)}
      {labelled.map((n) => {
        const p = at(n.id);
        return p ? (
          <Label key={n.id} position={[p[0], p[1] + 0.42, p[2]]} size="sm" tone={n.id === goalId ? 'green' : 'gold'}>
            <span className="mono">{(n.expandedAt as number) + 1}</span>
          </Label>
        ) : null;
      })}
      {hits.map((n) => {
        const p = at(n.id);
        return p ? (
          <mesh
            key={`hit${n.id}`}
            position={p}
            onClick={(e) => {
              e.stopPropagation();
              onPick?.(n.id);
            }}
            onPointerOver={() => (document.body.style.cursor = 'pointer')}
            onPointerOut={() => (document.body.style.cursor = '')}
          >
            <boxGeometry args={[scale * 1.1, 0.5, scale * 1.1]} />
            <meshBasicMaterial transparent opacity={0} depthWrite={false} />
          </mesh>
        ) : null;
      })}
    </group>
  );
}
