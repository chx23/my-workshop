import type { ComponentType } from 'react';
import type { IntroShot, LevelBrief, LevelModule, LevelViewProps } from '../../../platform/contracts.ts';
import { ComputerLab } from '../scenes/lab/ComputerLab.tsx';
import { MAIN, STEP, closingView } from '../scenes/lab/layout.ts';
import { ProgramWorkbench } from '../ui/ProgramWorkbench.tsx';
import { computerStage } from './circuitModule.tsx';
import { processorRelic } from './keepsakes.ts';
import { createProgramState, gradeProgram, programDemo, reduceProgram, serializeProgramDraft, type ProgramAction, type ProgramState } from './programRuntime.ts';

const X = 3 * STEP;
const INTRO: readonly IntroShot[] = [
  { position: [X - 6, 8.5, 9], target: [X - 1.5, 0, -2], durationMs: 2400, caption: '这块主板就是一台计算机：ROM 里放程序，RAM 里放数据。' },
  { position: [X + 3, 7.2, 13.5], target: [X - 0.6, 0.2, 6.4], durationMs: 2400, caption: '用指令卡写出程序，它会被翻译成 16 位指令烧进 ROM，由这些门一拍一拍地执行。' },
];

export function createProgramLevel(brief: LevelBrief): LevelModule<ProgramState, ProgramAction> {
  return {
    id: 'L14',
    brief,
    layout: 'workspace',
    editor: '汇编程序',
    createInitialState: createProgramState,
    reduce: reduceProgram,
    grade: gradeProgram,
    autoSolve: () => programDemo(),
    serializeDraft: serializeProgramDraft,
    // one scene for the whole chapter: its other acts carry circuit states
    Scene: ComputerLab as unknown as ComponentType<LevelViewProps<ProgramState, ProgramAction>>,
    Panel: ProgramWorkbench,
    intro: INTRO,
    ...computerStage(3, MAIN),
    relic: (acts) => {
      const { n, ...data } = processorRelic(acts[4] as ProgramState);
      const out = data.outputs;
      return { kind: 'processor', data, caption: `你写的程序，共 ${data.program.length} 条指令。n = ${n} 时输出 ${out.length > 6 ? `${out.slice(0, 5).join('、')} 等 ${out.length} 个数` : out.join('、') || '为空'}` };
    },
    closing: closingView(3, MAIN),
  };
}
