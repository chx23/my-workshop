import type { TimedAction } from '../../../platform/contracts.ts';
import { getCompilerLevel } from './compilerLevels.ts';
import { createCompilerLevel } from './compilerModule.tsx';
import { editActions, findNode, type CompilerAction } from './compilerRuntime.ts';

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
  return [
    { action: { type: 'edit', source: start }, delayMs: 300, caption: '从起始代码开始：循环里只画了顶边。' },
    ...fix.actions,
    { action: { type: 'compile' }, delayMs: 1000, caption: '编译：每个 pixel 调用都要变成一次写显存。' },
    { action: { type: 'select', selection: { kind: 'node', nodeId: call.nodeId } }, delayMs: 4400, caption: 'pixel(x, y, c) 被展开成地址计算：0xF00 + y × 16 + x，再用一条 STR 把色号写进去。' },
    { action: { type: 'step', count: 400 }, delayMs: 2600, caption: '运行一段：左上角的显存跟着循环一圈圈亮起来。' },
    { action: { type: 'step', count: 900 }, delayMs: 1800, caption: '边框和对角线越画越长。' },
    { action: { type: 'run' }, delayMs: 1800, caption: '跑完：中心的 4 个蓝色像素最后写入，图案和目标一致。' },
  ];
}

export default createCompilerLevel({
  id: 'C06',
  brief: {
    goal: '用循环和 pixel 画出目标徽章：绿色边框、金色对角线和蓝色中心。',
    steps: ['在循环里补上另外三条边', '再补两条对角线，避开边框', '循环结束后画中心 2×2 的蓝色方块，运行看屏幕'],
    hints: [
      '一个从 0 到 15 的循环就能同时画四条边：每圈分别画上、下、左、右各一个像素。',
      '对角线上的点满足 x == y 或 x + y == 15；中心是 (7,7)、(8,7)、(7,8)、(8,8) 四个点，色号 4。',
      '循环里写 pixel(i, 15, 3); pixel(0, i, 3); pixel(15, i, 3); 和 if (i > 0 && i < 15) { pixel(i, i, 5); pixel(15 - i, i, 5); }，循环后画 4 个 pixel(…, 4)。',
    ],
    contrast: {
      course: '课本第 2 章把外设看成内存里的特殊地址，CPU 用普通的存取指令和它们打交道。',
      here: 'pixel 只是 Mini-C 的一层包装：编译器算出显存地址，生成一条普通的 STR，屏幕就亮了。',
    },
    takeaway: '从一行 C 到屏幕上的一个点，中间是词法、语法、代码生成、汇编和一次写内存，没有任何魔法。',
  },
  autoSolve: demo,
  scene: { focusPattern: 'pixel(i, 0', screen: true },
});
