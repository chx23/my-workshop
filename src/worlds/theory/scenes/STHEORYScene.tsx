import type { LevelViewProps } from '../../../platform/contracts.ts';
import { sandboxRun, type SandboxAction, type SandboxState } from '../levels/STHEORY.runtime.ts';
import { HALT, machineOf } from '../levels/tmTable.ts';
import { TapeScene } from './TapeScene.tsx';

export function STHEORYScene({ state, dispatch, quality, phase }: LevelViewProps<SandboxState, SandboxAction>) {
  const run = sandboxRun(state);
  const step = Math.min(state.step, run.frames.length - 1);
  const from = step > 0 ? run.frames[step - 1] : null;
  const fired = from && from.rule !== null ? machineOf(state.table).rules[from.rule] : null;
  const isLast = step === run.frames.length - 1;
  return <TapeScene frames={run.frames} step={step} fired={fired} states={[...state.table.states, HALT]} stop={isLast ? run.stop : null} quality={quality} title="沙盒纸带" phase={phase} onStep={() => dispatch({ type: 'step' })} />;
}
