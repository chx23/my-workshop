import type { LevelModule } from '../../../platform/contracts.ts';
import { HallScene } from '../scenes/hall/HallScene.tsx';
import { HALL_CAMERAS, HALL_KEEPSAKES, HALL_SETS } from '../scenes/hall/layout.ts';
import { LoopPanel } from '../ui/LoopPanel.tsx';
import { createLoopState, gradeLoop, loopDemo, reduceLoop, serializeLoopDraft, type LoopAction, type LoopState } from './loopRuntime.ts';

const module: LevelModule<LoopState, LoopAction> = {
  id: 'A01',
  brief: {
    goal: '一张张翻卡片，要写成一步步说得清的步骤。猜四段循环各翻几张，再推小车沿轨道走一遍。',
    steps: ['读左边那块板上的步骤，在桌上按下你猜的次数，盖章', '推小车：它每到菱形牌就判断一次，每过压牌机就翻一张', '盖章以后拨牌子上的数字，试试怎样让小车停不下来'],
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
  stageKey: 'archive-hall',
  set: HALL_SETS[0],
  keepsakes: HALL_KEEPSAKES,
  Scene: HallScene,
  Panel: LoopPanel,
  camera: HALL_CAMERAS[0],
};

export default module;
