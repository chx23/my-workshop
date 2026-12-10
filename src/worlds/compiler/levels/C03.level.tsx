import type { TimedAction } from '../../../platform/contracts.ts';
import { getCompilerLevel } from './compilerLevels.ts';
import { createCompilerLevel } from './compilerModule.tsx';
import { editActions, findNode, type CompilerAction } from './compilerRuntime.ts';

const spec = getCompilerLevel('C03');

const SORT = [
  '  i = 1;',
  '  while (i < n) {',
  '    int key = arr[i];',
  '    int j = i - 1;',
  '    while (j >= 0 && arr[j] > key) {',
  '      arr[j + 1] = arr[j];',
  '      j = j - 1;',
  '    }',
  '    arr[j + 1] = key;',
  '    i = i + 1;',
  '  }',
].join('\n');

function demo(): TimedAction<CompilerAction>[] {
  const start = spec.starterSource;
  const fix = editActions(start, [{ find: '  // 在此处实现插入排序 (i = 1..n-1)', replace: SORT, caption: '写插入排序：每轮取出 arr[i] 当作 key，把比它大的元素依次往后挪一格。' }], 520);
  const and = findNode(fix.final, (n) => n.kind === 'BinaryExpr' && n.op === '&&');
  const shift = findNode(fix.final, (n) => n.kind === 'AssignExpr' && n.target.kind === 'IndexExpr');
  return [
    { action: { type: 'edit', source: start }, delayMs: 300, caption: '从起始代码开始：读入和输出都写好了，中间的排序是空的。' },
    { action: { type: 'selectInputs', index: 0 }, delayMs: 300, caption: '用 9, 2, 7, 1, 5 来演示。' },
    ...fix.actions,
    { action: { type: 'compile' }, delayMs: 1000, caption: '编译：两层 while 嵌套，外层管第几轮，内层负责挪位置。' },
    { action: { type: 'select', selection: { kind: 'node', nodeId: and.nodeId } }, delayMs: 4400, caption: '&& 是短路求值：j >= 0 不成立时直接跳走，根本不会去读 arr[-1]。' },
    { action: { type: 'select', selection: { kind: 'node', nodeId: shift.nodeId } }, delayMs: 3000, caption: 'arr[j + 1] = arr[j]：下标先算成地址（数组起点加偏移），再用 LDR / STR 间接访存。' },
    { action: { type: 'step', count: 120 }, delayMs: 2600, caption: '单步跑一段：绿色亮起的位置就是 CPU 正在挪动的那一格。' },
    { action: { type: 'run' }, delayMs: 2200, caption: '跑完：输出 1 2 5 7 9，从小到大排好了。' },
  ];
}

export default createCompilerLevel({
  id: 'C03',
  brief: {
    goal: '在读入和输出之间补上插入排序，让数组按从小到大输出。',
    steps: ['外层循环从 i = 1 开始，取出 key = arr[i]', '内层循环把比 key 大的元素往后挪一格', '把 key 放进空出来的位置，编译后看下标怎样变成地址'],
    hints: [
      '插入排序像整理手里的扑克牌：左边那段已经排好，每次把下一张插到合适的位置。',
      '内层循环的条件要同时满足 j >= 0 和 arr[j] > key，用 && 连起来；循环结束后执行 arr[j + 1] = key。',
      '外层：i = 1; while (i < n) { int key = arr[i]; int j = i - 1; 内层 while; arr[j + 1] = key; i = i + 1; }，内层：while (j >= 0 && arr[j] > key) { arr[j + 1] = arr[j]; j = j - 1; }',
    ],
    contrast: {
      course: '课本第 4 章的插入排序伪代码把列表看成可以直接按位置取用的格子。',
      here: '编译器把 arr[j] 翻译成“栈帧里数组的起始地址 + j”，再用 LDR / STR 访问那个内存字。',
    },
    takeaway: '数组下标只是地址算术：起点加偏移，CPU 眼里没有“数组”，只有一段连续的内存。',
  },
  autoSolve: demo,
  scene: { focusPattern: ['while (j', 'arr[i] = in'] },
});
