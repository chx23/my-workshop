import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../platform/audio/sfx.ts';
import type { ResolvedQuality } from '../../../platform/contracts.ts';
import { useStageCamera } from '../../../platform/three/Stage.tsx';
import { useFxFlags } from '../../../platform/three/fxStore.ts';
import { COLORS, Label, glowColor, lerpColor, type V3 } from '../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../platform/three/stageBridge.ts';
import type { SearchNode } from '../engine/search/treeSearch.ts';
import { PathThread } from './PathThread.tsx';
import { radialLayout, type RadialOptions } from './treeLayout.ts';

/**
 * A search tree hung in space. Each node is a little 3×3 board of glowing tiles (tiles already on
 * their goal cell are gold), or a single cube coloured by its heuristic when `dots` is set.
 * Nodes still in "open" are dim; expanded ones are bright; the solution path is gold.
 * Newly generated nodes sprout out of their parent (position and size ease in, edges grow with
 * them). With `inspect`, clicking a node flies the camera to it and shows its tile numbers; with
 * `thread`, a gold thread runs along the solution path from the root to the goal.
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
  readonly frontierLabels?: boolean;
  readonly orderLabels?: boolean;
  /** Overrides the automatic node size. */
  readonly nodeScale?: number;
  readonly onPick?: (id: number) => void;
  readonly pickable?: (id: number) => boolean;
  /** Click a node to fly the camera to its board and read its tile numbers. */
  readonly inspect?: boolean;
  /** Draw the solution path as a gold thread, root to goal (`true` plays it). */
  readonly thread?: boolean;
}

const DEFAULT_LAYOUT: RadialOptions = { ringGap: 1.7, levelGap: 1.0, span: Math.PI * 2, start: Math.PI / 2, top: 0 };
const GROW = 0.55;
const EMISSIVE = 0.55;

interface TreeCell {
  readonly node: number;
  readonly dx: number;
  readonly dz: number;
  readonly sx: number;
  readonly sy: number;
  readonly sz: number;
  readonly color: string;
}

const easeOut = (t: number) => 1 - (1 - t) ** 3;
/** Slight overshoot so a new node "pops" into place. */
const easeBack = (t: number) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;

/** Instance colours drive albedo and glow (same look as the platform's InstancedCells). */
function makeCellMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ metalness: 0.3, roughness: 0.42, envMapIntensity: 0.3, toneMapped: false });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uGlow = { value: EMISSIVE * 0.14 };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uGlow;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n#if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA )\ntotalEmissiveRadiance += vColor.rgb * uGlow;\n#endif');
  };
  return m;
}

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
  frontierLabels = false,
  orderLabels = false,
  nodeScale,
  onPick,
  pickable,
  inspect = false,
  thread,
}: SearchTree3DProps) {
  const visible = (id: number) => nodes[id] !== undefined && nodes[id].bornAt <= shownExpansions;
  const opts = { ...DEFAULT_LAYOUT, ...layout };
  const [ox, oy, oz] = origin;
  // Layout over the whole tree so positions never jump while it blooms.
  const pos = useMemo(() => radialLayout(nodes, () => true, opts), [nodes, opts.ringGap, opts.levelGap, opts.span, opts.start, opts.top]); // eslint-disable-line react-hooks/exhaustive-deps
  const world = useMemo(() => {
    const out = new Map<number, V3>();
    for (const [id, p] of pos) out.set(id, [ox + p[0], oy + p[1], oz + p[2]]);
    return out;
  }, [pos, ox, oy, oz]);
  const onPath = useMemo(() => new Set(path), [path]);
  const many = nodes.length > 120;
  const scale = nodeScale ?? (dots ? 0.34 : many ? 0.55 : 0.9);
  const useTiles = !dots && !(quality === 'low' && many);
  const size = useTiles ? scale / 3.2 : scale * 0.8;
  const { shadows } = useFxFlags();
  const clock = useThree((s) => s.clock);

  const cells = useMemo(() => {
    const out: TreeCell[] = [];
    for (const n of nodes) {
      if (n.bornAt > shownExpansions || !world.has(n.id)) continue;
      const expanded = n.expandedAt !== null && n.expandedAt < shownExpansions;
      const dim = expanded ? 0 : 0.62;
      if (!useTiles) {
        const base = n.id === goalId && expanded ? COLORS.green : onPath.has(n.id) && expanded ? COLORS.gold : dots ? lerpColor(COLORS.cyan, COLORS.coral, n.h / Math.max(1, hMax)) : COLORS.cyan;
        out.push({ node: n.id, dx: 0, dz: 0, sx: 1, sy: dots ? 1 : 0.35, sz: 1, color: lerpColor(base, COLORS.bit0, dim) });
        continue;
      }
      const t = scale / 3;
      n.board.forEach((v, i) => {
        if (v === 0) return;
        const home = v === i + 1;
        const base = n.id === goalId && expanded ? COLORS.green : home ? COLORS.gold : COLORS.cyan;
        out.push({ node: n.id, dx: ((i % 3) - 1) * t, dz: (Math.floor(i / 3) - 1) * t, sx: 0.86, sy: 0.5, sz: 0.86, color: lerpColor(base, COLORS.bit0, dim) });
      });
    }
    return out;
  }, [nodes, world, shownExpansions, goalId, onPath, useTiles, dots, hMax, scale]);

  /* ---- GPU buffers: sized in powers of two so a growing tree rarely reallocates ---- */
  const capacity = Math.max(64, 2 ** Math.ceil(Math.log2(Math.max(1, cells.length))));
  const edgeCap = Math.max(32, 2 ** Math.ceil(Math.log2(Math.max(1, nodes.length))));
  const material = useMemo(makeCellMaterial, []);
  const box = useMemo(() => new THREE.BoxGeometry(1, 1, 1), []);
  const edges = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(edgeCap * 6), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(edgeCap * 6), 3));
    g.setDrawRange(0, 0);
    return g;
  }, [edgeCap]);
  useEffect(() => () => edges.dispose(), [edges]);
  useEffect(
    () => () => {
      material.dispose();
      box.dispose();
    },
    [material, box]
  );
  const mesh = useRef<THREE.InstancedMesh>(null);

  /* ---- growth bookkeeping (no allocation per frame) ---- */
  const g = useMemo(
    () => ({
      born: new Map<number, { key: string; t: number }>(),
      first: true,
      growCells: [] as number[],
      edgeNodes: [] as number[],
      growing: false,
      m: new THREE.Matrix4(),
      q: new THREE.Quaternion(),
      v: new THREE.Vector3(),
      s: new THREE.Vector3(),
      c: new THREE.Color(),
    }),
    []
  );
  const progress = (id: number, now: number) => {
    const b = g.born.get(id);
    return b ? Math.min(1, Math.max(0, (now - b.t) / GROW)) : 1;
  };
  const writeCell = (im: THREE.InstancedMesh, i: number, now: number) => {
    const cell = cells[i];
    const p = world.get(cell.node) as V3;
    const parent = nodes[cell.node].parent;
    const pp = parent !== null ? (world.get(parent) ?? p) : p;
    const t = progress(cell.node, now);
    const e = easeOut(t);
    const k = Math.max(0.001, easeBack(t));
    g.v.set(pp[0] + (p[0] - pp[0]) * e + cell.dx * k, pp[1] + (p[1] - pp[1]) * e, pp[2] + (p[2] - pp[2]) * e + cell.dz * k);
    g.s.set(cell.sx * size * k, cell.sy * size * k, cell.sz * size * k);
    im.setMatrixAt(i, g.m.compose(g.v, g.q, g.s));
    return t;
  };
  const writeEdge = (j: number, now: number) => {
    const id = g.edgeNodes[j];
    const a = world.get(nodes[id].parent as number) as V3;
    const b = world.get(id) as V3;
    const e = easeOut(progress(id, now));
    const arr = edges.attributes.position.array as Float32Array;
    arr[j * 6] = a[0];
    arr[j * 6 + 1] = a[1] - 0.08;
    arr[j * 6 + 2] = a[2];
    arr[j * 6 + 3] = a[0] + (b[0] - a[0]) * e;
    arr[j * 6 + 4] = a[1] - 0.08 + (b[1] + 0.08 - (a[1] - 0.08)) * e;
    arr[j * 6 + 5] = a[2] + (b[2] - a[2]) * e;
  };

  useLayoutEffect(() => {
    const im = mesh.current;
    if (!im) return;
    const now = clock.elapsedTime;
    const instant = g.first || stageBridge.motionReduced();
    g.first = false;
    // which nodes are on screen now; newcomers get a birth time, leavers are forgotten
    const seen = new Set<number>();
    for (const c of cells) seen.add(c.node);
    for (const id of seen) {
      const key = nodes[id].key;
      const b = g.born.get(id);
      if (!b || b.key !== key) g.born.set(id, { key, t: instant ? -1e6 : now });
    }
    for (const id of [...g.born.keys()]) if (!seen.has(id)) g.born.delete(id);
    g.growCells.length = 0;
    cells.forEach((c, i) => {
      if (writeCell(im, i, now) < 1) g.growCells.push(i);
      im.setColorAt(i, g.c.set(c.color));
    });
    im.count = cells.length;
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere();
    // edges
    g.edgeNodes.length = 0;
    const gold = glowColor(COLORS.gold, 1.6);
    const dim = new THREE.Color(COLORS.ink3).multiplyScalar(0.7);
    const cols = edges.attributes.color.array as Float32Array;
    for (const id of seen) {
      const parent = nodes[id].parent;
      if (parent === null || !world.has(parent) || g.edgeNodes.length >= edgeCap) continue;
      const j = g.edgeNodes.length;
      g.edgeNodes.push(id);
      writeEdge(j, now);
      const c = onPath.has(id) && onPath.has(parent) ? gold : dim;
      cols.set([c.r, c.g, c.b, c.r, c.g, c.b], j * 6);
    }
    edges.setDrawRange(0, g.edgeNodes.length * 2);
    edges.attributes.position.needsUpdate = true;
    edges.attributes.color.needsUpdate = true;
    edges.computeBoundingSphere();
    g.growing = g.growCells.length > 0;
  }, [cells, world, edges, capacity, onPath]); // eslint-disable-line react-hooks/exhaustive-deps

  useFrame(() => {
    const im = mesh.current;
    if (!g.growing || !im) return;
    const now = clock.elapsedTime;
    let still = false;
    for (const i of g.growCells) if (i < cells.length && writeCell(im, i, now) < 1) still = true;
    for (let j = 0; j < g.edgeNodes.length; j += 1) if (progress(g.edgeNodes[j], now) < 1 || still) writeEdge(j, now);
    im.instanceMatrix.needsUpdate = true;
    edges.attributes.position.needsUpdate = true;
    if (!still) {
      g.growing = false;
      g.growCells.length = 0;
      im.computeBoundingSphere();
    }
  });

  /* ---- inspection: click a node to fly to its board ---- */
  const [selected, setSelected] = useState<number | null>(null);
  const shownSelected = selected !== null && visible(selected) && world.has(selected) ? selected : null;
  const inspectNode = (id: number) => {
    const p = world.get(id);
    if (!p) return;
    setSelected(id);
    sfx('whoosh', { gain: 0.5 });
    useStageCamera.getState().focusPoint([p[0], p[1], p[2]], Math.max(4.6, scale * 6));
  };
  useEffect(
    () => () => {
      if (inspect) document.body.style.cursor = '';
    },
    [inspect]
  );

  const at = (id: number): V3 | null => world.get(id) ?? null;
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
  const threadPoints = useMemo(() => (thread === undefined ? [] : path.map((id) => world.get(id)).filter((p): p is V3 => p !== undefined)), [thread === undefined, path, world]); // eslint-disable-line react-hooks/exhaustive-deps
  const selNode = shownSelected !== null ? nodes[shownSelected] : null;
  const selAt = shownSelected !== null ? at(shownSelected) : null;

  return (
    <group>
      <instancedMesh
        key={capacity}
        ref={mesh}
        args={[box, material, capacity]}
        frustumCulled={false}
        castShadow={shadows && cells.length <= 1500}
        receiveShadow={shadows && cells.length <= 1500}
        onClick={
          inspect
            ? (e) => {
                if (e.delta > 6 || e.instanceId === undefined || !cells[e.instanceId]) return;
                e.stopPropagation();
                inspectNode(cells[e.instanceId].node);
              }
            : undefined
        }
        onPointerOver={inspect ? () => (document.body.style.cursor = 'pointer') : undefined}
        onPointerOut={inspect ? () => (document.body.style.cursor = '') : undefined}
      />
      <lineSegments geometry={edges} frustumCulled={false}>
        <lineBasicMaterial vertexColors toneMapped={false} transparent opacity={0.85} />
      </lineSegments>
      {thread !== undefined ? <PathThread points={threadPoints} play={thread && threadPoints.length > 1} radius={Math.max(0.045, scale * 0.07)} /> : null}
      {ring(hint, COLORS.gold)}
      {ring(flagged, COLORS.coral)}
      {ring(shownSelected, COLORS.cyan)}
      {frontierLabels && hits.map(n => {
        const p = at(n.id);
        return p && <Label key={'open'+n.id} position={[p[0],p[1]+0.48,p[2]]} tone="cyan" size="sm">#{n.id}</Label>;
      })}
      {labelled.map((n) => {
        const p = at(n.id);
        return p ? (
          <Label key={n.id} position={[p[0], p[1] + 0.42, p[2]]} size="sm" tone={n.id === goalId ? 'green' : 'gold'}>
            <span className="mono">{(n.expandedAt as number) + 1}</span>
          </Label>
        ) : null;
      })}
      {selNode && selAt
        ? selNode.board.map((v, i) =>
            v === 0 ? null : (
              <Label key={`sel${i}`} position={[selAt[0] + ((i % 3) - 1) * (scale / 3), selAt[1] + size * 0.3, selAt[2] + (Math.floor(i / 3) - 1) * (scale / 3)]} size="sm" tone={v === i + 1 ? 'gold' : 'default'}>
                <span className="mono">{v}</span>
              </Label>
            )
          )
        : null}
      {hits.map((n) => {
        const p = at(n.id);
        return p ? (
          <mesh
            key={`hit${n.id}`}
            position={p}
            onClick={(e) => {
              e.stopPropagation();
              if (e.delta < 5) onPick?.(n.id);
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
