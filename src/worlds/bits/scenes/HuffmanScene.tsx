import { useFrame } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { ChipBlock, COLORS, DieFloor, InstancedCells, Label, PulseRing, glowColor, lerpColor, type CellSpec, type V3 } from '../../../platform/three/primitives.tsx';
import { COURSE_RLE_IMAGE, huffmanCodes, rleEncode, type HuffTree } from '../engine/compression.ts';
import { D05_PUZZLES, RLE_ROUND, summarizeForest, type D05Action, type D05State } from '../levels/D05.runtime.ts';
import { motionReduced, useFollowCamera, useOnChange } from './stageKit.tsx';
import { useForestDrag } from './useForestDrag.tsx';
import { damp, springStep } from './stageMath.ts';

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
/** Spring for merges: children slide together, overshoot a touch and settle. */
const STIFF = 70;
const DAMP = 10.5;
/** Pass show: per-edge travel time, stagger between leaves, period and number of runs. */
const FLOW_EDGE_S = 0.3;
const FLOW_STAGGER_S = 0.22;
const FLOW_PERIOD_S = 2.1;
const FLOW_RUNS = 3;
const FLOW_DOTS = 3;
const FLOW_GAP_S = 0.07;

interface ForestProps {
  roots: readonly HuffTree[];
  selected: number | null;
  total: number;
  onPick?: (id: number) => void;
  codes: Record<string, string> | null;
  tick: number;
  /** Pass show: code bits stream from every leaf up to the root. */
  flowing: boolean;
  /** Called when a merge has happened, with where the new parent will stand. */
  onMerged?: (pos: V3, complete: boolean) => void;
  /** Hide every label (the RLE round keeps a hidden copy mounted for its pass show). */
  quiet?: boolean;
}

function Forest({ roots, selected, total, onPick, codes, tick, flowing, onMerged, quiet }: ForestProps) {
  const layout = useMemo(() => layoutForest(roots), [roots]);
  const anim = useRef(new Map<number, { p: THREE.Vector3; v: THREE.Vector3 }>());
  const nodeRefs = useRef(new Map<number, THREE.Group>());
  const drag = useForestDrag(roots, nodeRefs, selected, onPick);
  const edgeRefs = useRef(new Map<number, THREE.Mesh>());
  const edgeGlow = useRef(new Map<number, number>());
  const dots = useRef<THREE.InstancedMesh>(null);
  const flowT = useRef(-1);
  const tmp = useMemo(() => ({ dir: new THREE.Vector3(), mid: new THREE.Vector3(), target: new THREE.Vector3(), m: new THREE.Matrix4(), q: new THREE.Quaternion(), s: new THREE.Vector3(), c: new THREE.Color(), zero: new THREE.Color(0, 0, 0), white: new THREE.Color(1, 1, 1) }), []);
  const byId = useMemo(() => new Map(layout.map((n) => [n.id, n])), [layout]);
  const edgeBase = useMemo(() => ({ '0': new THREE.Color(COLORS.cyan), '1': new THREE.Color(COLORS.world.bits) }), []);
  const dotRes = useMemo(() => ({ geo: new THREE.SphereGeometry(0.15, 14, 10), mat: new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }) }), []);
  useEffect(() => () => (dotRes.geo.dispose(), dotRes.mat.dispose()), [dotRes]);

  /** Every leaf's way home: node ids leaf → … → root. */
  const paths = useMemo(() => layout.filter((n) => n.tree.kind === 'leaf').map((n) => {
    const ids = [n.id];
    let cur = n;
    while (cur.parent !== null) {
      const up = byId.get(cur.parent);
      if (!up) break;
      ids.push(up.id);
      cur = up;
    }
    return ids;
  }), [layout, byId]);

  // a merge: tell the scene where the new parent stands (camera), once per new root
  const rootCount = useRef(roots.length);
  useEffect(() => {
    if (roots.length < rootCount.current) {
      const newest = layout.reduce((a, n) => (n.isRoot && n.id > a.id ? n : a), layout[0]);
      onMerged?.(newest.pos, roots.length === 1);
    }
    rootCount.current = roots.length;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roots]);

  useEffect(() => {
    flowT.current = flowing ? 0 : -1;
  }, [flowing]);
  // create the instance colour buffer up front (adding it later would recompile the shader mid-show)
  useLayoutEffect(() => {
    const mesh = dots.current;
    if (!mesh) return;
    for (let i = 0; i < 32; i += 1) mesh.setColorAt(i, tmp.zero);
    mesh.count = 0;
  }, [tmp]);

  useFrame((_, dt) => {
    const reduced = motionReduced();
    // Children first (layout is post-order), so a new parent can start between them.
    for (const n of layout) {
      tmp.target.set(n.pos[0], n.pos[1], n.pos[2]);
      let a = anim.current.get(n.id);
      if (!a) {
        a = { p: tmp.target.clone(), v: new THREE.Vector3() };
        if (n.childIds.length === 2) {
          const l = anim.current.get(n.childIds[0]);
          const r = anim.current.get(n.childIds[1]);
          if (l && r) a.p.copy(l.p).add(r.p).multiplyScalar(0.5).setY(Math.max(l.p.y, r.p.y));
        }
        anim.current.set(n.id, a);
      }
      if (reduced) {
        a.p.copy(tmp.target);
        a.v.set(0, 0, 0);
      } else {
        for (const ax of ['x', 'y', 'z'] as const) [a.p[ax], a.v[ax]] = springStep(a.p[ax], a.v[ax], tmp.target[ax], STIFF, DAMP, dt);
      }
      nodeRefs.current.get(n.id)?.position.copy(a.p);
    }

    // pass show: dots run up every leaf's path; the edge under a dot flares
    let used = 0;
    const mesh = dots.current;
    if (flowT.current >= 0) flowT.current += dt;
    const ft = flowT.current;
    for (const [id, g] of edgeGlow.current) edgeGlow.current.set(id, damp(g, 0, 5, dt));
    if (ft >= 0 && mesh) {
      if (reduced) {
        for (const n of layout) if (n.parent !== null) edgeGlow.current.set(n.id, 0.6);
      } else {
        paths.forEach((ids, j) => {
          const edges = ids.length - 1;
          for (let k = 0; k < FLOW_DOTS && edges > 0; k += 1) {
            const tt = ft - j * FLOW_STAGGER_S - k * FLOW_GAP_S;
            if (tt < 0 || tt >= FLOW_PERIOD_S * FLOW_RUNS) continue;
            const s = (tt % FLOW_PERIOD_S) / (FLOW_EDGE_S * edges);
            if (s >= 1) continue;
            const e = Math.min(edges - 1, Math.floor(s * edges));
            const f = s * edges - e;
            const from = anim.current.get(ids[e])?.p;
            const to = anim.current.get(ids[e + 1])?.p;
            if (!from || !to) continue;
            tmp.mid.copy(from).lerp(to, f);
            tmp.s.setScalar(k === 0 ? 1 : 0.75 - k * 0.15);
            tmp.m.compose(tmp.mid, tmp.q, tmp.s);
            mesh.setMatrixAt(used, tmp.m);
            const bit = byId.get(ids[e])?.bit ?? '0';
            mesh.setColorAt(used, tmp.c.copy(edgeBase[bit]).lerp(tmp.white, k === 0 ? 0.45 : 0.1).multiplyScalar(k === 0 ? 3.2 : 1.8));
            used += 1;
            if (k === 0) edgeGlow.current.set(ids[e], 1);
          }
        });
      }
    }
    if (mesh) {
      mesh.count = used;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }

    for (const n of layout) {
      if (n.parent === null) continue;
      const edge = edgeRefs.current.get(n.id);
      const a = anim.current.get(n.id)?.p;
      const b = anim.current.get(n.parent)?.p;
      if (!edge || !a || !b) continue;
      tmp.dir.copy(b).sub(a);
      const len = tmp.dir.length();
      tmp.mid.copy(a).add(b).multiplyScalar(0.5);
      edge.position.copy(tmp.mid);
      const glow = edgeGlow.current.get(n.id) ?? 0;
      edge.scale.set(1 + glow * 1.8, Math.max(0.001, len), 1 + glow * 1.8);
      if (len > 1e-6) edge.quaternion.setFromUnitVectors(UP, tmp.dir.normalize());
      (edge.material as THREE.MeshBasicMaterial).color.copy(edgeBase[n.bit ?? '0']).multiplyScalar(1.3 + glow * 3.2);
    }
  });

  return (
    <group>
      {layout.map((n) => {
        const leaf = n.tree.kind === 'leaf' ? n.tree : null;
        const size = 0.42 + 0.5 * Math.sqrt(n.tree.weight / total);
        const isSel = selected === n.id;
        const color = drag.target === n.id ? COLORS.green : isSel ? COLORS.gold : leaf ? lerpColor(COLORS.world.bits, COLORS.ink, 0.1) : COLORS.cyan;
        return (
          <group key={n.id} onPointerDown={onPick ? (e) => drag.start(e, n.id) : undefined} ref={(g) => (g ? nodeRefs.current.set(n.id, g) : nodeRefs.current.delete(n.id))}>
            <ChipBlock
              position={[0, 0, 0]}
              size={[size, size * (leaf ? 0.8 : 0.6), size]}
              color={color}
              glow={isSel ? 1 : n.isRoot ? 0.55 : flowing ? 0.45 : 0.2}
              onClick={
                onPick
                  ? (e) => {
                      e.stopPropagation();
                      if (!drag.moved.current) onPick(n.id);
                    }
                  : undefined
              }
            />
            {quiet ? null : (
              <>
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
              </>
            )}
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
      {drag.preview}
      <instancedMesh ref={dots} args={[dotRes.geo, dotRes.mat, 32]} frustumCulled={false} />
      {roots.length === 1 && !quiet ? <PulseRing position={[0, 0.04, 0]} color={COLORS.green} radius={3.4} trigger={tick} /> : null}
      {flowing ? <PulseRing position={[layout[layout.length - 1]?.pos[0] ?? 0, 0.04, 0]} color={COLORS.gold} radius={2.6} trigger={flowing} /> : null}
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

/** Level framing (D05.level.tsx uses it too). */
export const D05_CAMERA = { position: [1.6, 6.5, 11.5], target: [1.6, 1.4, -0.4] } as const;
const CENTRE: V3 = [0, 1.2, 0];
/** Where the RLE round keeps the finished ABRACADABRA tree for its pass show. */
const TROPHY_POS: V3 = [0.9, 1.5, -5];

/** RLE round: the last Huffman tree waits (hidden, already compiled) behind the tape and rises on pass. */
function Trophy({ roots, total, passed }: { roots: readonly HuffTree[]; total: number; passed: boolean }) {
  const ref = useRef<THREE.Group>(null);
  const s = useRef(0);
  useFrame((_, dt) => {
    const target = passed ? 0.8 : 0.001;
    s.current = motionReduced() ? target : damp(s.current, target, 5, dt);
    ref.current?.scale.setScalar(Math.max(0.001, s.current));
  });
  return (
    <group ref={ref} position={[...TROPHY_POS]} scale={0.001}>
      <Forest roots={roots} selected={null} total={total} codes={roots.length === 1 ? huffmanCodes(roots[0]) : null} tick={0} flowing={passed && roots.length === 1} quiet={!passed} />
    </group>
  );
}

export function HuffmanScene({ state, dispatch, autoPlaying, phase, grade }: LevelViewProps<D05State, D05Action>) {
  const isRle = state.round === RLE_ROUND;
  const puzzle = D05_PUZZLES[Math.min(state.round, D05_PUZZLES.length - 1)];
  const roots = state.forests[Math.min(state.round, D05_PUZZLES.length - 1)];
  const total = puzzle.weights.reduce((n, w) => n + w.weight, 0);
  const sum = isRle ? null : summarizeForest(state, state.round);
  const passed = phase === 'result' && Boolean(grade?.passed);
  const cam = useFollowCamera(D05_CAMERA, CENTRE, phase);
  useOnChange(state.round, () => cam.home());
  useOnChange(passed, () => passed && cam.home());
  const lastPuzzle = D05_PUZZLES.length - 1;
  return (
    <group>
      <DieFloor size={36} color={COLORS.world.bits} />
      {isRle ? (
        <>
          <RleView bits={state.rleBits} />
          <Trophy roots={state.forests[lastPuzzle]} total={D05_PUZZLES[lastPuzzle].weights.reduce((n, w) => n + w.weight, 0)} passed={passed} />
        </>
      ) : (
        <>
          <Forest
            key={state.round}
            roots={roots}
            selected={state.selected}
            total={total}
            codes={roots.length === 1 ? huffmanCodes(roots[0]) : null}
            tick={state.tick}
            flowing={passed && roots.length === 1}
            onPick={autoPlaying || phase === 'intro' || phase === 'grading' ? undefined : (id) => dispatch({ type: 'pick', id })}
            onMerged={(pos, complete) => cam.follow(complete ? [pos[0], 1.4, 0] : pos, 0.5, complete ? 1 : 0.86)}
          />
          <Label position={[0, 0.05, 1.7]} tone={sum?.done ? 'green' : 'dim'} size="md">
            {sum?.done
              ? puzzle.percent
                ? `平均码长 ${((sum.cost as number) / 100).toFixed(2)} 位，定长要 2 位`
                : `${puzzle.message} 编码后 ${sum.cost} 位，定长 3 位要 ${sum.fixedBits} 位`
              : state.selected === null
                ? '把一棵子树拖到另一棵上，或依次点选两棵'
                : '再点一棵，和选中的合并'}
          </Label>
        </>
      )}
    </group>
  );
}
