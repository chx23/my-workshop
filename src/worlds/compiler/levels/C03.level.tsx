import type { TimedAction } from '../../../platform/contracts.ts';
import { TrackScene } from '../scenes/printshop/TrackScene.tsx';
import { TRACK_CAMERAS, TRACK_CLOSING, TRACK_KEEPSAKES, TRACK_SETS, stationX } from '../scenes/printshop/layout.ts';
import { getCompilerLevel } from './compilerLevels.ts';
import { createCompilerLevel } from './compilerModule.tsx';
import { compileMiniC } from '../engine/pipeline.ts';
import { traceSort } from '../scenes/sortPlan.ts';
import { editActions, findNode, inputsFor, type CompilerAction, type CompilerState } from './compilerRuntime.ts';
import { sorterRelic } from './relics.ts';

const X = stationX(1);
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
  const fix = editActions(start, [{ find: '  // 在此处实现插入排序 (i = 1..n-1)', replace: SORT, caption: '写插入排序：每轮取出 arr[i] 当作 key，把比它大的元素依次往后挪一格。' }], 380);
  const and = findNode(fix.final, (n) => n.kind === 'BinaryExpr' && n.op === '&&');
  const shift = findNode(fix.final, (n) => n.kind === 'AssignExpr' && n.target.kind === 'IndexExpr');
  const inputs = inputsFor(spec, 0);
  const lifted = traceSort(compileMiniC(fix.final), inputs).moments.find((m) => m.kind === 'lift')!.at;
  return [
    { action: { type: 'edit', source: start }, delayMs: 300, caption: '从起始代码开始：读入和输出都写好了，中间的排序是空的。' },
    { action: { type: 'selectInputs', index: 0 }, delayMs: 300, caption: '用 9, 2, 7, 1, 5 来演示。' },
    ...fix.actions,
    { action: { type: 'compile' }, delayMs: 900, caption: '编译：两层 while 嵌套，外层管第几轮，内层负责挪位置。' },
    { action: { type: 'select', selection: { kind: 'node', nodeId: and.nodeId } }, delayMs: 2400, caption: '&& 是短路求值：j >= 0 不成立时直接跳走，根本不会去读 arr[-1]。' },
    { action: { type: 'step', count: lifted }, delayMs: 3200, caption: '先把五个数读进数组，再把 arr[1] 这一块取出来，拿在手里。' },
    { action: { type: 'select', selection: { kind: 'node', nodeId: shift.nodeId } }, delayMs: 3400, caption: 'arr[j + 1] = arr[j]：下标先算成地址（数组起点加偏移），再用 LDR 和 STR 把数搬过去。' },
    { action: { type: 'run' }, delayMs: 3000, caption: '接着跑：比手里那块大的依次右移，空位出来了，再把它放下。' },
    { action: { type: 'select', selection: null }, delayMs: 7600, caption: '跑完：1 2 5 7 9，从小到大排好了。' },
  ];
}

export default createCompilerLevel({
  id: 'C03',
  brief: {
    goal: '在读入和输出之间补上插入排序，让数组按从小到大输出。',
    steps: ['从桌上取四条铅字排进程序：走一遍、取出一块、把大的右移、放进空位', '先猜一共要挪几次，再跑到底，看方块怎样被移开、插入', '换成“比它小的右移”，或漏掉一条，看数组会变成什么样'],
    hints: [
      '插入排序像整理手里的扑克牌：左边那段已经排好，每次把下一张插到合适的位置。',
      '内层循环的条件要同时满足 j >= 0 和 arr[j] > key，用 && 连起来；循环结束后执行 arr[j + 1] = key。',
      '外层：i = 1; while (i < n) { int key = arr[i]; int j = i - 1; 内层 while; arr[j + 1] = key; i = i + 1; }，内层：while (j >= 0 && arr[j] > key) { arr[j + 1] = arr[j]; j = j - 1; }',
    ],
    contrast: {
      course: '课件第 4 章的插入排序伪代码（p71–72）每次交换相邻的两个数，把列表看成可以直接按位置取用的格子。',
      here: '这里先取出一个数拿在手里，把比它大的依次右移，再放进空位，和课件 p70 写的步骤一样，排出来的结果也相同。编译器把 arr[j] 翻译成“栈帧里数组的起始地址 + j”，再用 LDR / STR 访问那个内存字。',
    },
    takeaway: '数组下标只是地址算术：起点加偏移，CPU 眼里没有“数组”，只有一段连续的内存。',
  },
  autoSolve: demo,
  intro: [
    { position: [X, 5.4, 8.6], target: [X, 2.6, 1.2], durationMs: 2600, caption: '数组是内存里连着的一排格子。方块越高，数越大。' },
    { position: [X - 1.2, 7.2, 8.8], target: [X - 1.4, 6.2, -0.4], durationMs: 2600, caption: '读进来、印出去都写好了，中间怎样排好，由你来排这几行字。' },
  ],
  room: { Scene: TrackScene, stageKey: 'machine-room', set: TRACK_SETS[1], camera: TRACK_CAMERAS[1], keepsakes: TRACK_KEEPSAKES, closing: TRACK_CLOSING, relic: (acts) => sorterRelic(acts[1] as CompilerState | undefined) },
});
