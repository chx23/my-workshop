import type { IntroShot, LevelBrief, LevelModule, LevelViewProps, TimedAction } from '../../../platform/contracts.ts';
import { PipelineScene, type PipelineSceneOptions } from '../scenes/PipelineScene.tsx';
import { CompilerWorkbench } from '../ui/CompilerWorkbench.tsx';
import { createCompilerState, gradeCompiler, reduceCompiler, serializeCompilerDraft, type CompilerAction, type CompilerState } from './compilerRuntime.ts';

export const PIPELINE_CAMERA = { position: [-0.2, 5.4, 16.8], target: [-0.3, 3.2, 0] } as const;

export const PIPELINE_INTRO: readonly IntroShot[] = [
  { position: [-2.2, 1.6, 5.4], target: [-1.2, 0.3, 1.6], durationMs: 2400, caption: '词法分析：源码被切成一个个单词，排着队走上传送带。' },
  { position: [-1.6, 4.4, 7.5], target: [-1, 3.4, 0], durationMs: 2400, caption: '语法分析：单词按优先级拼成一棵树，越先算的部分越靠下。' },
  { position: [4.4, 4.2, 6.2], target: [2.8, 3, -0.6], durationMs: 2400, caption: '代码生成：每个树节点射出一束光，连到它生成的汇编指令，指令再流进 CPU。' },
];

export interface CompilerLevelConfig {
  readonly id: string;
  readonly brief: LevelBrief;
  readonly autoSolve: (state: CompilerState) => readonly TimedAction<CompilerAction>[];
  readonly scene: PipelineSceneOptions;
  readonly intro?: readonly IntroShot[];
}

/** Builds a Mini-C LevelModule: real four-stage compiler, CS-RISC-16 machine, 3D pipeline, workbench. */
export function createCompilerLevel(config: CompilerLevelConfig): LevelModule<CompilerState, CompilerAction> {
  const Scene = (props: LevelViewProps<CompilerState, CompilerAction>) => <PipelineScene {...props} options={config.scene} />;
  return {
    id: config.id,
    brief: config.brief,
    layout: 'workspace',
    createInitialState: (draft) => createCompilerState(config.id, draft),
    reduce: reduceCompiler,
    grade: gradeCompiler,
    autoSolve: config.autoSolve,
    serializeDraft: serializeCompilerDraft,
    Scene,
    Panel: CompilerWorkbench,
    intro: config.intro,
    camera: PIPELINE_CAMERA,
  };
}
