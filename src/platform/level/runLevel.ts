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

/** How long the last caption stays on screen after the final action lands (1x). */
export const AUTO_SOLVE_TAIL_MS = 700;

/**
 * Converts timed actions into steps for the shared pause/speed-aware auto-solve runner.
 *
 * A caption describes what its action does, so it appears the moment that action lands and
 * stays up while the runner waits for the next one (the next action's `delayMs`). The first
 * action's lead-in delay becomes a short "starting" step. Actions without a caption keep the
 * previous caption on screen.
 */
export function toAutoSolveSteps<A>(actions: readonly TimedAction<A>[], dispatch: (action: A) => void): AutoSolveStep[] {
  const steps: AutoSolveStep[] = [];
  const leadIn = actions[0]?.delayMs ?? 0;
  if (leadIn > 0) {
    steps.push({
      label: '演示开始',
      durationMs: leadIn,
      run: async (_signal, runtime) => {
        if (runtime) await runtime.sleep(leadIn);
      },
    });
  }
  let label = '演示开始';
  actions.forEach((step, i) => {
    label = step.caption ?? label;
    const hold = i + 1 < actions.length ? actions[i + 1].delayMs : AUTO_SOLVE_TAIL_MS;
    steps.push({
      label,
      durationMs: hold,
      run: async (signal, runtime) => {
        if (signal.aborted) return;
        dispatch(step.action);
        if (runtime) await runtime.sleep(hold);
      },
    });
  });
  return steps;
}
