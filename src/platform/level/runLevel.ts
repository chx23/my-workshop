import type { GradeResult, LevelModule, TimedAction } from '../contracts.ts';
import type { AutoSolveStep } from '../autoSolve.ts';

/**
 * Pure helper for unit tests and the auto-solve driver: folds every scripted action through
 * the level reducer, exactly as a player's dispatches would.
 */
export function applyActions<S, A>(module: Pick<LevelModule<S, A>, 'reduce'>, state: S, actions: readonly TimedAction<A>[]): S {
  return actions.reduce((s, step) => module.reduce(s, step.action), state);
}

/** Runs the level's own auto-solve script from a fresh state and grades the result. */
export async function gradeAutoSolve<S, A>(module: LevelModule<S, A>, draft?: unknown): Promise<GradeResult> {
  const initial = module.createInitialState(draft);
  const final = applyActions(module, initial, module.autoSolve(initial));
  return module.grade(final);
}

/** Converts timed actions into steps for the shared pause/speed-aware auto-solve runner. */
export function toAutoSolveSteps<A>(actions: readonly TimedAction<A>[], dispatch: (action: A) => void): AutoSolveStep[] {
  return actions.map((step, i) => ({
    label: step.caption ?? `第 ${i + 1} 步`,
    durationMs: step.delayMs,
    run: async (signal, runtime) => {
      if (runtime) await runtime.sleep(step.delayMs);
      if (!signal.aborted) dispatch(step.action);
    },
  }));
}
