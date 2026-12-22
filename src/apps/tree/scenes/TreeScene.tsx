import { useEffect, useMemo } from 'react';
import type { AppViewProps } from '../../../platform/apps.ts';
import { useStageCamera } from '../../../platform/three/Stage.tsx';
import { cellsOf, LINES, outcome, sideOf, type Moves } from '../engine/board.ts';
import { NARROW, PUZZLES } from '../engine/exam.ts';
import type { Tree } from '../engine/search.ts';
import { boardOf, canDrop, duelOf, forceOf, oddsAt, sameOf, thoughtOf, trialOf, type TreeAction, type TreeState } from '../model.ts';
import { Dome } from './Dome.tsx';
import { Fans } from './Fans.tsx';
import { Levels } from './Levels.tsx';
import { PLOT, ROOT, STATIONS, stationOf } from './layout.ts';
import { Rack } from './Rack.tsx';
import { BuildDesk, InspectDesk, PlayDesk } from './stations.tsx';
import { useThinking } from './Thinking.tsx';

/** In a dome people look up. The page allows no view from below, so the hall asks for it itself. */
function useLookingUp() {
  const controls = useStageCamera((s) => s.controls);
  useEffect(() => {
    if (!controls) return;
    const was = controls.maxPolarAngle;
    controls.maxPolarAngle = Math.PI * 0.66;
    return () => {
      controls.maxPolarAngle = was;
    };
  }, [controls]);
}

/** The one tree that hangs above the rack, whatever act it belongs to. */
function skyOf(s: TreeState, act: string): { tree: Tree | null; line: Moves; fall?: number } {
  if (act === 'play') {
    const t = thoughtOf(s);
    return { tree: t?.tree ?? null, line: t?.line ?? NONE };
  }
  if (act === 'build') {
    const t = trialOf(s)?.[s.focus].thought;
    return { tree: t?.tree ?? null, line: t?.line ?? NONE };
  }
  if (s.probe === 'narrow') {
    const t = duelOf(s);
    return { tree: t?.tree ?? null, line: t?.line ?? NONE };
  }
  const r = s.probe === 'same' ? sameOf(s) : null;
  return { tree: r?.tree ?? null, line: r?.cut.line ?? NONE, fall: 1.4 };
}
const NONE: Moves = [];
/** The three beads the machine has to stop, so that the player sees what it does not. */
const THREAT = (() => {
  const cells = cellsOf([...NARROW.moves, NARROW.block]), end = cells.at(-1)!, side = (NARROW.moves.length + 1) & 1;
  const mine = new Set(cells.filter((_, i) => i < NARROW.moves.length && (i & 1) === side));
  return LINES.find((l) => l.includes(end) && l.every((c) => c === end || mine.has(c)))!.filter((c) => c !== end);
})();

export function TreeScene({ state, dispatch, act, phase, autoPlaying }: AppViewProps<TreeState, TreeAction>) {
  useLookingUp();
  const station = stationOf(act), live = !autoPlaying && phase !== 'grading';
  const { moves, ghost } = useMemo(() => boardOf(state, act), [state, act]);
  const end = useMemo(() => outcome(moves), [moves]);
  const { tree, line, fall } = skyOf(state, act);
  const { drawing, handlers, clock } = useThinking({
    tree,
    line,
    station,
    plot: PLOT,
    fallAfter: fall,
    picked: act === 'play' ? state.picked : null,
    live: live && act === 'play' && state.stage !== 'growing',
    root: ROOT,
    onPick: (id) => dispatch({ type: 'pick', id: id > 0 ? id : null }),
  });
  const narrow = act === 'inspect' && state.probe === 'narrow';
  const odds = useMemo(() => (narrow && (state.duel === 'set' || state.duel === 'thinking' || state.duel === 'growing') ? oddsAt(NARROW.moves, state.keep) : null), [narrow, state.duel, state.keep]);
  // the right move of a puzzle is only shown once the machine has answered
  const hint = useMemo(() => {
    if (narrow && state.duel === 'strike' && state.miss !== null) return { cell: cellsOf([...moves, NARROW.block]).at(-1)!, color: '#ffd873' };
    const a = act === 'build' ? trialOf(state)?.[state.focus] : null;
    return a && !a.right ? { cell: cellsOf([...moves, PUZZLES[state.focus].answers[0]]).at(-1)!, color: '#5df0a0' } : null;
  }, [narrow, act, state, moves]);
  const Desk = act === 'inspect' ? InspectDesk : act === 'build' ? BuildDesk : PlayDesk;
  return (
    <group>
      <Dome handlers={handlers} />
      <Rack
        moves={moves}
        ghost={ghost}
        next={sideOf(moves)}
        live={live && canDrop(state, act)}
        turn={STATIONS[station]}
        line={end.line ?? (narrow && state.duel !== 'strike' ? THREAT : null)}
        hint={hint}
        odds={odds}
        onRod={(rod) => dispatch({ type: act === 'play' ? 'drop' : 'strike', rod })}
        bowl={act === 'play'}
      />
      {drawing}
      {tree ? <Levels tree={tree} plot={PLOT} station={station} clock={clock} {...(act === 'build' ? { end: 1, names: ['它', '对手'] } as const : {})} /> : null}
      {/* only the desk of this act: the others would stand between the player and it, and take the pointer even when they are not drawn */}
      <group rotation={[0, STATIONS[station], 0]}>
        <Desk state={state} dispatch={dispatch} live={live} />
      </group>
      {act === 'inspect' && state.probe === 'force' ? <Fans answer={forceOf(state)} guess={state.guess.deepest} best={state.best} live={live && state.job === null} onPick={(id) => dispatch(state.forceOpen ? { type: 'best', id } : { type: 'guessDeepest', id })} /> : null}
    </group>
  );
}
