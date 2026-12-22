import type { TimedAction } from '../../../platform/contracts.ts';
import { TrackScene } from '../scenes/printshop/TrackScene.tsx';
import { TRACK_CAMERAS, TRACK_KEEPSAKES, TRACK_SETS } from '../scenes/printshop/layout.ts';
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
    { action: { type: 'select', selection: { kind: 'node', nodeId: firstIf.nodeId } }, delayMs: 2600, caption: 'if 没有专门的指令：先 CMP 比较，条件不成立就 JZ，从红色岔道绕过大括号里的代码。' },
    ...fix.actions,
    { action: { type: 'compile' }, delayMs: 900, caption: '重新编译，轨道上多了一个环。' },
    { action: { type: 'select', selection: { kind: 'node', nodeId: loop.nodeId } }, delayMs: 2600, caption: 'while 是一个环：顶上判断条件，不成立就从右边出去；走到底，JMP 把车从左边送回顶上。' },
    { action: { type: 'guess', value: 2 }, delayMs: 3200, caption: '先猜一猜：48 和 18，车要在环里转几圈？' },
    { action: { type: 'step', count: 40 }, delayMs: 1800, caption: '车沿着真实的执行顺序走。a 和 b 都不是负数，所以两次都走岔道绕开。' },
    { action: { type: 'run' }, delayMs: 4200, caption: '接着跑完：每转一圈，b 就变小一些，变成 0 时从右边离开。' },
    { action: { type: 'select', selection: { kind: 'node', nodeId: cond } }, delayMs: 6200, caption: '一共转了 3 圈，印出 6。决定往哪边走的，就是这条比较。' },
  ];
}

export default createCompilerLevel({
  id: 'C02',
  brief: {
    goal: '补上 while 循环，用辗转相除法输出两个整数的最大公约数。',
    steps: ['摇曲柄，看小车在 if 下面的道岔往哪边走', '把 while (b != 0) 放到 out(a) 上面，再把三条语句放进环里', '先猜要转几圈，再跑到底；次序放错会怎样，也可以试试'],
    hints: [
      '循环要做的事：只要 b 还不是 0，就把 (a, b) 换成 (b, a 除以 b 的余数)。最后 a 就是答案。',
      '交换时需要一个临时变量：先存下 a % b，再让 a = b，最后 b = 临时变量。',
      '在注释那一行写：while (b != 0) { int t = a % b; a = b; b = t; }',
    ],
    contrast: {
      course: '课件用 while 和 if 描述算法的控制结构，只关心“满足条件时做什么”。',
      here: 'CPU 只有比较和跳转。编译器替你生成标签、CMP 和 JZ / JMP，把大括号变成一张跳转图。',
    },
    takeaway: '结构化的 if 和 while 是编译器送的礼物：硬件上只有“比较，然后跳或不跳”。',
  },
  autoSolve: demo,
  intro: [
    { position: [-0.6, 7.2, 8.6], target: [-0.4, 6.2, -0.4], durationMs: 2400, caption: '一段程序就是一条轨道。小车从上往下走，一次走一条语句。' },
    { position: [0.6, 6.6, 8.2], target: [0.4, 5.4, -0.2], durationMs: 2600, caption: 'if 下面有道岔。条件成立就直走，不成立就从红色岔道绕过去。' },
    { position: [-0.6, 4.2, 9], target: [-0.6, 0.8, 3], durationMs: 2200, caption: '桌上是还没排进去的铅字。放进轨道，程序就跟着变。' },
  ],
  room: { Scene: TrackScene, stageKey: 'machine-room', set: TRACK_SETS[0], camera: TRACK_CAMERAS[0], keepsakes: TRACK_KEEPSAKES },
});
