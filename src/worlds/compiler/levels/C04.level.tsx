import type { TimedAction } from '../../../platform/contracts.ts';
import { getCompilerLevel } from './compilerLevels.ts';
import { createCompilerLevel } from './compilerModule.tsx';
import { editActions, findNode, inputsFor, instructionsUntil, type CompilerAction } from './compilerRuntime.ts';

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
  const intoSwap = instructionsUntil(fix.final, inputsFor(spec, 0), (m) => m.callFrames.some((f) => f.functionName === 'swap') && m.callFrames.length >= 2) ?? 30;
  return [
    { action: { type: 'edit', source: start }, delayMs: 300, caption: '从起始代码开始：swap 和 addTo 都是按值传参。' },
    { action: { type: 'selectInputs', index: 0 }, delayMs: 300, caption: '输入 a = 10, b = 25, delta = 5，正确结果应是 30 和 10。' },
    { action: { type: 'compile' }, delayMs: 900, caption: '先原样编译。' },
    { action: { type: 'run' }, delayMs: 4400, caption: '跑一下：输出还是 10 和 25，swap 只换了自己栈帧里的两个副本。' },
    ...fix.actions,
    { action: { type: 'compile' }, delayMs: 1000, caption: '重新编译，树上出现了 ref 形参和取地址节点。' },
    { action: { type: 'select', selection: { kind: 'node', nodeId: ref.nodeId } }, delayMs: 4400, caption: 'ref 形参在函数里每次读写都多一步：先从参数槽取出地址，再按地址访存。' },
    { action: { type: 'select', selection: { kind: 'node', nodeId: addr.nodeId } }, delayMs: 2800, caption: '&a 不读 a 的值，而是算出 a 在 main 栈帧里的地址（FP 减偏移）再压栈。' },
    { action: { type: 'step', count: intoSwap + 6 }, delayMs: 2400, caption: '单步走进 swap：右下角的调用栈多了一层，参数里装的是 main 里 a、b 的地址。' },
    { action: { type: 'run' }, delayMs: 2600, caption: '跑完：输出 30 和 10，main 里的变量真的被改了。' },
  ];
}

export default createCompilerLevel({
  id: 'C04',
  brief: {
    goal: '把 swap 和 addTo 改成按引用传参，让 main 里的 a、b 真的被交换并累加。',
    steps: ['先运行起始代码，确认 a、b 没有变化', '给需要修改的形参加 ref，调用处用 & 传地址', '单步进入 swap，看调用栈里的参数装的是地址'],
    hints: [
      '按值传参时，函数拿到的是一份复印件，改复印件不会影响原件。',
      'swap 的两个形参和 addTo 的 target 都要写成 ref int；调用时实参前加 &。',
      '改成 int swap(ref int x, ref int y)、int addTo(ref int target, int d)，调用写 swap(&a, &b); addTo(&a, delta);',
    ],
    contrast: {
      course: '课本第 5 章区分传值（call by value）和传引用（call by reference），用过程调用前后变量是否改变来说明。',
      here: '这里能看到引用的真身：调用方压栈的是变量地址，被调函数通过这个地址读写调用方栈帧里的格子。',
    },
    takeaway: '传引用就是传地址：函数顺着地址找回调用方的变量，所以改动能留下来。',
  },
  autoSolve: demo,
  scene: { focusPattern: 'int t = x', frames: true },
});
