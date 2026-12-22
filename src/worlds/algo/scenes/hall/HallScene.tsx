import { useMemo } from 'react';
import type { LevelViewProps } from '../../../../platform/contracts.ts';
import { carriedAs } from '../../../../platform/relics.ts';
import { GROWTH_QUESTIONS, createGrowthState, type GrowthAction, type GrowthState } from '../../levels/growthRuntime.ts';
import { countedBy } from '../../levels/relics.ts';
import { createLoopState, type LoopAction, type LoopState } from '../../levels/loopRuntime.ts';
import { SEARCH_QUESTIONS, createSearchState, searchWaits, type SearchAction, type SearchState } from '../../levels/searchRuntime.ts';
import { SORT_DATA, SORT_QUESTIONS, createSortState, type SortAction, type SortState } from '../../levels/sortRuntime.ts';
import { AnswerDesk, type Tool } from '../archive/AnswerDesk.tsx';
import { Carrier } from './Carrier.tsx';
import { Drawer } from './Drawer.tsx';
import { Drill } from './Drill.tsx';
import { Hall } from './Hall.tsx';
import { SortRow } from './SortRow.tsx';
import { TERRAIN_TOOLS, Terrain } from './Terrain.tsx';
import { Grille } from './Grille.tsx';
import { PEG, PEGS, RAIL_Y, RAIL_Z, Trail, pegX } from './Trail.tsx';
import { DESK, PLACES, TERRAIN_DESK } from './layout.ts';

const IDLE = () => undefined;
const SEARCH_TOOLS: Readonly<Record<string, Tool>> = {
  worst: { kind: 'wheels', groups: [{ digits: 5, after: '次' }] },
  seq: { kind: 'wheels', groups: [{ digits: 5, after: '张' }] },
  time: { kind: 'wheels', groups: [{ digits: 5, decimals: 2, after: '秒' }] },
};

const SORT_TOOLS: Readonly<Record<string, Tool>> = {
  pass3: { kind: 'tiles', tokens: SORT_DATA.map(String) },
  comps: { kind: 'wheels', groups: [{ digits: 2, after: '次' }] },
  worst: { kind: 'wheels', groups: [{ digits: 2, after: '次' }] },
};

/** The catalogue hall: four places at one table, one batch of record cards. */
export function HallScene({ dispatch, phase, autoPlaying, chapter }: LevelViewProps<any, any>) {
  const { index, acts, handingOver, closing, replay } = chapter;
  const a = useMemo(() => (acts[0]?.state as LoopState | undefined) ?? createLoopState(), [acts]);
  const b = useMemo(() => (acts[1]?.state as SearchState | undefined) ?? createSearchState(), [acts]);
  const c = useMemo(() => (acts[2]?.state as SortState | undefined) ?? createSortState(), [acts]);
  const d = useMemo(() => (acts[3]?.state as GrowthState | undefined) ?? createGrowthState(), [acts]);
  const counted = useMemo(() => countedBy(b, c), [b, c]);
  const live = !autoPlaying && phase !== 'intro' && phase !== 'grading' && !handingOver;
  const search = (index === 1 ? dispatch : IDLE) as (x: SearchAction) => void;
  const sort = (index === 2 ? dispatch : IDLE) as (x: SortAction) => void;
  const grow = (index === 3 ? dispatch : IDLE) as (x: GrowthAction) => void;
  return (
    <group>
      <Hall />
      <Carrier index={index} leaving={handingOver} />
      <group position={[PLACES[0], 0, 0]}>
        <Trail state={a} dispatch={index === 0 ? (dispatch as (x: LoopAction) => void) : IDLE} live={live && index === 0} focus={index === 0} />
        <Grille position={[pegX(6.5), RAIL_Y - 0.02, RAIL_Z + 0.4]} width={PEGS * PEG + 0.5} height={2.0} holders={carriedAs(chapter.carried, 'mutex')?.holders ?? []} closed={index === 0 && !replay && Object.keys(a.quiz).length === 0} start={phase !== 'intro'} />
      </group>
      <group position={[PLACES[1], 0, 0]}>
        <Drawer state={b} dispatch={search} live={live && index === 1} focus={index === 1} />
        <Drill state={b} dispatch={search} live={live && index === 1} focus={index === 1} />
        <AnswerDesk questions={SEARCH_QUESTIONS} quiz={b.quiz} dispatch={search} live={live && index === 1} tools={SEARCH_TOOLS} waits={searchWaits(b)} position={DESK} />
      </group>
      <group position={[PLACES[2], 0, 0]}>
        <SortRow state={c} dispatch={sort} live={live && index === 2} focus={index === 2} />
        <AnswerDesk questions={SORT_QUESTIONS} quiz={c.quiz} dispatch={sort} live={live && index === 2} tools={SORT_TOOLS} position={DESK} />
      </group>
      <group position={[PLACES[3], 0, 0]}>
        <Terrain state={d} dispatch={grow} live={live && index === 3} focus={index === 3} counted={counted} closing={closing} />
        <AnswerDesk questions={GROWTH_QUESTIONS} quiz={d.quiz} dispatch={grow} live={live && index === 3} tools={TERRAIN_TOOLS} position={TERRAIN_DESK} away={closing && index === 3} />
      </group>
    </group>
  );
}
