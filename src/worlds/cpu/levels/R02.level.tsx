import type { TimedAction } from '../../../platform/contracts.ts';
import { getRiscLevel } from './riscLevels.ts';
import { createRiscLevel } from './riscModule.tsx';
import { arrayRoom } from './rooms.ts';
import { stepScript, type RiscAction } from './riscRuntime.ts';

const spec = getRiscLevel('R02');
const TODO = '  ; TODO: 比较 R0 (max) 与 R2 (x)，使用 JGE/JL 更新 R0\n';
const WITH_CMP = spec.starterSource.replace(TODO, '  CMP R0, R2        ; 算 max − x，只留下标志\n' + TODO);
const SOLVED = WITH_CMP.replace(TODO, '  JGE skip          ; 有符号 max ≥ x（N = V）就不换\n  MOV R0, R2        ; 否则 x 更大，换掉 max\nskip:\n');

function demo(): TimedAction<RiscAction>[] {
  return [
    { action: { type: 'edit', source: spec.starterSource }, delayMs: 300, caption: '起始代码已经会读数、数个数，只差“比大小”这一步。' },
    { action: { type: 'selectInputs', index: 1 }, delayMs: 500, caption: '选最刁钻的一组：-32768、32767、-1。' },
    { action: { type: 'edit', source: WITH_CMP }, delayMs: 1500, caption: 'CMP 做一次减法 max − x，结果扔掉，只更新 Z、N、C、V 四个标志。' },
    { action: { type: 'edit', source: SOLVED }, delayMs: 1600, caption: 'JGE 看的是 N = V：有符号意义下 max ≥ x 就跳过，否则把 x 换进 R0。新加的 skip 标号放在计数之前。' },
    ...stepScript(4, '读入 N 和第一个数 -32768，剩余个数 N − 1 = 2。', 1200, 700),
    ...stepScript(4, '进入循环，读入 x = 32767。', 1100, 700),
    ...stepScript(1, '关键一步：-32768 − 32767 溢出了！结果看起来是正数（N = 0），但 V = 1。', 1400),
    ...stepScript(1, 'N ≠ V，说明 max < x，JGE 不跳。只看 N 的话这里就判错了。', 2600),
    ...stepScript(1, 'MOV：max 换成 32767。', 1600),
    { action: { type: 'run' }, delayMs: 1600, caption: '剩下的一口气跑完，OUT 应为 32767。' },
  ];
}

export default createRiscLevel({
  id: 'R02',
  brief: {
    goal: '补上比较和跳转，求出一串有符号数里的最大值，包括 -32768 和 32767 这种极端情况。',
    steps: ['在 TODO 处用 CMP 比较当前最大值 R0 和新读入的 R2', '选对条件跳转：有符号比较要看 N 和 V', '选 -32768、32767、-1 这一组单步，盯住 V 标志'],
    hints: [
      'CMP 只设标志不存结果。要的是“如果 max 不比 x 小就什么都不做”，这需要一个条件跳转越过更新语句。',
      'CMP R0, R2 之后，JGE 在 N = V 时跳转，正好表示有符号的 R0 ≥ R2；溢出时 N 会翻转，V 会把它纠正回来。',
      '写成：CMP R0, R2 / JGE skip / MOV R0, R2 / skip:（skip 标号放在 SUB R1, R1, R3 之前）。',
    ],
    contrast: {
      course: '教材 1.6 节讲的溢出，是两个正数相加变负，或两个负数相加变正。减一个数等于加它的相反数，所以两个异号数相减也会溢出。',
      here: '这里的 CPU 会把溢出记在 V 标志里，JL / JGE 联合看 N 和 V，所以比较结果在溢出时依然正确。',
    },
    takeaway: '有符号比较不能只看结果的符号位，要看 N 和 V 是否相等。',
  },
  autoSolve: demo,
  room: {
    ...arrayRoom(1),
    intro: [{ position: [15, 7.4, 11], target: [15, 6, 1], durationMs: 2600, caption: '又是那个圈，这次有 65536 个数。差越过接缝时，V 灯会亮，机器自己知道符号反了。' }],
  },
});
