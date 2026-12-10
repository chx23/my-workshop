import type { TimedAction } from '../../../platform/contracts.ts';
import { getCompilerLevel } from './compilerLevels.ts';
import { createCompilerLevel } from './compilerModule.tsx';
import { editActions, findNode, type CompilerAction } from './compilerRuntime.ts';

const spec = getCompilerLevel('C02');

function demo(): TimedAction<CompilerAction>[] {
  const start = spec.starterSource;
  const fix = editActions(start, [
    {
      find: '  // 在此处补充 while (b != 0) 辗转相除循环',
      replace: '  while (b != 0) {\n    int t = a % b;\n    a = b;\n    b = t;\n  }',
      caption: '补上辗转相除：只要 b 不为 0，就用 (b, a % b) 替换 (a, b)。',
    },
  ]);
  const firstIf = findNode(start, (n) => n.kind === 'IfStmt');
  const loop = findNode(fix.final, (n) => n.kind === 'WhileStmt');
  const cond = loop.kind === 'WhileStmt' ? loop.condition.nodeId : loop.nodeId;
  return [
    { action: { type: 'edit', source: start }, delayMs: 300, caption: '从起始代码开始：负数已经被 if 翻成了正数，只差求最大公约数的循环。' },
    { action: { type: 'selectInputs', index: 0 }, delayMs: 300, caption: '输入 48 和 18，答案应该是 6。' },
    { action: { type: 'compile' }, delayMs: 900, caption: '先编译一次，看 if 被翻译成什么。' },
    { action: { type: 'select', selection: { kind: 'node', nodeId: firstIf.nodeId } }, delayMs: 4400, caption: 'if 没有专门的指令：先 CMP 比较，条件不成立就 JZ 跳过大括号里的代码。' },
    ...fix.actions,
    { action: { type: 'compile' }, delayMs: 1000, caption: '重新编译，while 也长进了语法树。' },
    { action: { type: 'select', selection: { kind: 'node', nodeId: loop.nodeId } }, delayMs: 4400, caption: 'while 变成一个环：顶上判断条件，不满足就跳出去；底部 JMP 跳回顶上再判断一次。' },
    { action: { type: 'select', selection: { kind: 'node', nodeId: cond } }, delayMs: 2600, caption: '条件 b != 0 生成比较指令，比较结果决定跳不跳。' },
    { action: { type: 'step', count: 40 }, delayMs: 2400, caption: '单步走进循环：绿色的节点和指令就是 CPU 此刻在执行的地方。' },
    { action: { type: 'run' }, delayMs: 2200, caption: '一口气跑完：48 和 18 的最大公约数是 6。' },
  ];
}

export default createCompilerLevel({
  id: 'C02',
  brief: {
    goal: '补上 while 循环，用辗转相除法输出两个整数的最大公约数。',
    steps: ['编译起始代码，点语法树里的 if，看它生成的 CMP 和跳转', '在注释处写 while (b != 0) 循环', '单步运行，看 CPU 怎样在循环顶部和底部之间来回跳'],
    hints: [
      '循环要做的事：只要 b 还不是 0，就把 (a, b) 换成 (b, a 除以 b 的余数)。最后 a 就是答案。',
      '交换时需要一个临时变量：先存下 a % b，再让 a = b，最后 b = 临时变量。',
      '在注释那一行写：while (b != 0) { int t = a % b; a = b; b = t; }',
    ],
    contrast: {
      course: '课本用 while 和 if 描述算法的控制结构，只关心“满足条件时做什么”。',
      here: 'CPU 只有比较和跳转。编译器替你生成标签、CMP 和 JZ / JMP，把大括号变成一张跳转图。',
    },
    takeaway: '结构化的 if 和 while 是编译器送的礼物：硬件上只有“比较，然后跳或不跳”。',
  },
  autoSolve: demo,
  scene: { focusPattern: ['while (b', 'if (a'] },
});
