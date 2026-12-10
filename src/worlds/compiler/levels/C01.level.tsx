import type { TimedAction } from '../../../platform/contracts.ts';
import { getCompilerLevel } from './compilerLevels.ts';
import { PIPELINE_INTRO, createCompilerLevel } from './compilerModule.tsx';
import { editActions, findNode, type CompilerAction } from './compilerRuntime.ts';

const spec = getCompilerLevel('C01');

function r2Init(source: string): string {
  const decl = findNode(source, (n) => n.kind === 'VarDeclStmt' && n.name === 'r2');
  return decl.kind === 'VarDeclStmt' && decl.init ? decl.init.nodeId : decl.nodeId;
}

function demo(): TimedAction<CompilerAction>[] {
  const start = spec.starterSource;
  const fix = editActions(start, [
    {
      find: 'int r2 = a + b * c; // 请修改为 (a + b) * c - a % 3',
      replace: 'int r2 = (a + b) * c - a % 3;',
      caption: '把第二个表达式改成 (a + b) * c - a % 3：括号把 a + b 包成一个整体。',
    },
  ]);
  const mod = findNode(fix.final, (n) => n.kind === 'BinaryExpr' && n.op === '%');
  return [
    { action: { type: 'edit', source: start }, delayMs: 300, caption: '从起始代码开始：r1 和 r2 现在是同一个表达式。' },
    { action: { type: 'selectInputs', index: 0 }, delayMs: 300, caption: '输入用 a = 7, b = 3, c = 4。' },
    { action: { type: 'compile' }, delayMs: 900, caption: '编译：源码先被切成单词，再拼成语法树，最后翻译成汇编。' },
    { action: { type: 'select', selection: { kind: 'node', nodeId: r2Init(start) } }, delayMs: 4600, caption: '看 r2 这棵树：加号在顶上，乘号在下面，所以先算 b * c，再加 a。' },
    ...fix.actions,
    { action: { type: 'compile' }, delayMs: 1000, caption: '重新编译：括号让 a + b 沉到了树的最底层，变成最先算的部分。' },
    { action: { type: 'select', selection: { kind: 'node', nodeId: r2Init(fix.final) } }, delayMs: 4600, caption: '树根换成了减号：左边是 (a + b) * c，右边是 a % 3，两边都算完才相减。' },
    { action: { type: 'select', selection: { kind: 'node', nodeId: mod.nodeId } }, delayMs: 2800, caption: '% 没有对应的单条指令，编译器用 DIV、MUL、SUB 三条拼出余数。' },
    { action: { type: 'run' }, delayMs: 2600, caption: '在真实 CPU 上跑：7 + 3 × 4 = 19，(7 + 3) × 4 − 7 % 3 = 39。' },
  ];
}

export default createCompilerLevel({
  id: 'C01',
  brief: {
    goal: '改写第二个表达式，让程序依次输出 a + b * c 和 (a + b) * c - a % 3。',
    steps: ['点「编译」，在三维舞台上看 r2 这一行长成的语法树', '把 r2 改成 (a + b) * c - a % 3，再编译一次，对比树的形状', '点树上的节点或汇编行，看源码、单词和指令一起亮起'],
    hints: [
      '起始代码里 r1 和 r2 写的是同一个表达式，问题只在 r2 那一行。',
      '乘除模比加减先算；想让加法先算，就用括号把它包起来。取余数用 %。',
      '把 r2 那一行改成：int r2 = (a + b) * c - a % 3;',
    ],
    contrast: {
      course: '课本用 Expression / Term / Factor 三层规则描述表达式，并说明一个句子只能对应一棵语法分析树。',
      here: 'Mini-C 的优先级规则分了十层，你可以看到真实编译器生成的树，以及树上每个节点各自生成了哪几条 CS-RISC-16 指令。',
    },
    takeaway: '运算顺序不是靠猜的：文法决定了树的形状，树越深的部分越先算，代码生成就是按这个顺序把树翻译成指令。',
  },
  autoSolve: demo,
  scene: { focusPattern: 'int r2' },
  intro: PIPELINE_INTRO,
});
