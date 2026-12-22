import type { TimedAction } from '../../../platform/contracts.ts';
import { getRiscLevel } from './riscLevels.ts';
import { createRiscLevel } from './riscModule.tsx';
import { arrayRoom } from './rooms.ts';
import { stepScript, type RiscAction } from './riscRuntime.ts';

const spec = getRiscLevel('R01');
const TODO1 = '; TODO 1: 使用掩码 0x000F 提取低 4 位并 OUT\n';
const TODO2 = '; TODO 2: 对 R1 执行算术右移 2 位 (SAR) 并 OUT\n';
const TODO3 = '; TODO 3: 对 R1 执行循环右移 4 位 (ROR) 并 OUT\n';
const S1 = spec.starterSource.replace(TODO1, 'MOVI R2, 0x000F     ; 掩码：低 4 位是 1\nAND R0, R1, R2      ; 高 12 位被清零\nOUT R0\n');
const S2 = S1.replace(TODO2, 'SAR R0, R1, 2       ; 算术右移：高位补符号位\nOUT R0\n');
const S3 = S2.replace(TODO3, 'ROR R0, R1, 4       ; 循环右移：移出的 4 位绕回最高位\nOUT R0\n');

function demo(): TimedAction<RiscAction>[] {
  return [
    { action: { type: 'edit', source: spec.starterSource }, delayMs: 300, caption: '从起始代码开始：第一行已经把输入 x 读进 R1。' },
    { action: { type: 'selectInputs', index: 0 }, delayMs: 400, caption: '用 x = 0x803A 演示，它的最高位是 1，是个负数。' },
    { action: { type: 'edit', source: S1 }, delayMs: 1500, caption: '第一问：拿掩码 0x000F 和 x 做 AND，只有低 4 位能留下来。' },
    { action: { type: 'edit', source: S2 }, delayMs: 1500, caption: '第二问：SAR 是算术右移，空出来的高位用符号位填。' },
    { action: { type: 'edit', source: S3 }, delayMs: 1500, caption: '第三问：ROR 是循环右移，从右边掉出去的位从左边回来。' },
    ...stepScript(1, '读入 x：R1 = 0x803A。', 1200),
    ...stepScript(3, '装好掩码，AND 得到 0x000A，输出。', 1100, 900),
    ...stepScript(2, 'SAR 2 位：0x803A 变成 0xE00E，高两位补的是 1。', 1300, 900),
    ...stepScript(2, 'ROR 4 位：低 4 位 A 绕到最前面，得到 0xA803。', 1300, 900),
    { action: { type: 'selectInputs', index: 1 }, delayMs: 1400, caption: '换成正数 0x1234 再跑一遍：SAR 这次补的是 0。' },
    { action: { type: 'run' }, delayMs: 900, caption: '三个输出应为 0x0004、0x048D、0x4123。' },
  ];
}

export default createRiscLevel({
  id: 'R01',
  brief: {
    goal: '读入一个 16 位数 x，依次输出它的低 4 位、算术右移 2 位、循环右移 4 位。',
    steps: ['用 MOVI 装一个掩码，再用 AND 只留下低 4 位', '用 SAR 做算术右移，注意负数的高位', '用 ROR 做循环右移，每算完一个就 OUT 一次'],
    hints: [
      '三问各需要一条运算指令，结果都放进 R0 再 OUT。x 一直留在 R1 里，不要覆盖它。',
      'AND 要两个寄存器，所以先 MOVI R2, 0x000F；移位指令的移动位数直接写在最后：SAR R0, R1, 2。',
      '依次写：MOVI R2, 0x000F / AND R0, R1, R2 / OUT R0 / SAR R0, R1, 2 / OUT R0 / ROR R0, R1, 4 / OUT R0。',
    ],
    contrast: {
      course: '课本的机器只有一种移位：A 号指令把 8 位寄存器循环右移 X 次，没有算术右移，也没有标志位。',
      here: 'CS-RISC-16 是 16 位的，SHL / SHR / SAR / ROR 四种移位都有，最后移出去的那一位还会留在进位标志 C 里。',
    },
    takeaway: 'AND 用来“只留下”，SAR 让负数右移后还是负数，ROR 一位也不丢。',
  },
  autoSolve: demo,
  room: {
    ...arrayRoom(0),
    intro: [
      { position: [-2.6, 7.6, 11], target: [-2.6, 6.3, 1], durationMs: 2400, caption: '新机器的程序写成一行一行的指令。橙色记号是空位，指令卡就插在它下面。' },
      { position: [2, 7.4, 11], target: [2, 6.1, 1], durationMs: 2400, caption: '一个字有 16 位。每条槽走一位，看它留在原处、挪开，还是绕回来。' },
    ],
  },
});
