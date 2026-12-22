import type { LevelModule, TimedAction } from '../../../platform/contracts.ts';
import { decodeV8, describeV8, hex4 } from '../engine/v8.ts';
import { ByteMachineScene } from '../scenes/byte/ByteMachineScene.tsx';
import { BYTE_CAMERAS, BYTE_KEEPSAKES, BYTE_SETS } from '../scenes/byte/layout.ts';
import { V01Panel } from '../ui/V01Panel.tsx';
import { createV01State, gradeV01, reduceV01, serializeV01, V01_ITEMS, type V01Action, type V01State } from './v01Runtime.ts';

const NARRATION: readonly string[] = [
  '“从内存装入”是 1 号指令：1、寄存器 5、地址 6C，拼起来是 156C。',
  '“存到内存”是 3 号指令：3、寄存器 3、地址 45，就是 3345。',
  '同样是 1 号：1、寄存器 1、地址 7A。',
  'MOVE 是 4 号，格式 40RS：第二位固定写 0，后面是源 A、目标 B。',
  'B 号是条件跳转：B、要和 R0 比较的寄存器 B、目标地址 CF。',
  '5 号是补码加法，格式 5RST：结果 R0 在前，两个加数 R5、R6 在后。',
  '反过来读：A 号是循环右移，A403 是把 R4 循环右移 3 位。',
  '8 号是 AND：8312 就是 R3 ← R1 AND R2。',
];

function demo(): TimedAction<V01Action>[] {
  const out: TimedAction<V01Action>[] = [];
  V01_ITEMS.forEach((it, i) => {
    out.push({ action: { type: 'select', index: i }, delayMs: i === 0 ? 400 : 900, caption: NARRATION[i] });
    if (it.kind === 'encode') {
      const hex = hex4(it.ref);
      out.push({ action: { type: 'type', index: i, text: hex.slice(0, 1) }, delayMs: 900, caption: `${NARRATION[i]} 先写操作码 ${hex[0]}。` });
      out.push({ action: { type: 'type', index: i, text: hex }, delayMs: 900, caption: NARRATION[i] });
    } else {
      out.push({ action: { type: 'choose', index: i, option: it.options.indexOf(it.word) }, delayMs: 1300, caption: `${NARRATION[i]} 选“${describeV8(decodeV8(it.word))}”。` });
    }
    if (i === 0 || i === 1 || i === 4 || i === 6) out.push({ action: { type: 'try' }, delayMs: 900, caption: '按「试运行」，机器照这四位数字做一遍，右边的窗口就是结果。' });
  });
  return out;
}

const V01: LevelModule<V01State, V01Action> = {
  id: 'V01',
  brief: {
    goal: '把六句话翻译成课本机器的 4 位十六进制指令，再读懂两条现成的指令。',
    steps: ['第一个轮子决定做什么，左边的指令表能查', '后三个轮子说对谁做，铭牌会跟着翻译', '拿不准就「试运行」，看数从哪里来、写到哪里去', '最后两题反过来：给你数字，选出它的意思'],
    hints: [
      '每条指令 2 字节、4 个十六进制数字：第一个是操作码，后三个是操作数。寄存器编号和地址都直接写十六进制。',
      '装入内存内容是 1RXY，装入一个数是 2RXY，存储是 3RXY，复制是 40RS，加法是 5RST（R 是结果），跳转是 BRXY。',
      '答案依次是 156C、3345、117A、40AB、BBCF、5056；A403 是循环右移，8312 是 AND。',
    ],
    contrast: {
      course: '课本附录 C 的机器有 12 条指令，每条 16 位：4 位操作码加 12 位操作数，考试常考编码和译码。',
      here: '判题不比字符串：你写的指令和标准答案会在三台装着不同数据的机器上各执行一次，效果完全一样才算对，所以 5065 也算对。',
    },
    takeaway: '机器指令就是一串位：前 4 位说“做什么”，后 12 位说“对谁做”。',
  },
  layout: 'stage',
  createInitialState: createV01State,
  reduce: reduceV01,
  grade: gradeV01,
  autoSolve: demo,
  serializeDraft: serializeV01,
  stageKey: 'byte-machine',
  set: BYTE_SETS[0],
  keepsakes: BYTE_KEEPSAKES,
  Scene: ByteMachineScene,
  Panel: V01Panel,
  camera: BYTE_CAMERAS[0],
  intro: [
    { position: [-4.4, 7.4, 9.6], target: [-5.6, 6.2, 1], durationMs: 2600, caption: '这台机器只认得 12 种动作。一条指令是四位十六进制数字，第一位说做什么。' },
    { position: [0.6, 6.8, 8.4], target: [0.6, 3, 2], durationMs: 2600, caption: '后三位说对谁做。拨动轮子，上面的铭牌会跟着翻译。' },
  ],
};

export default V01;
