import type { LevelViewProps } from '../../../platform/contracts.ts';
import { activeRun, TRACE_TAPES, DESIGN_PUBLIC, type T01Action, type T01State } from '../levels/T01.runtime.ts';
import { HALT } from '../levels/tmTable.ts';
import { TapeScene } from './TapeScene.tsx';

const BOOK_STATES = ['START', 'ADD', 'CARRY', 'OVERFLOW', 'RETURN', 'HALT'];

export function T01Scene({ state, dispatch, quality, phase, grade }: LevelViewProps<T01State, T01Action>) {
  const { run, viewer, machine } = activeRun(state);
  const step = viewer.step;
  const from = step > 0 ? run.frames[step - 1] : null;
  const fired = from && from.rule !== null ? machine.rules[from.rule] : null;
  const isLast = step === run.frames.length - 1;
  const states = state.tab === 'trace' ? BOOK_STATES : [...state.table.states, HALT];
  const title = state.tab === 'trace' ? `课本加一机 ${TRACE_TAPES[viewer.caseIndex]}` : `你的取反机 ${DESIGN_PUBLIC[viewer.caseIndex]}`;
  return (
    <TapeScene
      frames={run.frames}
      step={step}
      fired={fired}
      states={states}
      stop={isLast ? run.stop : null}
      quality={quality}
      title={title}
      phase={phase}
      passed={phase === 'result' && Boolean(grade?.passed)}
      onStep={() => dispatch({ type: 'step' })}
    />
  );
}
