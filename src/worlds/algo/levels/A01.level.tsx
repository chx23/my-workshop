import type { LevelModule } from '../../../platform/contracts.ts';
import { FlowchartScene } from '../scenes/FlowchartScene.tsx';
import { LoopPanel } from '../ui/LoopPanel.tsx';
import { createLoopState, gradeLoop, loopDemo, reduceLoop, serializeLoopDraft, type LoopAction, type LoopState } from './loopRuntime.ts';

const module: LevelModule<LoopState, LoopAction> = {
  id: 'A01',
  brief: {
    goal: '判断四段 while / repeat 循环各执行几次循环体，再让小球沿流程图走一遍来验证。',
    steps: ['选一段循环，读它的伪代码', '在右边选出循环体会执行几次（或停不下来），确认', '点「播放」看小球在流程图上怎么走'],
    hints: [
      'while 是“先判断再执行”，菱形在循环体前面；repeat 是“先执行再判断”，菱形在后面。',
      '把 Count 每一圈的值写下来：1、4、7……看判断条件什么时候改变结果。',
      '四段依次是 2 次、停不下来、0 次、1 次。',
    ],
    contrast: {
      course: '课件第 4 章：while (cond) do (act) 是前测循环，repeat (act) until (cond) 是后测循环，并用流程图的菱形表示判断。',
      here: '同一个起点，换一种循环结构，执行次数就不同；判断条件写错一个数，循环就永远停不下来。',
    },
    takeaway: '前测循环可能一次都不执行，后测循环至少执行一次；终止条件必须真的会被满足，循环才会结束。',
  },
  layout: 'stage',
  createInitialState: createLoopState,
  reduce: reduceLoop,
  grade: gradeLoop,
  autoSolve: loopDemo,
  serializeDraft: serializeLoopDraft,
  Scene: FlowchartScene,
  Panel: LoopPanel,
  camera: { position: [1.3, 3.2, 12.8], target: [1.3, 1.9, 0] },
};

export default module;
