import type { LevelViewProps } from '../../../../platform/contracts.ts';
import { sandboxRun, type SandboxAction, type SandboxState } from '../../levels/STHEORY.runtime.ts';
import { Attic } from './Room.tsx';
import { TapeMachine } from './TapeMachine.tsx';

/** The tape machine by itself; its rules are written in the workspace beside it. */
export function SandboxScene({ state, dispatch, phase, autoPlaying }: LevelViewProps<SandboxState, SandboxAction>) {
  const run = sandboxRun(state);
  const last = run.frames.length - 1;
  const step = Math.min(state.step, last);
  return (
    <group>
      <Attic beat={{ steps: state.tick, endless: false }} signs={[]} />
      <TapeMachine
        key={`${state.tape}|${state.head}`}
        frames={run.frames}
        step={step}
        stop={step === last ? run.stop : null}
        live={!autoPlaying && phase !== 'intro'}
        middle={Math.floor(state.tape.length / 2)}
        glory={false}
        onStep={() => dispatch({ type: 'step' })}
        onBack={() => dispatch({ type: 'back' })}
      />
    </group>
  );
}
