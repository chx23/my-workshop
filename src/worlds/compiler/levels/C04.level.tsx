import type { TimedAction } from '../../../platform/contracts.ts';
import { PressScene } from '../scenes/printshop/PressScene.tsx';
import { PRESS_CAMERAS, PRESS_KEEPSAKES, PRESS_SETS } from '../scenes/printshop/layout.ts';
import { compileMiniC } from '../engine/pipeline.ts';
import { printedEitherWay, traceCalls } from '../scenes/framePlan.ts';
import { getCompilerLevel } from './compilerLevels.ts';
import { createCompilerLevel } from './compilerModule.tsx';
import { editActions, findNode, inputsFor, type CompilerAction } from './compilerRuntime.ts';

const spec = getCompilerLevel('C04');

function demo(): TimedAction<CompilerAction>[] {
  const start = spec.starterSource;
  const fix = editActions(start, [
    { find: 'int swap(int x, int y)', replace: 'int swap(ref int x, ref int y)', caption: '形参前加 ref：swap 收到的不再是数值的副本，而是变量的地址。' },
    { find: 'int addTo(int target, int d)', replace: 'int addTo(ref int target, int d)', caption: 'addTo 要改的是 target，它也得是 ref；d 只读不改，保持传值。' },
    { find: '  swap(a, b);', replace: '  swap(&a, &b);', caption: '调用处用 &a、&b 把地址交出去。' },
    { find: '  addTo(a, delta);', replace: '  addTo(&a, delta);', caption: 'addTo 的第一个实参同样改成 &a。' },
  ]);
  const ref = findNode(fix.final, (n) => n.kind === 'Param' && n.byRef);
  const addr = findNode(fix.final, (n) => n.kind === 'UnaryExpr' && n.op === '&');
  const inputs = inputsFor(spec, 0);
  const intoSwap = traceCalls(compileMiniC(fix.final), inputs).moments.find((m) => m.kind === 'call')!.at;
  const ways = printedEitherWay(fix.final, compileMiniC(fix.final), inputs)!;
  return [
    { action: { type: 'edit', source: start }, delayMs: 300, caption: '从起始代码开始：swap 和 addTo 都是按值传参。' },
    { action: { type: 'selectInputs', index: 0 }, delayMs: 300, caption: '输入 a = 10，b = 25，delta = 5，正确结果应是 30 和 10。' },
    { action: { type: 'run' }, delayMs: 1200, caption: '先原样跑一遍：a 和 b 各复印一份送进 swap。' },
    { action: { type: 'compile' }, delayMs: 7600, caption: '印出来还是 10 和 25：swap 只改了两张复印件，用完就扔了。' },
    ...fix.actions,
    { action: { type: 'select', selection: { kind: 'node', nodeId: ref.nodeId } }, delayMs: 1400, caption: '前三个参数都换成了钥匙，挂在 a 和 b 的抽屉下面。' },
    { action: { type: 'guess', value: ways.choices.indexOf(ways.right) }, delayMs: 2200, caption: '这一次会印出什么？猜 30 和 10。' },
    { action: { type: 'step', count: intoSwap }, delayMs: 1800, caption: '走进 swap：送进去的是地址，不是数。&a 算的就是 a 在 main 里的位置。' },
    { action: { type: 'select', selection: { kind: 'node', nodeId: addr.nodeId } }, delayMs: 2600, caption: 'swap 顺着钥匙打开 main 的抽屉，直接改里面的数。' },
    { action: { type: 'run' }, delayMs: 2000, caption: '接着跑完：a 和 b 真的换过来了，addTo 又给 a 加上 5。' },
    { action: { type: 'select', selection: null }, delayMs: 6800, caption: '印出 30 和 10，main 里的变量真的被改了。' },
  ];
}

export default createCompilerLevel({
  id: 'C04',
  brief: {
    goal: '把 swap 和 addTo 改成按引用传参，让 main 里的 a、b 真的被交换并累加。',
    steps: ['先跑一遍，看送进 swap 的复印件最后去了哪里', '把该改的参数从“给复印件”扳成“给钥匙”，猜这次会印出什么', '摇曲柄，看 swap 怎样顺着钥匙改动 main 的抽屉'],
    hints: [
      '按值传参时，函数拿到的是一份复印件，改复印件不会影响原件。',
      'swap 的两个形参和 addTo 的 target 都要写成 ref int；调用时实参前加 &。',
      '改成 int swap(ref int x, ref int y)、int addTo(ref int target, int d)，调用写 swap(&a, &b); addTo(&a, delta);',
    ],
    contrast: {
      course: '课件第 5 章区分传值（call by value）和传引用（call by reference），用过程调用前后变量是否改变来说明。',
      here: '这里能看到引用的真身：调用方压栈的是变量地址，被调函数通过这个地址读写调用方栈帧里的格子。ref int x 是 Mini-C 自己定的写法，标准 C 没有 ref，要写成指针 int *x。',
    },
    takeaway: '传引用就是传地址：函数顺着地址找回调用方的变量，所以改动能留下来。',
  },
  autoSolve: demo,
  intro: [
    { position: [0, 7.8, 8.6], target: [0, 6.9, -0.4], durationMs: 2400, caption: 'main 有三个抽屉，各放一个数。铜色的是抽屉在内存里的地址。' },
    { position: [0, 5.6, 8.8], target: [0, 4.2, 0.2], durationMs: 2600, caption: '下面两台机器是函数。参数从上面的入口送进去：送复印件，还是送钥匙？' },
  ],
  room: { Scene: PressScene, stageKey: 'press-room', set: PRESS_SETS[0], camera: PRESS_CAMERAS[0], keepsakes: PRESS_KEEPSAKES },
});
