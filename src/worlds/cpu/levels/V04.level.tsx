import type { LevelModule, LevelViewProps, TimedAction } from '../../../platform/contracts.ts';
import { V8MachineView } from '../scenes/V8Scene.tsx';
import { V04Panel } from '../ui/V04Panel.tsx';
import { bootCase, createV04State, fillBlanks, publicV04Cases, gradeV04, reduceV04, serializeV04, V04_STARTER, type V04Action, type V04State } from './v04Runtime.ts';

const WATCH = [0xa0, 0xa1, 0xa2];

function V04Scene({ state, quality }: LevelViewProps<V04State, V04Action>) {
  const code = Object.keys(state.program.bytes).map(Number);
  // Before running, show the loaded program (PC at 80) so the bytes are visible in the memory grid.
  const shown = state.machine ?? (state.program.ok ? bootCase(state.program, publicV04Cases()[state.inputCase]) : null);
  return <V8MachineView machine={shown} tick={state.tick} quality={quality} codeAddrs={code} watchMem={WATCH} status={state.machine ? undefined : state.program.ok ? '程序已装入，PC = 80' : '程序里还有空没填'} />;
}

const FILL_CAPTIONS = [
  '84：要把常数 FF 装进 R3，是 2 号指令“装入一个数”：2 3 FF。',
  '86：R4 ← R2 XOR R3，9 号指令 9RST：9 4 2 3。和 FF 异或就是把 y 的每一位取反。',
  '8A：R4 ← R4 + R3，补码加法 5RST：5 4 4 3。取反再加 1，R4 就是 −y。',
  '90：R6 ← R5 AND R0，8 号指令：8 6 0 5。掩码 80 只留下 x − y 的符号位。',
  '92：符号位是 1（R6 = R0）说明 x < y，跳到 98 去存 y：B 6 98。',
];

function demo(): TimedAction<V04Action>[] {
  const out: TimedAction<V04Action>[] = [{ action: { type: 'edit', source: V04_STARTER }, delayMs: 300, caption: '这是 2024 随堂小测的原题：五条指令被挖掉了，注释写着它们该做什么。' }];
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
  return out;
}

const V04: LevelModule<V04State, V04Action> = {
  id: 'V04',
  brief: {
    goal: '把 PickMax 程序里五处 ???? 换成正确的机器指令，让它把 x、y 中较大的数存进 A2。',
    steps: ['读注释，弄清每个空要做什么', '查指令表，写出 4 位十六进制（或助记符）', '选一组输入单步运行，看 R4、R5 是不是 −y 和 x − y', '提交：判题会用 6 组输入在真机器上运行'],
    hints: [
      '求 −y 用补码：先取反（和 FF 异或），再加 1。判断 x − y 的正负只要看它的最高位。',
      '五个空依次是：装入常数（2RXY）、XOR（9RST）、加法（5RST）、AND（8RST）、条件跳转（BRXY，和 R0 比较）。',
      '答案：23FF、9423、5443、8605、B698。',
    ],
    contrast: {
      course: '期末考试第 4 部分就是这道题：补全程序、算出三组输入的结果，再判断程序有没有缺陷。',
      here: '判题用真机器跑 6 组不会溢出的输入；通过后还会演示考题里 x = C5、y = 72 那一组，x − y 溢出，程序选错了。',
    },
    takeaway: '“比大小”在机器里就是做减法再看符号位，而 8 位减法可能溢出，这时符号位会骗人。',
  },
  layout: 'workspace',
  createInitialState: createV04State,
  reduce: reduceV04,
  grade: gradeV04,
  autoSolve: demo,
  serializeDraft: serializeV04,
  Scene: V04Scene,
  Panel: V04Panel,
  camera: { position: [0, 12.5, 9.5], target: [0, 0, -2.6] },
  intro: [
    { position: [1.6, 3.6, -3.4], target: [0.6, 0, -6.4], durationMs: 2400, caption: '程序从地址 80 开始，占内存的第 9、10 行；x、y 放在 A0、A1。' },
    { position: [0, 12.5, 9.5], target: [0, 0, -2.6], durationMs: 2000, caption: '把空填上，它就能比较两个数，把较大的写进 A2。' },
  ],
};

export default V04;
