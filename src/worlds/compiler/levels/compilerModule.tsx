import type { IntroShot, LevelBrief, LevelModule, TimedAction } from '../../../platform/contracts.ts';
import { CompilerWorkbench } from '../ui/CompilerWorkbench.tsx';
import { createCompilerState, gradeCompiler, reduceCompiler, serializeCompilerDraft, type CompilerAction, type CompilerState } from './compilerRuntime.ts';

export interface CompilerLevelConfig {
  readonly id: string;
  readonly brief: LevelBrief;
  readonly autoSolve: (state: CompilerState) => readonly TimedAction<CompilerAction>[];
  readonly intro?: readonly IntroShot[];
  /** The scene, and the room it shares with the other acts of its chapter. */
  readonly room: Pick<LevelModule<CompilerState, CompilerAction>, 'Scene' | 'stageKey' | 'set' | 'camera' | 'keepsakes' | 'relic' | 'closing'>;
}

/** Builds a Mini-C LevelModule: real four-stage compiler, CS-RISC-16 machine, a room and the workbench. */
export function createCompilerLevel({ id, brief, autoSolve, intro, room }: CompilerLevelConfig): LevelModule<CompilerState, CompilerAction> {
  return {
    id,
    brief,
    layout: 'workspace',
    // the sandbox is for writing: there the editor stays open
    ...(id.startsWith('S-') ? {} : { editor: '源程序' }),
    createInitialState: (draft) => createCompilerState(id, draft),
    reduce: reduceCompiler,
    grade: gradeCompiler,
    autoSolve,
    serializeDraft: serializeCompilerDraft,
    Panel: CompilerWorkbench,
    intro,
    ...room,
  };
}
