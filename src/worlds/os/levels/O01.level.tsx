import type { LevelModule } from '../../../platform/contracts.ts';
import { BootScene } from '../scenes/BootScene.tsx';
import { O01Panel } from '../ui/O01Panel.tsx';
import { autoSolveO01, createO01State, gradeO01, reduceO01, serializeO01, type O01Action, type O01State } from './O01.runtime.ts';

const O01: LevelModule<O01State, O01Action> = {
  id: 'O01',
  layout: 'stage',
  brief: {
    goal: '让电脑开机：先找到 CPU 取第一条指令的地方，再设置引导程序把内核从磁盘搬进内存并跳过去运行。',
    steps: ['选出上电时第一条指令所在的存储器', '找到磁盘上的内核扇区，设置起始扇区和扇区数', '按内核的链接地址设置装入地址和跳转地址，按开机'],
    hints: [
      '内存（RAM）断电就清空，磁盘不能直接执行。总得有一块断电不丢、CPU 能直接取指的芯片。',
      '舞台右边磁盘上绿色的扇区就是内核，要全部搬走；装到哪里、跳到哪里，看内核文件头写的链接地址。',
      '选 ROM；起始扇区 2、扇区数 4、装入 0x100、跳转 0x100。',
    ],
    contrast: {
      course: '课件：开机时 CPU 自动执行 ROM 里的引导程序（bootstrap），由它把操作系统从磁盘装入主存。',
      here: '这一关真的把内核的 CS-RISC 指令按扇区搬进内存，再让 CPU 世界的处理器从你设的地址开始执行：装错、少装、跳错，屏幕上都打不出 OS OK。',
    },
    takeaway: '开机 = ROM 里的引导程序把操作系统从磁盘搬进内存，再跳到它的第一条指令。',
  },
  createInitialState: createO01State,
  reduce: reduceO01,
  grade: gradeO01,
  autoSolve: autoSolveO01,
  serializeDraft: serializeO01,
  Scene: BootScene,
  Panel: O01Panel,
  camera: { position: [2.3, 13.5, 11.5], target: [2.3, -2.4, -2.6] },
  intro: [
    { position: [-8, 3, 2.5], target: [-6, 0.3, -2], durationMs: 2600, caption: '左边是 ROM：断电也不会丢的一小块存储器，里面住着引导程序。' },
    { position: [7, 3.5, 3], target: [6.4, 0, -2.4], durationMs: 2600, caption: '右边是磁盘：操作系统平时就躺在这些扇区里。' },
  ],
};

export default O01;
