import type { LevelModule, TimedAction } from '../../../platform/contracts.ts';
import { hex2, runV8 } from '../engine/v8.ts';
import { ByteMachineScene } from '../scenes/byte/ByteMachineScene.tsx';
import { BYTE_CAMERAS, BYTE_KEEPSAKES, BYTE_SETS, CLOSING_CAMERA } from '../scenes/byte/layout.ts';
import { V04Panel } from '../ui/V04Panel.tsx';
import { bootCase, createV04State, fillBlanks, gradeV04, inputOfV04, OVERFLOW_INPUT, reduceV04, s8, serializeV04, V04_START, V04_STARTER, type V04Action, type V04State } from './v04Runtime.ts';

const FILL_CAPTIONS = [
  '84：要把常数 FF 装进 R3，是 2 号指令“装入一个数”：2 3 FF。',
  '86：R4 ← R2 XOR R3，9 号指令 9RST：9 4 2 3。和 FF 异或就是把 y 的每一位取反。',
  '8A：R4 ← R4 + R3，补码加法 5RST：5 4 4 3。取反再加 1，R4 就是 −y。',
  '90：R6 ← R5 AND R0，8 号指令：8 6 0 5。掩码 80 只留下 x − y 的符号位。',
  '92：符号位是 1（R6 = R0）说明 x < y，跳到 98 去存 y：B 6 98。',
];

function demo(): TimedAction<V04Action>[] {
  const out: TimedAction<V04Action>[] = [{ action: { type: 'edit', source: V04_STARTER }, delayMs: 300, caption: '程序出自 2024 年期中测验第 4 部分。这里挖掉了五条指令，注释写着它们该做什么。' }];
  for (let i = 1; i <= 5; i += 1) out.push({ action: { type: 'edit', source: fillBlanks(V04_STARTER, i) }, delayMs: 1700, caption: FILL_CAPTIONS[i - 1] });
  out.push({ action: { type: 'selectInputs', index: 1 }, delayMs: 1200, caption: '用 x = 82（−126）、y = 94（−108）跑一遍。' });
  const walk: [number, string][] = [
    [2, '取出 x 和 y。'],
    [3, 'FF、XOR、01：开始算 −y。'],
    [1, 'R4 = 6C，也就是 +108，正是 −y。'],
    [1, 'x − y = 82 + 6C = EE，符号位是 1，说明 x < y。'],
    [3, '取出符号位，等于 80，跳到 98。'],
  ];
  for (const [n, caption] of walk) for (let k = 0; k < n; k += 1) out.push({ action: { type: 'step' }, delayMs: k === 0 ? 1300 : 750, caption });
  out.push({ action: { type: 'run' }, delayMs: 1300, caption: '存 y：[A2] = 94。提交后判题会再用 6 组输入检查。' });
  out.push({ action: { type: 'selectInputs', index: OVERFLOW_INPUT }, delayMs: 1500, caption: '再试一组：x = C5（−59），y = 72（114）。该留下 114。' });
  out.push({ action: { type: 'run' }, delayMs: 1300, caption: '−59 − 114 走过了底下的接缝，差变成正数，程序留错了数。' });
  return out;
}

const V04: LevelModule<V04State, V04Action> = {
  id: 'V04',
  brief: {
    goal: '把 PickMax 程序里五处 ???? 换成正确的机器指令，让它把 x、y 中较大的数存进 A2。',
    steps: ['点一个空插座，牌子上写着它要做什么', '拨四位指令码，下面的铭牌会说机器听成了什么', '选一组数，先猜机器留下哪个，再运行', '最后试红色那一组：C5 与 72'],
    hints: [
      '求 −y 用补码：先取反（和 FF 异或），再加 1。判断 x − y 的正负只要看它的最高位。',
      '五个空依次是：装入常数（2RXY）、XOR（9RST）、加法（5RST）、AND（8RST）、条件跳转（BRXY，和 R0 比较）。',
      '答案：23FF、9423、5443、8605、B698。',
    ],
    contrast: {
      course: '2024 年期中测验第 4 部分考的就是这个程序：补上缺的字节，算出三组输入的结果，再判断程序有没有缺陷。',
      here: '判题用真机器跑 6 组不会溢出的输入；通过后还会演示考题里 x = C5、y = 72 那一组，x − y 溢出，程序选错了。',
    },
    takeaway: '“比大小”在机器里就是做减法再看符号位，而 8 位减法可能溢出，这时符号位会骗人。',
  },
  layout: 'workspace',
  editor: '机器码',
  createInitialState: createV04State,
  reduce: reduceV04,
  grade: gradeV04,
  autoSolve: demo,
  serializeDraft: serializeV04,
  stageKey: 'byte-machine',
  set: BYTE_SETS[3],
  keepsakes: BYTE_KEEPSAKES,
  closing: CLOSING_CAMERA,
  relic(acts) {
    const s = acts[3] as V04State | undefined;
    if (!s?.program.ok) return null;
    // the bytes as they lie in memory from 80 on, and what they left in A2 for the pair on the desk
    const input = inputOfV04(s);
    const m = runV8(bootCase(s.program, input), 200);
    const at = Object.keys(s.program.bytes).map(Number).filter((a) => a >= V04_START);
    const bytes = Array.from({ length: Math.max(...at) - V04_START + 1 }, (_, i) => s.program.bytes[V04_START + i] ?? 0);
    const value = m.mem[0xa2];
    return { kind: 'machineCode', data: { bytes, cell: 0xa2, value }, caption: `你补全的 ${bytes.length} 字节机器码，比较 ${s8(input.x)} 和 ${s8(input.y)}，把 ${hex2(value)} 写进了 A2` };
  },
  Scene: ByteMachineScene,
  Panel: V04Panel,
  camera: BYTE_CAMERAS[3],
  intro: [
    { position: [73.8, 7.6, 10.2], target: [73.6, 6.4, 1], durationMs: 2400, caption: '这个架子就是内存 80 到 9B：每块牌子是一条指令，有五个插座还空着。' },
    { position: [78.2, 7.8, 9.6], target: [78.1, 6.6, 1], durationMs: 2600, caption: '256 个数首尾相接，围成一圈。做减法就是沿着圈走，最底下那道缝两边，符号相反。' },
  ],
};

export default V04;
