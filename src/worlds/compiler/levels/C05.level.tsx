import type { TimedAction } from '../../../platform/contracts.ts';
import { PressScene } from '../scenes/printshop/PressScene.tsx';
import { PRESS_CAMERAS, PRESS_KEEPSAKES, PRESS_SETS, stationX } from '../scenes/printshop/layout.ts';
import { compileMiniC } from '../engine/pipeline.ts';
import { traceCalls } from '../scenes/framePlan.ts';
import { getCompilerLevel } from './compilerLevels.ts';
import { createCompilerLevel } from './compilerModule.tsx';
import { editActions, findNode, inputsFor, type CompilerAction } from './compilerRuntime.ts';

const X = stationX(1);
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
  const run = traceCalls(compileMiniC(fix.final), inputsFor(spec, CASE_FIVE));
  const deepest = run.moments.find((m) => m.frames.length > run.depth)!.at;
  return [
    { action: { type: 'edit', source: start }, delayMs: 300, caption: '从起始代码开始：n <= 1 时直接给出 1，已经写好；往下的一步还是占位。' },
    { action: { type: 'selectInputs', index: CASE_FIVE }, delayMs: 300, caption: '用 n = 5 演示，5! = 120。' },
    ...fix.actions,
    { action: { type: 'compile' }, delayMs: 1000, caption: '编译：fact 的函数体里出现了一次对自己的调用。' },
    { action: { type: 'select', selection: { kind: 'node', nodeId: call.nodeId } }, delayMs: 3000, caption: '递归调用和普通调用生成的指令一样：先算 n − 1 压栈，再 CALL fact。' },
    { action: { type: 'guess', value: run.depth }, delayMs: 2400, caption: '先猜：从 fact(5) 开始，最多会叠几层？' },
    { action: { type: 'step', count: deepest }, delayMs: 2000, caption: '每调用一次，就在上面再叠一张工作台。下面的都在等，算式里空着一格。' },
    { action: { type: 'run' }, delayMs: 5200, caption: '叠到 fact(1) 不用再问了，直接给 1。答案一层层往下递，台子一张张收走。' },
    { action: { type: 'select', selection: null }, delayMs: 5600, caption: '最后印出 120。最多叠了 5 层，每层都记着自己的 n。' },
  ];
}

export default createCompilerLevel({
  id: 'C05',
  brief: {
    goal: '补全递归函数 fact(n)，输出 n 的阶乘。',
    steps: ['从桌上挑一条算式放到 return 那一行', '先猜最多叠几层，再摇曲柄，看工作台一张张叠上去、又一张张收走', '换成 n * fact(n) 试试，看没有尽头的递归会怎样'],
    hints: [
      '阶乘可以用更小的阶乘来表示：5! = 5 × 4!。基本情况已经写好了：n ≤ 1 时直接给 1。',
      '递归那一行要返回 n 乘以 fact(n − 1) 的结果。',
      '把 return n; 改成 return n * fact(n - 1);',
    ],
    contrast: {
      course: '课件用阶乘说明递归：问题和规模更小的同类问题联系起来，并有一个基本情况（课件叫基本项）让递归停下。课件停在 n = 0，这里停在 n ≤ 1，算出来一样。',
      here: '在 CPU 上，每次递归调用都会在栈上压一个新帧，保存自己的参数和返回地址；返回时按后进先出的顺序拆掉。',
    },
    takeaway: '递归不是魔法：每一层未完成的计算都暂存在栈上，等下一层返回后再接着算。',
  },
  autoSolve: demo,
  intro: [
    { position: [X + 1.2, 7.6, 8], target: [X + 1.9, 7.0, -0.4], durationMs: 2400, caption: 'fact(n) 要算 1 到 n 的连乘。n 是 1 的时候，答案现成。' },
    { position: [X - 1.4, 4.4, 9], target: [X - 1.6, 3.2, 0.8], durationMs: 2600, caption: '函数每叫一次自己，这里就多一张工作台。下面的要等上面的算完。' },
  ],
  room: { Scene: PressScene, stageKey: 'press-room', set: PRESS_SETS[1], camera: PRESS_CAMERAS[1], keepsakes: PRESS_KEEPSAKES },
});
