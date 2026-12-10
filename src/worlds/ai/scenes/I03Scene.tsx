import { useMemo } from 'react';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { COLORS, DieFloor, Label } from '../../../platform/three/primitives.tsx';
import { recommendedMove } from '../engine/search/mcts.ts';
import { CELL_NAMES, bestMoves } from '../engine/search/tictactoe.ts';
import { I03_POSITION, PHASE_ZH, mctsRun, pregrown, replayLog, type I03Action, type I03State } from '../levels/I03.runtime.ts';
import { MctsTree3D, TttSlab } from './MctsTree3D.tsx';

const ORIGIN = [-1.2, 4.6, 0] as const;

export function I03Scene({ state, dispatch, autoPlaying }: LevelViewProps<I03State, I03Action>) {
  const manual = useMemo(() => replayLog(state.log) ?? pregrown(), [state.log]);
  const last = state.runs.length ? state.runs[state.runs.length - 1] : null;
  const auto = useMemo(() => (last === null ? null : mctsRun(last)), [last]);
  if (state.round === 0) {
    const t = manual;
    const pick = t.path.length > 1 ? (t.nodes[t.path[1]].move ?? null) : null;
    const canPick = !autoPlaying && t.phase === 'select' && t.nodes[t.cursor].children.length > 0;
    return (
      <group>
        <DieFloor size={44} y={-4.6} color={COLORS.world.ai} />
        <MctsTree3D tree={t} origin={[...ORIGIN]} hiChildren={t.nodes[0].children} onPick={canPick && t.cursor === 0 ? (id) => dispatch({ type: 'select', child: id }) : undefined} />
        <TttSlab board={I03_POSITION} position={[-9.6, 3.2, -1]} hi={pick} ghost={pick} />
        <Label position={[-9.6, 4.6, -1]} size="md" tone="dim">
          O 走，下哪里？
        </Label>
        <Label position={[ORIGIN[0], ORIGIN[1] + 2.0, 0]} size="lg" tone="accent">
          第 {t.iteration + 1} 轮：{PHASE_ZH[t.phase]}
        </Label>
      </group>
    );
  }
  const move = auto ? recommendedMove(auto) : null;
  const good = move !== null && bestMoves(I03_POSITION).includes(move);
  return (
    <group>
      <DieFloor size={44} y={-4.6} color={COLORS.world.ai} />
      {auto ? <MctsTree3D tree={auto} origin={[...ORIGIN]} maxDepth={2} showPath={false} hiChildren={auto.nodes[0].children} /> : null}
      <TttSlab board={I03_POSITION} position={[-9.6, 3.2, -1]} hi={move} ghost={move} />
      <Label position={[ORIGIN[0], ORIGIN[1] + 2.0, 0]} size="lg" tone={last === null ? 'dim' : good ? 'green' : 'coral'}>
        {last === null ? '选一个模拟次数，让它自己跑' : `${last} 次模拟后，访问最多的是${CELL_NAMES[move ?? 0]}`}
      </Label>
    </group>
  );
}
