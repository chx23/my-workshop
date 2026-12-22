import type { TimedAction } from '../../../platform/contracts.ts';
import { getCompilerLevel } from './compilerLevels.ts';
import { ComposingScene } from '../scenes/printshop/ComposingScene.tsx';
import { COMPOSING_CAMERAS, COMPOSING_KEEPSAKES, COMPOSING_SETS } from '../scenes/printshop/layout.ts';
import { createCompilerLevel } from './compilerModule.tsx';
import { compileMiniC } from '../engine/pipeline.ts';
import { editActions, findNode, inputsFor, type CompilerAction } from './compilerRuntime.ts';
import { guessValues } from './execution.ts';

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
  const compiled = compileMiniC(start);
  const guess = guessValues(start, compiled, inputsFor(spec, 0), findNode(start, (n) => n.kind === 'VarDeclStmt' && n.name === 'r2'))!;
  const mod = findNode(fix.final, (n) => n.kind === 'BinaryExpr' && n.op === '%');
  return [
    { action: { type: 'edit', source: start }, delayMs: 300, caption: '从起始代码开始：r1 和 r2 现在是同一个表达式。' },
    { action: { type: 'selectInputs', index: 0 }, delayMs: 300, caption: '输入用 a = 7, b = 3, c = 4。' },
    { action: { type: 'compile' }, delayMs: 900, caption: '编译：源码先被切成单词，再拼成语法树，最后翻译成汇编。' },
    { action: { type: 'select', selection: { kind: 'node', nodeId: r2Init(start) } }, delayMs: 4200, caption: '看 r2 这棵树：加号在顶上，乘号在下面，所以先算 b * c，再加 a。' },
    { action: { type: 'guess', value: guess.hasty }, delayMs: 2600, caption: `先猜一下 r2。从左往右算，会以为是 ${guess.hasty}。` },
    { action: { type: 'run' }, delayMs: 1800, caption: `推过滚筒，印出来的是 ${guess.truth}：树说了乘号先算。` },
    { ...fix.actions[0], delayMs: 3000 },
    ...fix.actions.slice(1),
    { action: { type: 'compile' }, delayMs: 1000, caption: '重新编译：括号让 a + b 沉到了树的最底层，变成最先算的部分。' },
    { action: { type: 'select', selection: { kind: 'node', nodeId: r2Init(fix.final) } }, delayMs: 4600, caption: '树根换成了减号：左边是 (a + b) * c，右边是 a % 3，两边都算完才相减。' },
    { action: { type: 'select', selection: { kind: 'node', nodeId: mod.nodeId } }, delayMs: 2800, caption: '% 没有对应的单条指令，编译器用 DIV、MUL、SUB 三条拼出余数。' },
    { action: { type: 'run' }, delayMs: 2600, caption: '再推一次滚筒：7 + 3 × 4 = 19，(7 + 3) × 4 − 7 % 3 = 39。' },
  ];
}

export default createCompilerLevel({
  id: 'C01',
  brief: {
    goal: '改写第二个表达式，让程序依次输出 a + b * c 和 (a + b) * c - a % 3。',
    steps: ['先猜 r2 会印出几，再把滚筒推过去，看它印出什么', '从铅字盘里取括号和运算符插进字行，把 r2 改成 (a + b) * c - a % 3，看树当场换形', '点一个字、一个词、一块树或一条指令，看它在别处变成了什么'],
    hints: [
      '起始代码里 r1 和 r2 写的是同一个表达式，问题只在 r2 那一行。',
      '乘除模比加减先算；想让加法先算，就用括号把它包起来。取余数用 %。',
      '把 r2 那一行改成：int r2 = (a + b) * c - a % 3;',
    ],
    contrast: {
      course: '课件用 Expression / Term / Factor 三层规则描述表达式，并说明一个句子只能对应一棵语法树（课件叫语法分析树）。',
      here: 'Mini-C 的优先级规则分了十层，你可以看到真实编译器生成的树，以及树上每个节点各自生成了哪几条 CS-RISC-16 指令。',
    },
    takeaway: '运算顺序不是靠猜的：文法决定了树的形状，每个运算都要等它下面的先算完，代码生成就是按这个次序把树翻译成指令。',
  },
  autoSolve: demo,
  intro: [
    { position: [-0.4, 5.2, 8], target: [-0.4, 1.9, 2.2], durationMs: 2400, caption: '一行公式先是一排单个的字。挨在一起的字扎成一个词。' },
    { position: [1.2, 6.4, 9.4], target: [1.2, 5.3, 0], durationMs: 2400, caption: '词挂上架子，长成一棵树。每个运算都要等它下面的先算完。' },
    { position: [-2.2, 6.4, 8], target: [-2.8, 5.3, 0], durationMs: 2400, caption: '树从下往上拆成一条条指令，每条指令再冲成一块铜片。' },
    { position: [-1.6, 4.6, 9], target: [-1.8, 0.9, 3.6], durationMs: 2200, caption: '滚筒推过去，程序就在 CPU 上跑一遍，印出结果。' },
  ],
  room: { Scene: ComposingScene, stageKey: 'composing-room', set: COMPOSING_SETS[0], camera: COMPOSING_CAMERAS[0], keepsakes: COMPOSING_KEEPSAKES },
});
