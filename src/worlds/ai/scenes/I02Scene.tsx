import { useMemo } from 'react';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { COLORS, GlowLine, type V3, DieFloor, Label } from '../../../platform/three/primitives.tsx';
import { manhattan, tileDistances } from '../engine/search/puzzle.ts';
import { I02_BUDGET, SCORE_BOARDS, configName, lastRun, runConfig, type I02Action, type I02Config, type I02State } from '../levels/I02.runtime.ts';
import { BoardSlab } from './BoardSlab.tsx';
import { SearchTree3D } from './SearchTree3D.tsx';
import { useBloom } from './useBloom.ts';

/** Round 1: three boards; once a score is right, every tile shows how far it is from home. */
function Distance({i, goal, x, moves}: {i:number; goal:number; x:number; moves:number}) {
  const at = (k:number): V3 => [x + ((k % 3)-1)*1.05, 1.49, (Math.floor(k/3)-1)*1.05];
  const from = at(i);
  const to = at(goal);
  const points: V3[] = [from];
  if (from[0] !== to[0]) points.push([to[0],from[1],from[2]]);
  if (from[2] !== to[2]) points.push(to);
  const dx = Math.abs(i%3 - goal%3);
  return <>
    {points.length > 1 && <GlowLine points={points} color={COLORS.green} width={3} />}
    <mesh position={to} rotation={[-Math.PI/2,0,0]}>
      <ringGeometry args={[0.33,0.44,32]} />
      <meshBasicMaterial color={COLORS.green} />
    </mesh>
    <Label position={[x, 0.87, 1.85]} tone="green" size="sm">{goal+1} 号 横 {dx} + 纵 {moves-dx} = {moves}</Label>
  </>;
}

function ScoreBoards({ state, dispatch, autoPlaying }: Pick<LevelViewProps<I02State,I02Action>,'state'|'dispatch'|'autoPlaying'>) {
  return (
    <>
      {SCORE_BOARDS.map((b, i) => {
        const got = state.scores[i];
        const right = got === manhattan(b);
        const index = state.tile?.board === i ? state.tile.index : undefined;
        const x = (i - 1) * 4.2 - 2.4;
        return (
          <group key={i}>
            <BoardSlab board={b} position={[x, 1.2, 0]} cell={1.05} marks={right ? tileDistances(b) : undefined} selected={index}
              inspect={autoPlaying ? undefined : index => dispatch({ type:'inspectTile',board:i,index })} />
            {index !== undefined && <Distance i={index} x={x} goal={b[index] - 1} moves={tileDistances(b)[index]} />}
            <Label position={[x, 3.2, 0]} size="lg" tone={got === null ? 'dim' : right ? 'green' : 'coral'}>
              {got === null ? 'h = ?' : right ? `h = ${got}` : `h = ${got}？再数一数`}
            </Label>
          </group>
        );
      })}
    </>
  );
}

function TreeOf({ config, origin, runKey, quality, title }: { config: I02Config; origin: [number, number, number]; runKey: number; quality: LevelViewProps<I02State, I02Action>['quality']; title: string }) {
  const run = useMemo(() => runConfig(config), [config]);
  const total = run.order.length;
  const shown = useBloom(total, runKey, Math.min(4200, 900 + total * 6));
  const done = shown >= total;
  const maxDepth = run.nodes.reduce((m, n) => Math.max(m, n.depth), 1);
  const big = run.nodes.length > 200;
  const len = run.goalId === null ? null : run.path.length - 1;
  const ok = len === 11 && total <= I02_BUDGET;
  return (
    <>
      <SearchTree3D
        nodes={run.nodes}
        shownExpansions={shown}
        quality={quality}
        origin={origin}
        dots
        hMax={18}
        nodeScale={big ? 0.22 : 0.3}
        layout={{ ringGap: Math.min(0.9, 3.6 / maxDepth), levelGap: Math.min(0.75, 6 / maxDepth) }}
        path={done ? run.path : []}
        goalId={done ? run.goalId : null}
      />
      <Label position={[origin[0], origin[1] + 1.6, origin[2]]} size="md" tone={!done ? 'accent' : config.heuristic === 'none' ? 'dim' : ok ? 'green' : 'coral'}>
        {title}：{configName(config)}
      </Label>
      <Label position={[origin[0], origin[1] + 0.9, origin[2]]} size="sm" tone="dim">
        {done ? `展开 ${total} 个${len === null ? '' : `，${len} 步`}` : `展开中 ${shown}`}
      </Label>
    </>
  );
}

export function I02Scene({ state, quality, dispatch, autoPlaying }: LevelViewProps<I02State, I02Action>) {
  const last = lastRun(state);
  const bfs = state.runs.find((r) => r.heuristic === 'none') ?? null;
  return (
    <group>
      <DieFloor size={44} y={-4.6} color={COLORS.world.ai} />
      {state.round === 0 ? <ScoreBoards state={state} dispatch={dispatch} autoPlaying={autoPlaying} /> : null}
      {state.round === 1 ? (
        <>
          {bfs ? <TreeOf config={bfs} origin={[-7.2, 4.6, 0]} runKey={state.runs.indexOf(bfs)} quality={quality} title="对照" /> : null}
          {last && last !== bfs ? <TreeOf config={last} origin={[0.2, 4.6, 0]} runKey={state.runs.length} quality={quality} title="最近一次" /> : null}
          {!last ? (
            <Label position={[-2.5, 3, 0]} size="lg" tone="dim">
              先跑一次 BFS 当对照
            </Label>
          ) : null}
        </>
      ) : null}
    </group>
  );
}
