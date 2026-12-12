import type { TimedAction } from '../../../platform/contracts.ts';
import { getRiscLevel } from './riscLevels.ts';
import { createRiscLevel } from './riscModule.tsx';
import { lineOf, stepScript, type RiscAction } from './riscRuntime.ts';

const spec = getRiscLevel('R06');
const TODO = '  ; TODO: 计算行首 0xF00 + (y << 4)，写入 (y, y) 与 (15 - y, y) 两处像素\n';
const ROW = '  SHL R6, R2, 4       ; y × 16\n  ADD R6, R6, R4      ; 行首地址 0xF00 + y × 16\n';
const MAIN = '  ADD R0, R6, R2      ; 主对角线 (y, y)\n  STR R1, [R0 + 0]\n';
const ANTI = '  SUB R0, R5, R2      ; x = 15 − y\n  ADD R0, R6, R0      ; 副对角线 (15 − y, y)\n  STR R1, [R0 + 0]\n';
const S1 = spec.starterSource.replace(TODO, ROW + TODO);
const S2 = S1.replace(TODO, MAIN + TODO);
const SOLVED = S2.replace(TODO, ANTI);
const NEXT_ROW = lineOf(SOLVED, 'ADD R2, R2, R7');

function demo(): TimedAction<RiscAction>[] {
  return [
    { action: { type: 'edit', source: spec.starterSource }, delayMs: 300, caption: '起始代码：读入颜色 c，y 从 0 数到 15，但循环里什么也没画。' },
    { action: { type: 'selectInputs', index: 0 }, delayMs: 400, caption: '用颜色 3 演示。' },
    { action: { type: 'edit', source: S1 }, delayMs: 1500, caption: '第 y 行的行首地址是 0xF00 + y × 16，左移 4 位就是乘 16。' },
    { action: { type: 'edit', source: S2 }, delayMs: 1500, caption: '主对角线上 x = y：行首加 y，用 STR 把颜色写进去。' },
    { action: { type: 'edit', source: SOLVED }, delayMs: 1500, caption: '副对角线上 x = 15 − y：再写一个点。' },
    ...stepScript(8, '初始化：颜色、y、边界、显存基址。', 1200, 400),
    ...stepScript(6, '第 0 行：算出行首 0xF00，往 0xF00 写颜色，左上角亮了。', 1200, 650),
    ...stepScript(3, '再往 0xF0F 写一次，右上角也亮了。写显存和写内存是同一条指令。', 1200, 650),
    { action: { type: 'toggleBreakpoint', line: NEXT_ROW }, delayMs: 1200, caption: '在 y 加 1 的地方打断点，一行一行看。' },
    { action: { type: 'run' }, delayMs: 1100, caption: '第 1 行。' },
    { action: { type: 'run' }, delayMs: 1000, caption: '第 2 行：X 的两条腿往中间收。' },
    { action: { type: 'run' }, delayMs: 1000, caption: '第 3 行。' },
    { action: { type: 'toggleBreakpoint', line: NEXT_ROW }, delayMs: 1000, caption: '取消断点。' },
    { action: { type: 'run' }, delayMs: 900, caption: '剩下 12 行一口气画完：一个完整的 X，共 32 个像素。' },
  ];
}

export default createRiscLevel({
  id: 'R06',
  brief: {
    goal: '往 0xF00 起的显存写入颜色，在 16×16 屏幕上画出一个完整的 X。',
    steps: ['算出第 y 行的行首地址 0xF00 + y × 16', '写主对角线上的点 (y, y)', '写副对角线上的点 (15 − y, y)'],
    hints: [
      '屏幕上的像素 (x, y) 就是地址 0xF00 + y × 16 + x 这个内存格子。每一行要写两个点。',
      'SHL R6, R2, 4 算出 y × 16，再加上 R4（0xF00）就是行首；行首加 x 得到像素地址，STR R1, [R0 + 0] 写入颜色。',
      '主对角线：ADD R0, R6, R2 / STR R1, [R0 + 0]；副对角线：SUB R0, R5, R2 / ADD R0, R6, R0 / STR R1, [R0 + 0]。',
    ],
    contrast: {
      course: '第 2 章课件第 65 页讲到内存映射 I/O：设备的端口占用一段内存地址，CPU 用普通的读写指令就能控制它。',
      here: '这一关的屏幕就是这样一段地址 0xF00–0xFFF，没有任何“画图指令”，只有 STR。',
    },
    takeaway: '显存就是一段内存：往地址里写数，屏幕上的点就亮了。',
  },
  autoSolve: demo,
  camera: { position: [1.2, 5.6, 0.6], target: [0.2, 1.9, -9.5] },
  intro: [
    { position: [0.3, 2.8, -5.2], target: [0.1, 2.4, -10.9], durationMs: 2600, caption: '这面 16×16 的灯墙就是屏幕，它背后是地址 0xF00 到 0xFFF 的 256 个内存格子。' },
    { position: [1.2, 5.6, 0.6], target: [0.2, 1.9, -9.5], durationMs: 2200, caption: 'CPU 往这些地址写一个数，对应的灯就亮成那种颜色。' },
  ],
});
