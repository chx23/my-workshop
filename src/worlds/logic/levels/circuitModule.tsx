import { useMemo } from 'react';
import type { IntroShot, LevelBrief, LevelModule, LevelViewProps, TimedAction } from '../../../platform/contracts.ts';
import type { LogicLevelId } from '../engine/contracts.ts';
import { ChipScene } from '../scenes/ChipScene.tsx';
import { CircuitWorkbench } from '../ui/CircuitWorkbench.tsx';
import { visibleChips } from './chips.ts';
import {
  createCircuitState,
  feedingCone,
  focusSnapshot,
  fullLibrary,
  gradeCircuit,
  hasPatchBay,
  inheritL01,
  isClocked,
  liveSnapshot,
  reduceCircuit,
  registerReferenceSize,
  serializeCircuitDraft,
  type CircuitAction,
  type CircuitState,
  type LogicFocus,
} from './circuitRuntime.ts';
import { solutionScript } from './solutions.ts';

export const CHIP_CAMERA = { position: [0, 13.2, 11.2], target: [0, 0, 0.2] } as const;

export const CHIP_INTRO: readonly IntroShot[] = [
  { position: [0, 4.2, -9.5], target: [0, 0, -3], durationMs: 2400, caption: '这是你的电路板的立体样子：输入从远处进来。' },
  { position: [5.5, 5, 7], target: [0, 0, 1], durationMs: 2400, caption: '每个门是一块小芯片，导线里传着 0 和 1：亮金色的线正带着 1。' },
];

/** 3D view over the shared circuit state: live values, or the failing counterexample. */
export function CircuitScene({ state, dispatch, grade, phase, quality, autoPlaying }: LevelViewProps<CircuitState, CircuitAction>) {
  const focus = grade && !grade.passed ? ((grade.focus as LogicFocus | undefined) ?? null) : null;
  const snapshot = useMemo(() => (focus?.kind === 'row' ? focusSnapshot(state, focus) : null) ?? liveSnapshot(state), [state, focus]);
  const cone = useMemo(() => (focus?.kind === 'row' ? feedingCone(state.circuit, focus.mismatches) : new Set<string>()), [state.circuit, focus]);
  const chips = useMemo(
    () => [...visibleChips(state.levelId).map((c) => ({ name: c.name, mine: !c.given })), ...Object.values(state.custom).map((d) => ({ name: d.name, mine: true }))],
    [state.levelId, state.custom]
  );
  const memory = snapshot?.state.memories ? Object.values(snapshot.state.memories)[0] : null;
  const status = isClocked(state.levelId) ? `第 ${snapshot?.state.cycle ?? state.clock?.cycle ?? 0} 拍` : undefined;
  return (
    <ChipScene
      circuit={state.circuit}
      library={fullLibrary(state)}
      ports={snapshot?.ports ?? null}
      selection={state.selection}
      patch={hasPatchBay(state.levelId) && !autoPlaying && phase === 'play' ? dispatch : undefined}
      onSelect={autoPlaying ? undefined : (id) => dispatch({ type: 'select', ids: [id] })}
      wrong={focus?.kind === 'row' ? focus.mismatches : []}
      expected={focus?.kind === 'row' ? focus.expected : undefined}
      cone={cone}
      chips={chips}
      memory={memory}
      quality={quality}
      tick={state.tick}
      status={status}
      passShow={phase === 'result' && grade?.passed ? (state.levelId === 'L13' ? 'cpu' : 'flow') : null}
    />
  );
}

export interface CircuitLevelConfig {
  readonly id: LogicLevelId;
  readonly brief: LevelBrief;
  readonly intro?: readonly IntroShot[];
}

/** Builds a circuit lesson: real gate-level judge, React Flow board, 3D chip view, scripted demo. */
export function createCircuitLevel(config: CircuitLevelConfig): LevelModule<CircuitState, CircuitAction> {
  const sandbox = config.id === 'S-LOGIC';
  let demo: TimedAction<CircuitAction>[] | null = null;
  const script = () => {
    if (!demo) {
      const built = solutionScript(config.id).build();
      registerReferenceSize(config.id, built.parts);
      demo = built.actions;
    }
    return demo;
  };
  if (!sandbox) script();
  return {
    id: config.id,
    ...(config.id === 'L02' ? { inheritDraft: inheritL01 } : {}),
    brief: config.brief,
    layout: 'workspace',
    createInitialState: (draft) => createCircuitState(config.id, draft),
    reduce: reduceCircuit,
    grade: gradeCircuit,
    autoSolve: () => (sandbox ? [] : script()),
    serializeDraft: serializeCircuitDraft,
    Scene: CircuitScene,
    Panel: CircuitWorkbench,
    intro: config.intro ?? CHIP_INTRO,
    camera: CHIP_CAMERA,
  };
}
