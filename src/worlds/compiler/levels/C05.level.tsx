import type { TimedAction } from '../../../platform/contracts.ts';
import { getCompilerLevel } from './compilerLevels.ts';
import { createCompilerLevel } from './compilerModule.tsx';
import { editActions, findNode, inputsFor, instructionsUntil, type CompilerAction } from './compilerRuntime.ts';

const spec = getCompilerLevel('C05');
const CASE_FIVE = 2;

function demo(): TimedAction<CompilerAction>[] {
  const start = spec.starterSource;
  const fix = editActions(start, [
    {
      find: '  // 请改为递归表达式：return n * fact(n - 1);\n  return n;',
      replace: '  return n * fact(n - 1);',
      caption: '把 return n 换成 return n * fact(n - 1)：n! 等于 n 乘以 (n − 1)!。',
    },
  ]);
  const call = findNode(fix.final, (n) => n.kind === 'CallExpr' && n.callee === 'fact');
  const deepest = instructionsUntil(fix.final, inputsFor(spec, CASE_FIVE), (m) => m.callFrames.length >= 6) ?? 60;
  return [
    { action: { type: 'edit', source: start }, delayMs: 300, caption: '从起始代码开始：基准情况 n <= 1 已经写好，递归那一步还是占位。' },
    { action: { type: 'selectInputs', index: CASE_FIVE }, delayMs: 300, caption: '用 n = 5 演示，5! = 120。' },
    ...fix.actions,
    { action: { type: 'compile' }, delayMs: 1000, caption: '编译：fact 的函数体里出现了一次对自己的调用。' },
    { action: { type: 'select', selection: { kind: 'node', nodeId: call.nodeId } }, delayMs: 4400, caption: '递归调用和普通调用生成的指令一样：先算 n − 1 压栈，再 CALL fact。' },
    { action: { type: 'step', count: Math.floor(deepest / 2) }, delayMs: 2600, caption: '单步运行：每进入一层 fact，调用栈就长高一格。' },
    { action: { type: 'step', count: deepest - Math.floor(deepest / 2) }, delayMs: 2400, caption: '到 fact(1) 时栈最高：main 加 5 层 fact，每层都有自己的 n。' },
    { action: { type: 'step', count: 30 }, delayMs: 2800, caption: '碰到基准情况开始返回：每一层拿下一层的结果乘上自己的 n，栈一层层落下。' },
    { action: { type: 'run' }, delayMs: 2400, caption: '跑完：输出 120，栈回到只剩 main 之前的样子。' },
  ];
}

export default createCompilerLevel({
  id: 'C05',
  brief: {
    goal: '补全递归函数 fact(n)，输出 n 的阶乘。',
    steps: ['把占位的 return n 改成递归表达式', '编译后点函数体里的 fact 调用，看它生成的 CALL', '单步运行，看调用栈怎样长高又落下'],
    hints: [
      '阶乘可以用更小的阶乘来表示：5! = 5 × 4!。基准情况已经写好了。',
      '递归那一行要返回 n 乘以 fact(n − 1) 的结果。',
      '把 return n; 改成 return n * fact(n - 1);',
    ],
    contrast: {
      course: '课本用阶乘说明递归：问题和规模更小的同类问题联系起来，并有一个基本情况让递归停下。',
      here: '在 CPU 上，每次递归调用都会在栈上压一个新帧，保存自己的参数和返回地址；返回时按后进先出的顺序拆掉。',
    },
    takeaway: '递归不是魔法：每一层未完成的计算都暂存在栈上，等下一层返回后再接着算。',
  },
  autoSolve: demo,
  scene: { focusPattern: '  return n', frames: true },
});
