import type { LevelModule, LevelViewProps, TimedAction } from '../../../platform/contracts.ts';
import { decodeV8, describeV8, hex4 } from '../engine/v8.ts';
import { InstructionBoard, V8MachineView } from '../scenes/V8Scene.tsx';
import { V01Panel } from '../ui/V01Panel.tsx';
import { createV01State, gradeV01, itemWord, PROBE_PC, reduceV01, serializeV01, V01_ITEMS, type V01Action, type V01State } from './v01Runtime.ts';

const PROBE_CODE = [PROBE_PC, PROBE_PC + 1];

function V01Scene({ state, quality }: LevelViewProps<V01State, V01Action>) {
  const w = itemWord(state, state.selected);
  return (
    <group>
      <V8MachineView
        machine={state.preview}
        tick={state.tick}
        quality={quality}
        codeAddrs={PROBE_CODE}
        status={state.preview ? `试运行 ${hex4(state.preview.ir)}：${state.preview.trace.summary}` : '选一道题，按「试运行」看这条指令做了什么'}
      />
      <InstructionBoard word={w} position={[0, 1.2, -9.4]} valid={w === null || decodeV8(w).valid} />
    </group>
  );
}

const NARRATION: readonly string[] = [
  '“从内存装入”是 1 号指令：1、寄存器 5、地址 6C，拼起来是 156C。',
  '“存到内存”是 3 号指令：3、寄存器 3、地址 45，就是 3345。',
  '同样是 1 号：1、寄存器 1、地址 7A。',
  'MOVE 是 4 号，格式 40RS：第二位固定写 0，后面是源 A、目标 B。',
  'B 号是条件跳转：B、要和 R0 比较的寄存器 B、目标地址 CF。',
  '5 号是补码加法，格式 5RST：结果 R0 在前，两个加数 R5、R6 在后。',
  '反过来读：A 号是循环右移，A403 是把 R4 右移 3 位。',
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
    if (i === 0 || i === 1 || i === 4 || i === 6) out.push({ action: { type: 'try' }, delayMs: 900, caption: '在机器上试运行：看哪根寄存器柱或哪个内存格子变了。' });
  });
  return out;
}

const V01: LevelModule<V01State, V01Action> = {
  id: 'V01',
  brief: {
    goal: '把六句话翻译成课本机器的 4 位十六进制指令，再读懂两条现成的指令。',
    steps: ['先定操作码：装入 1 / 2、存储 3、复制 4、加法 5、逻辑 7–9、移位 A、跳转 B、停机 C', '再按格式填后三位：RXY、0RS、RST 或 R0X', '写满 4 位后看卡片下方的翻译，对不上就改', '可以选中一题「试运行」，在机器上看它的效果'],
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
  layout: 'workspace',
  createInitialState: createV01State,
  reduce: reduceV01,
  grade: gradeV01,
  autoSolve: demo,
  serializeDraft: serializeV01,
  Scene: V01Scene,
  Panel: V01Panel,
  camera: { position: [0, 12, 10.5], target: [0, 0.2, -3.4] },
  intro: [
    { position: [0.2, 2.6, -4.2], target: [0, 1.6, -9.6], durationMs: 2600, caption: '一条指令 16 位，写成 4 个十六进制数字；第一个数字是操作码。' },
    { position: [0, 12, 10.5], target: [0, 0.2, -3.4], durationMs: 2200, caption: '下面是课本里的机器：16 个寄存器、256 字节内存。指令写对了，它就照着做。' },
  ],
};

export default V01;
