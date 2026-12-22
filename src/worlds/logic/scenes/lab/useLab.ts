import { useMemo } from 'react';
import type { LevelViewProps } from '../../../../platform/contracts.ts';
import type { LogicLevelId } from '../../engine/contracts.ts';
import { createCircuitState, focusSnapshot, liveSnapshot, type CircuitAction, type CircuitState, type LogicFocus } from '../../levels/circuitRuntime.ts';
import type { StationProps } from './Station.tsx';

const IDLE = () => undefined;

/** What every stretch of the bench needs to know: the player's boards, whose turn it is, what has passed. */
export function useLab({ dispatch, phase, autoPlaying, grade, chapter }: LevelViewProps<CircuitState, CircuitAction>, ids: readonly LogicLevelId[]) {
  const { index, handingOver, closing } = chapter;
  const acts = useMemo(() => ids.map((id, i) => (chapter.acts[i]?.state as CircuitState | undefined) ?? createCircuitState(id)), [chapter.acts, ids]);
  const live = !autoPlaying && phase !== 'intro' && phase !== 'grading' && !handingOver;
  const passed = phase === 'result' && Boolean(grade?.passed);
  // the last act of the computer runs a program and has no wiring of its own
  const board = acts[Math.min(index, acts.length - 1)];
  /** What the board on stage shows: its own switches, or the judge's counterexample while that is up. */
  const shown = useMemo(() => {
    const focus = grade && !grade.passed ? (grade.focus as LogicFocus | undefined) : undefined;
    const snap = focus?.kind === 'row' ? focusSnapshot(board, focus) : null;
    return snap && focus?.kind === 'row' ? { inputs: focus.inputs, snap } : { inputs: board.inputs, snap: liveSnapshot(board) };
  }, [board, grade]);
  return {
    acts,
    index,
    live,
    passed,
    shown,
    done: acts.map((_, i) => Boolean(chapter.acts[i]?.record) || (i === index && passed)),
    /** Everything a station takes from the page. */
    at: (i: number): Pick<StationProps, 'state' | 'dispatch' | 'live' | 'current' | 'near' | 'grade' | 'passed' | 'closing'> => ({
      state: acts[i],
      dispatch: i === index ? dispatch : IDLE,
      live: live && i === index,
      current: i === index,
      near: closing || Math.abs(i - index) <= 1,
      grade: i === index ? grade : null,
      passed: i === index && passed,
      closing: closing && i === index,
    }),
  };
}
