import type { ComponentType } from 'react';
import type { IntroShot, LevelBrief, LevelModule, TimedAction } from '../../../platform/contracts.ts';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { DatapathScene, type DatapathOptions } from '../scenes/DatapathScene.tsx';
import { AsmWorkbench } from '../ui/AsmWorkbench.tsx';
import { createRiscState, gradeRisc, reduceRisc, serializeRiscDraft, type RiscAction, type RiscState } from './riscRuntime.ts';

export const DATAPATH_CAMERA = { position: [-0.5, 18, 14], target: [-0.6, 0, -4.4] } as const;

export const DATAPATH_INTRO: readonly IntroShot[] = [
  { position: [0, 3.6, -1.2], target: [0, 1, -9], durationMs: 2600, caption: '这是一整块内存：4096 个字，代码、数据、栈和显存都住在这里。' },
  { position: [-5.5, 4.2, 6.5], target: [-2.4, 0.5, 0], durationMs: 2400, caption: 'PC 指向下一条指令，取回来的指令在译码器里拆开，寄存器是 CPU 手边的 8 个格子。' },
  { position: [7.5, 4.5, 6], target: [3.6, 1, 1], durationMs: 2400, caption: '右边这座塔是栈：每次 PUSH 或 CALL，它就长高一层。' },
];

export interface RiscLevelConfig {
  readonly id: string;
  readonly brief: LevelBrief;
  /** Demo script; receives the current state so it can start from the starter source. */
  readonly autoSolve: (state: RiscState) => readonly TimedAction<RiscAction>[];
  readonly intro?: readonly IntroShot[];
  readonly camera?: LevelModule['camera'];
  /** Level-specific emphasis in the 3D datapath (e.g. a deep stack for recursion). */
  readonly scene?: DatapathOptions;
  /** A place in one of the chapter rooms. Without it the lesson runs in the plain datapath (the sandbox). */
  readonly room?: Pick<LevelModule<RiscState, RiscAction>, 'stageKey' | 'set' | 'keepsakes' | 'closing' | 'relic' | 'Scene' | 'camera' | 'intro'>;
}

/** Builds a CS-RISC-16 LevelModule: real assembler + machine, 3D datapath, code workbench. */
export function createRiscLevel(config: RiscLevelConfig): LevelModule<RiscState, RiscAction> {
  const options = config.scene ? { ...config.scene, home: config.camera ?? DATAPATH_CAMERA } : undefined;
  const Scene: ComponentType<LevelViewProps<RiscState, RiscAction>> = options
    ? function RiscScene(props) {
        return <DatapathScene {...props} options={options} />;
      }
    : DatapathScene;
  const Panel: ComponentType<LevelViewProps<RiscState, RiscAction>> = options?.follow
    ? function RiscPanel(props) {
        return <AsmWorkbench {...props} follow />;
      }
    : AsmWorkbench;
  return {
    id: config.id,
    brief: config.brief,
    layout: 'workspace',
    // in a room every line can be put in place by hand
    ...(config.room ? { editor: '汇编程序' } : {}),
    createInitialState: (draft) => createRiscState(config.id, draft),
    reduce: reduceRisc,
    grade: gradeRisc,
    autoSolve: config.autoSolve,
    serializeDraft: serializeRiscDraft,
    Scene,
    Panel,
    intro: config.intro ?? DATAPATH_INTRO,
    camera: config.camera ?? DATAPATH_CAMERA,
    ...config.room,
  };
}
