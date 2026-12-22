import type { LevelModule } from '../../../platform/contracts.ts';
import { PC_CAMERAS, PC_KEEPSAKES, PC_SET } from '../scenes/pc/layout.ts';
import { PcScene } from '../scenes/pc/PcScene.tsx';
import { O01Panel } from '../ui/O01Panel.tsx';
import { autoSolveO01, createO01State, gradeO01, reduceO01, serializeO01, type O01Action, type O01State } from './O01.runtime.ts';

const O01: LevelModule<O01State, O01Action> = {
  id: 'O01',
  layout: 'stage',
  brief: {
    goal: '让这台电脑开机：把内核从磁盘搬进空内存，再跳过去运行。',
    steps: ['猜第一条指令从哪里取，点那个部件', '在磁盘上划出内核占的扇区', '把「装到这」和「跳到这」两块牌子插到内核要求的地址旁', '按开机。装错了也开一次，看它停在哪里'],
    hints: [
      '内存（RAM）断电就清空，磁盘不能直接执行。总得有一块断电不丢、CPU 能直接取指的芯片。',
      '磁盘上绿色的四个扇区就是内核，要全部搬走。装到哪里、跳到哪里，看屏幕上内核写明的地址。',
      '选 ROM；起始扇区 2、扇区数 4、装入 0x100、跳转 0x100。',
    ],
    contrast: {
      course: '课件：开机时 CPU 自动执行 ROM 里的引导程序（bootstrap），由它把操作系统从磁盘装入主存。课件 p42 的图把 ROM 也画在主存里；断电清空的只是易失的那部分，也就是 RAM。',
      here: '这一关真的把内核的 CS-RISC 指令按扇区搬进内存，再让 CPU 世界的处理器从你设的地址开始执行：装错、少装、跳错，屏幕上都打不出 OS OK。',
    },
    takeaway: '开机 = ROM 里的引导程序把操作系统从磁盘搬进内存，再跳到它的第一条指令。',
  },
  createInitialState: createO01State,
  reduce: reduceO01,
  grade: gradeO01,
  autoSolve: autoSolveO01,
  serializeDraft: serializeO01,
  stageKey: 'open-pc',
  set: PC_SET,
  keepsakes: PC_KEEPSAKES,
  Scene: PcScene,
  Panel: O01Panel,
  camera: PC_CAMERAS[0],
  intro: [
    { position: [-6.4, 5.4, 6.6], target: [-3.6, 0.2, -2.4], durationMs: 2600, caption: '清早，一台拆开的旧电脑。三条内存全是黑的：断过电，里面什么都没有。' },
    { position: [4.4, 5.6, 5.6], target: [4.6, 0.6, -2.0], durationMs: 2600, caption: '操作系统躺在磁盘的四个扇区里。要让它跑起来，得有人把它搬进内存。' },
  ],
};

export default O01;
