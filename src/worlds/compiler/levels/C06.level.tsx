import type { TimedAction } from '../../../platform/contracts.ts';
import { PressScene } from '../scenes/printshop/PressScene.tsx';
import { PRESS_CAMERAS, PRESS_CLOSING, PRESS_KEEPSAKES, PRESS_SETS, stationX } from '../scenes/printshop/layout.ts';
import { compileMiniC } from '../engine/pipeline.ts';
import { tracePixels } from '../scenes/pressPlan.ts';
import { getCompilerLevel } from './compilerLevels.ts';
import { createCompilerLevel } from './compilerModule.tsx';
import { editActions, findNode, type CompilerAction, type CompilerState } from './compilerRuntime.ts';
import { pictureRelic } from './relics.ts';

const X = stationX(2);
const spec = getCompilerLevel('C06');

function demo(): TimedAction<CompilerAction>[] {
  const start = spec.starterSource;
  const fix = editActions(
    start,
    [
      {
        find: '    pixel(i, 0, 3); // 目前只画了顶边，请补全其余三条边、双对角线与中心核',
        replace: '    pixel(i, 0, 3);\n    pixel(i, 15, 3);\n    pixel(0, i, 3);\n    pixel(15, i, 3);',
        caption: '同一个循环里把四条边一起画：i 从 0 走到 15，上下左右各点一个绿色像素。',
      },
      {
        find: '    i = i + 1;',
        replace: '    if (i > 0 && i < 15) {\n      pixel(i, i, 5);\n      pixel(15 - i, i, 5);\n    }\n    i = i + 1;',
        caption: '两条对角线用金色：(i, i) 和 (15 − i, i)，避开已经画好的边框。',
      },
      {
        find: '  return 0;',
        replace: '  pixel(7, 7, 4);\n  pixel(8, 7, 4);\n  pixel(7, 8, 4);\n  pixel(8, 8, 4);\n  return 0;',
        caption: '循环结束后，用 4 个蓝色像素盖住中心交叉处。',
      },
    ],
    480,
  );
  const call = findNode(fix.final, (n) => n.kind === 'CallExpr' && n.callee === 'pixel');
  const { strokes } = tracePixels(compileMiniC(fix.final));
  const third = strokes[Math.floor(strokes.length / 3)].at;
  return [
    { action: { type: 'edit', source: start }, delayMs: 300, caption: '从起始代码开始：循环里只画了顶边。' },
    ...fix.actions,
    { action: { type: 'compile' }, delayMs: 1000, caption: '编译：每个 pixel 调用都要变成一次写显存。' },
    { action: { type: 'select', selection: { kind: 'node', nodeId: call.nodeId } }, delayMs: 3200, caption: 'pixel(x, y, c) 被展开成地址计算：0xF00 + y × 16 + x，再用一条 STR 把色号写进去。' },
    { action: { type: 'guess', value: strokes.length }, delayMs: 2600, caption: '猜猜一共要印几下？有几格会被印两次。' },
    { action: { type: 'step', count: third }, delayMs: 1600, caption: '印头跟着循环走：每转一圈，四条边各印一格，对角线再印两格。' },
    { action: { type: 'run' }, delayMs: 3200, caption: '接着跑完：中心的 4 格最后盖上去，图案和底版上的浅印一致。' },
    { action: { type: 'select', selection: { kind: 'pixel', index: 7 * 16 + 7 } }, delayMs: 5200, caption: '点一格，就能查到它是哪一行源码、哪条 STR 印上去的。' },
  ];
}

export default createCompilerLevel({
  id: 'C06',
  brief: {
    goal: '用循环和 pixel 画出目标徽章：绿色边框、金色对角线和蓝色中心。',
    steps: ['从桌上取三条边和两条对角线，放进循环', '中心四点放在循环后面；放进循环里会怎样，也可以试试', '跑到底，再点纸上任意一格，查它是哪一行源码印的'],
    hints: [
      '一个从 0 到 15 的循环就能同时画四条边：每圈分别画上、下、左、右各一个像素。',
      '对角线上的点满足 x == y 或 x + y == 15；中心是 (7,7)、(8,7)、(7,8)、(8,8) 四个点，色号 4。',
      '循环里写 pixel(i, 15, 3); pixel(0, i, 3); pixel(15, i, 3); 和 if (i > 0 && i < 15) { pixel(i, i, 5); pixel(15 - i, i, 5); }，循环后画 4 个 pixel(…, 4)。',
    ],
    contrast: {
      course: '课件第 2 章把外设看成内存里的特殊地址，CPU 用普通的存取指令和它们打交道。',
      here: 'pixel 只是 Mini-C 的一层包装：编译器算出显存地址，生成一条普通的 STR，屏幕就亮了。',
    },
    takeaway: '从一行 C 到屏幕上的一个点，中间是词法、语法、代码生成、汇编和一次写内存，没有任何魔法。',
  },
  autoSolve: demo,
  intro: [
    { position: [X - 0.8, 6.4, 9.2], target: [X - 1.2, 5.3, -0.2], durationMs: 2600, caption: '纸上刻着浅浅的底版。程序每写一次显存，印头就印下一格。' },
    { position: [X - 1.6, 3.4, 7.6], target: [X - 2.4, 2.2, 0.6], durationMs: 2400, caption: '左下角是上一世界用汇编一条条写出来的画。这一次交给循环和函数。' },
  ],
  room: { Scene: PressScene, stageKey: 'press-room', set: PRESS_SETS[2], camera: PRESS_CAMERAS[2], keepsakes: PRESS_KEEPSAKES, closing: PRESS_CLOSING, relic: (acts) => pictureRelic(acts[2] as CompilerState | undefined) },
});
