import { useMemo } from 'react';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { COLORS, ChipBlock, DieFloor, GlowLine, InstancedCells, Label, PulseRing, lerpColor, type CellSpec, type V3 } from '../../../platform/three/primitives.tsx';
import { countTours, log10Big, sciText, tourLength, validTour } from '../engine/tsp.ts';
import { N_MAX, N_MIN, TSP_ROUNDS, openLength, solutionOf, type T04Action, type T04State } from '../levels/T04.runtime.ts';

const MAP_X = -0.4;
const TOWER_X = 0.4;
const TOWER_Z = -4.6;
const SLAB = 0.19;
const BAR = 0.34;
const GAP = 0.1;

function cityPos(round: number, i: number, y = 0): V3 {
  const [x, z] = TSP_ROUNDS[round].layout[i];
  return [MAP_X + x * 0.85, y, z * 0.85];
}

/** One bar per n: each slab is one power of ten, so the height is log10 of the route count. */
function Tower({ n }: { n: number }) {
  const cells = useMemo<CellSpec[]>(() => {
    const out: CellSpec[] = [];
    for (let k = N_MIN; k <= N_MAX; k += 1) {
      const x = TOWER_X + (k - (N_MIN + N_MAX) / 2) * (BAR + GAP);
      const decades = Math.max(1, Math.ceil(log10Big(countTours(k)) + 1e-9));
      const lit = k <= n;
      for (let d = 0; d < decades; d += 1) {
        const color = lit ? lerpColor(COLORS.cyan, COLORS.coral, Math.min(1, d / 16)) : lerpColor(COLORS.bit0, COLORS.wafer, 0.3);
        out.push({ position: [x, SLAB / 2 + d * (SLAB + 0.03), TOWER_Z], scale: [BAR, SLAB, BAR], color });
      }
    }
    return out;
  }, [n]);
  const xn = TOWER_X + (n - (N_MIN + N_MAX) / 2) * (BAR + GAP);
  const top = Math.ceil(log10Big(countTours(n)) + 1e-9) * (SLAB + 0.03);
  return (
    <group>
      <InstancedCells cells={cells} size={1} emissive={0.6} />
      <Label position={[TOWER_X - ((N_MAX - N_MIN) / 2) * (BAR + GAP) - 1.6, 0.75, TOWER_Z]} tone="gold" size="md">
        n = {n}：{sciText(countTours(n))} 条
      </Label>
      <Label position={[TOWER_X - ((N_MAX - N_MIN) / 2) * (BAR + GAP) - 1.6, 0.2, TOWER_Z]} tone="dim" size="sm">
        城市数 {N_MIN} → {N_MAX}，每层 ×10
      </Label>
      <PulseRing position={[xn, top + 0.05, TOWER_Z]} color={COLORS.gold} radius={0.35} trigger={n} />
    </group>
  );
}

export function T04Scene({ state, dispatch, autoPlaying }: LevelViewProps<T04State, T04Action>) {
  const r = Math.min(state.round, TSP_ROUNDS.length - 1);
  const round = TSP_ROUNDS[r];
  const { map } = round;
  const n = map.names.length;
  const path = state.paths[r];
  const complete = validTour(map, path);
  const best = solutionOf(r);
  const len = complete ? tourLength(map, path) : openLength(map, path);
  const isBest = complete && len === best.bestLength;
  const edges: [number, number][] = [];
  for (let i = 0; i < n; i += 1) for (let j = i + 1; j < n; j += 1) edges.push([i, j]);
  const onPath = (i: number, j: number) => {
    for (let k = 1; k < path.length; k += 1) if ((path[k - 1] === i && path[k] === j) || (path[k - 1] === j && path[k] === i)) return true;
    return complete && ((path[n - 1] === i && path[0] === j) || (path[n - 1] === j && path[0] === i));
  };
  const head = path[path.length - 1];

  return (
    <group>
      <DieFloor size={40} color={COLORS.world.theory} />
      {edges.map(([i, j]) => {
        const lit = onPath(i, j);
        const a = cityPos(r, i, 0.12);
        const b = cityPos(r, j, 0.12);
        return (
          <group key={`${i}-${j}`}>
            <GlowLine points={[a, b]} color={lit ? (isBest ? COLORS.green : COLORS.gold) : COLORS.ink3} width={lit ? 4 : 1.2} intensity={lit ? 1 : 0.15} opacity={lit ? 1 : 0.55} />
            {round.showWeights ? (
              <Label position={[(a[0] + b[0]) / 2, 0.3, (a[2] + b[2]) / 2]} size="sm" tone={lit ? 'gold' : 'dim'}>
                {map.dist[i][j]}
              </Label>
            ) : null}
          </group>
        );
      })}
      {map.names.map((name, i) => {
        const visited = path.includes(i);
        const here = i === head && !complete;
        const color = i === 0 ? COLORS.cyan : visited ? COLORS.gold : COLORS.ink2;
        const pos = cityPos(r, i);
        return (
          <group key={name}>
            <ChipBlock
              position={[pos[0], 0.35, pos[2]]}
              size={[0.6, 0.7, 0.6]}
              color={color}
              glow={here ? 1 : visited ? 0.55 : 0.2}
              onClick={autoPlaying ? undefined : (e) => (e.stopPropagation(), dispatch({ type: 'visit', city: i }))}
            />
            <Label position={[pos[0], 1.05, pos[2]]} tone={i === 0 ? 'cyan' : visited ? 'gold' : 'default'} size="md">
              {name}
              {visited ? <span className="mono"> {path.indexOf(i) + 1}</span> : null}
            </Label>
            {here ? <PulseRing position={[pos[0], 0.03, pos[2]]} color={COLORS.cyan} radius={0.7} trigger={state.tick} /> : null}
          </group>
        );
      })}
      <Label position={[MAP_X, 0.2, 2.9]} tone={isBest ? 'green' : complete ? 'coral' : 'default'} size="lg">
        {round.title}：{complete ? `全程 ${len}${isBest ? '，最短' : `，最短是 ${best.bestLength}`}` : `已走 ${len}，还差 ${n - path.length} 座`}
      </Label>
      <Tower n={state.n} />
    </group>
  );
}
