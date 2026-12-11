import { useMemo } from 'react';
import type { IntroShot, LevelBrief, LevelModule, LevelViewProps } from '../../../platform/contracts.ts';
import { ChipScene } from '../scenes/ChipScene.tsx';
import { ProgramWorkbench } from '../ui/ProgramWorkbench.tsx';
import { CHIP_CAMERA } from './circuitModule.tsx';
import { visibleChips } from './chips.ts';
import {
  createProgramState,
  gradeProgram,
  machineCircuit,
  machineLibrary,
  machineSnapshot,
  programDemo,
  reduceProgram,
  serializeProgramDraft,
  type ProgramAction,
  type ProgramState,
} from './programRuntime.ts';

const PHASES = ['取指', '译码', '执行'];

/** The gate-level CPU from L13, running the player's program: every chip glows with live values. */
function ProgramScene({ state, quality, phase, grade }: LevelViewProps<ProgramState, ProgramAction>) {
  const words = state.assembled.ok ? state.assembled.words : [];
  const circuit = machineCircuit(words);
  const snap = useMemo(() => machineSnapshot(state), [state]);
  const chips = useMemo(() => visibleChips('L13').map((c) => ({ name: c.name, mine: true })), []);
  const pins = state.machine?.pins;
  const out = state.machine?.outputs ?? [];
  const status = state.machine
    ? state.machine.stop === 'halt'
      ? `已停机，OUT ${out.join(' ') || '—'}`
      : `${PHASES[typeof pins?.Phase === 'number' ? pins.Phase : 0]}，OUT ${out.join(' ') || '—'}`
    : '按「走一条」让 CPU 动起来';
  return (
    <ChipScene
      circuit={circuit}
      library={machineLibrary()}
      ports={snap?.ports ?? null}
      selection={[]}
      wrong={[]}
      cone={new Set()}
      chips={chips}
      memory={snap?.state.memories?.memory ?? null}
      quality={quality}
      tick={state.tick}
      status={status}
      passShow={phase === 'result' && grade?.passed ? 'cpu' : null}
    />
  );
}

const INTRO: readonly IntroShot[] = [
  { position: [0, 4.5, -9], target: [0, 0, -2], durationMs: 2400, caption: '这就是你在 L13 装好的 CPU：ROM 里放程序，RAM 里放数据。' },
  { position: [5.5, 5, 7], target: [0, 0, 1], durationMs: 2400, caption: '写好汇编后，它会被翻译成 16 位指令烧进 ROM，由这些门一拍一拍地执行。' },
];

export function createProgramLevel(brief: LevelBrief): LevelModule<ProgramState, ProgramAction> {
  return {
    id: 'L14',
    brief,
    layout: 'workspace',
    createInitialState: createProgramState,
    reduce: reduceProgram,
    grade: gradeProgram,
    autoSolve: () => programDemo(),
    serializeDraft: serializeProgramDraft,
    Scene: ProgramScene,
    Panel: ProgramWorkbench,
    intro: INTRO,
    camera: CHIP_CAMERA,
  };
}
