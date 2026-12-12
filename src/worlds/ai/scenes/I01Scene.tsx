import { useMemo } from 'react';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { ChipBlock, COLORS, DieFloor, InstancedCells, Label, type CellSpec } from '../../../platform/three/primitives.tsx';
import { GOAL } from '../engine/search/puzzle.ts';
import { firstDeviation } from '../engine/search/treeSearch.ts';
import { focusRound } from '../levels/common.ts';
import { BFS_PICKS, DFS_PICKS, RUN_BUDGET, frontier, manualTree, referenceOrder, runOf, type I01Action, type I01State } from '../levels/I01.runtime.ts';
import { BoardSlab } from './BoardSlab.tsx';
import { SearchTree3D } from './SearchTree3D.tsx';
import { useBloom } from './useBloom.ts';

const TREE_ORIGIN = [-1, 4.2, 0] as const;
const MANUAL_LAYOUT = { ringGap: 2.3, levelGap: 1.3 } as const;

/** Faint rings where layers 1–3 of the tree will grow, so the empty stage shows its shape. */
function DepthRings({ reached, high }: { reached: number; high: boolean }) {
  const stops = useMemo(() => {
    const pads: CellSpec[] = [];
    for (const depth of [1, 2, 3]) {
      const r = depth * MANUAL_LAYOUT.ringGap;
      const count = depth * (high ? 24 : 8);
      for (let i = 0; i < count; i++) {
        const a = Math.PI * 2 * i / count;
        const major = i % depth === 0;
        pads.push({
          position: [TREE_ORIGIN[0] + r * Math.sin(a), TREE_ORIGIN[1] - depth * MANUAL_LAYOUT.levelGap - 0.31, r * Math.cos(a)],
          scale: major ? [0.14, 0.105, 0.14] : [0.07, 0.07, 0.07],
          color: depth <= reached ? COLORS.gold : COLORS.ink3,
        });
      }
    }
    return pads;
  }, [reached, high]);
  return (
    <group>
      <InstancedCells cells={stops} size={1} emissive={0.6} />
      {[1, 2, 3].map((d) => {
        const r = d * MANUAL_LAYOUT.ringGap;
        const y = TREE_ORIGIN[1] - d * MANUAL_LAYOUT.levelGap - 0.32;
        const lit = d <= reached;
        return (
          <group key={d} position={[TREE_ORIGIN[0], y, TREE_ORIGIN[2]]}>
            <mesh rotation-x={-Math.PI / 2} position-y={-0.085}>
              <torusGeometry args={[r, 0.105, 8, high ? 144 : 56]} />
              <meshStandardMaterial color={COLORS.ink2} roughness={0.23} metalness={0.82} />
            </mesh>
            <mesh rotation-x={-Math.PI / 2} position-y={0.03}>
              <ringGeometry args={[r - 0.09, r + 0.09, 96]} />
              <meshBasicMaterial color={COLORS.world.ai} transparent opacity={lit ? 0.55 : 0.22} toneMapped={false} />
            </mesh>
            <mesh rotation-x={-Math.PI / 2}>
              <circleGeometry args={[r, 96]} />
              <meshBasicMaterial color={COLORS.world.ai} transparent opacity={lit ? 0.07 : 0.035} depthWrite={false} />
            </mesh>
            <Label position={[r + 0.5, 0, 0]} tone="dim" size="sm">
              第 {d} 层
            </Label>
          </group>
        );
      })}
    </group>
  );
}

function ManualTree({ state, dispatch, autoPlaying, quality, mode }: LevelViewProps<I01State, I01Action> & { mode: 'bfs' | 'dfs' }) {
  const picks = mode === 'bfs' ? state.bfsPicks : state.dfsPicks;
  const need = mode === 'bfs' ? BFS_PICKS : DFS_PICKS;
  const tree = useMemo(() => manualTree(state, mode), [state, mode]);
  const open = frontier(tree,mode);
  const dev = firstDeviation(picks, referenceOrder(mode));
  const full = picks.length >= need;
  const reached = tree.nodes.reduce((m, n) => Math.max(m, n.depth), 0);
  return (
    <>
      <group position={[-2, 5.5, -5]}>
        <Label position={[-(open.length + 2) * 0.44,0,0]} size="sm" tone="gold">{mode === 'bfs' ? '队头' : '栈顶'}</Label>
        {open.map((id,i) => {
          const x = (i - (open.length-1) / 2) * 0.88;
          return <group key={id} position={[x,0,0]}>
            <ChipBlock position={[0,0,0]} size={[0.76,0.35,0.75]} color={i ? COLORS.world.ai : COLORS.gold}
              glow={i ? 0.23 : 0.6} onClick={autoPlaying || full ? undefined : e => {
                e.stopPropagation();
                if (e.delta < 5) dispatch({ type: 'expand', mode, id });
              }} />
            <Label position={[0,0.55,0]} tone={i ? 'default' : 'gold'} size="sm">#{id}</Label>
          </group>;
        })}
      </group>
      <DepthRings reached={reached} high={quality === 'high'} />
      <SearchTree3D
        nodes={tree.nodes}
        shownExpansions={tree.order.length}
        quality={quality}
        origin={TREE_ORIGIN}
        layout={MANUAL_LAYOUT}
        nodeScale={1.25}
        frontierLabels
        orderLabels
        inspect
        flagged={dev >= 0 ? picks[dev] : null}
        onPick={autoPlaying || full ? undefined : (id) => dispatch({ type: 'expand', mode, id })}
        pickable={(id) => tree.isOpen(id)}
      />
      <Label position={[TREE_ORIGIN[0], TREE_ORIGIN[1] + 1.1, TREE_ORIGIN[2]]} tone="dim" size="sm">
        起点
      </Label>
      <Label position={[TREE_ORIGIN[0], TREE_ORIGIN[1] + 2.0, 0]} tone={dev >= 0 ? 'coral' : full ? 'green' : 'accent'} size="lg">
        {dev >= 0 ? `第 ${dev + 1} 步不是${mode === 'bfs' ? '宽度' : '深度'}优先的顺序` : `${mode === 'bfs' ? '宽度优先' : '深度优先'}：已展开 ${picks.length} / ${need}`}
      </Label>
    </>
  );
}

function RunTree({ state, quality, phase, grade }: LevelViewProps<I01State, I01Action>) {
  const ran = state.ran;
  const run = useMemo(() => (ran ? runOf(ran, 400) : null), [ran]);
  const total = run ? run.order.length : 0;
  const shown = useBloom(total, state.runId, Math.min(5200, 1400 + total * 12));
  if (!ran || !run) {
    return (
      <Label position={[0, TREE_ORIGIN[1] + 1.2, 0]} tone="dim" size="lg">
        选好策略，点「运行搜索」
      </Label>
    );
  }
  const done = shown >= total;
  const maxDepth = run.nodes.reduce((m, n) => Math.max(m, n.depth), 1);
  const ringGap = Math.min(1.7, 6.8 / maxDepth);
  const overBudget = run.order.length > RUN_BUDGET || run.goalId === null;
  const found = run.goalId !== null;
  return (
    <>
      <SearchTree3D
        nodes={run.nodes}
        shownExpansions={shown}
        quality={quality}
        origin={TREE_ORIGIN}
        layout={{ ringGap, levelGap: Math.min(1.1, 7.5 / maxDepth) }}
        nodeScale={Math.min(0.9, ringGap * 0.55)}
        path={done ? run.path : []}
        goalId={done ? run.goalId : null}
        inspect
        thread={done && phase === 'result' && grade?.passed === true}
      />
      <Label position={[TREE_ORIGIN[0], TREE_ORIGIN[1] + 1.6, 0]} tone={!done ? 'accent' : found && !overBudget ? 'green' : 'coral'} size="lg">
        {!done
          ? `已展开 ${Math.min(shown, total)} 个节点`
          : found
            ? `展开 ${run.order.length} 个，找到 ${run.path.length - 1} 步解${run.order.length > RUN_BUDGET ? `（超出预算 ${RUN_BUDGET}）` : ''}`
            : `展开 ${run.order.length} 个，${run.exhausted ? '深度上限内没有目标' : '还没找到'}`}
      </Label>
    </>
  );
}

export function I01Scene(props: LevelViewProps<I01State, I01Action>) {
  const { state, grade } = props;
  const failed = grade && !grade.passed ? focusRound(grade.focus) : null;
  return (
    <group>
      <DieFloor size={44} y={-4.6} color={COLORS.world.ai} />
      {state.round === 0 ? <ManualTree {...props} mode="bfs" /> : null}
      {state.round === 1 ? <ManualTree {...props} mode="dfs" /> : null}
      {state.round === 2 ? <RunTree {...props} /> : null}
      <BoardSlab board={GOAL} position={[-9, 4.4, -3]} label="目标" tone={failed === state.round ? 'coral' : 'green'} />
    </group>
  );
}
