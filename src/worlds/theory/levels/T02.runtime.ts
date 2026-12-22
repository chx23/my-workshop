import type { GradeCheck, GradeResult, TimedAction } from '../../../platform/contracts.ts';
import { parseBareBones, runBareBones, type BbParse, type BbRun } from '../engine/barebones.ts';
import { BB_KINDS, headerOf, insertAfter, linesOf, partner, printLines, removeLine, type BbKind, type BbLine } from './bbEdit.ts';
import { gradeFromChecks, isIntIn, isRecord, isStr, scriptBuilder, setAt } from './common.ts';

/** T02 Bare Bones: copy X to Y keeping X, then Z ← X × Y, using only clear/incr/decr/while. */

export interface BbCase {
  readonly init: Readonly<Record<string, number>>;
}

export interface BbTask {
  readonly id: 'copy' | 'mul';
  readonly title: string;
  readonly goal: string;
  readonly starter: string;
  readonly publicCases: readonly BbCase[];
  readonly hiddenCases: readonly BbCase[];
  /** Variables shown even before the program mentions them. */
  readonly shown: readonly string[];
  check(init: Readonly<Record<string, number>>, out: Readonly<Record<string, bigint>>): string | null;
}

const v = (out: Readonly<Record<string, bigint>>, k: string) => Number(out[k] ?? 0n);

export const T02_TASKS: readonly BbTask[] = [
  {
    id: 'copy',
    title: '复制',
    goal: '把 X 的值复制到 Y，结束时 X 还是原来的值',
    starter: '// 复制：结束时 Y = X，而且 X 不变。\n// Y 一开始可能不是 0。可以借一个辅助变量，例如 T。\n',
    publicCases: [{ init: { X: 3, Y: 5 } }, { init: { X: 0, Y: 2 } }],
    hiddenCases: [{ init: { X: 5, Y: 0 } }, { init: { X: 1, Y: 1 } }, { init: { X: 7, Y: 9 } }],
    shown: ['X', 'Y'],
    check(init, out) {
      if (v(out, 'Y') !== init.X) return `Y 应当是 ${init.X}，结果是 ${v(out, 'Y')}`;
      if (v(out, 'X') !== init.X) return `Y 对了，但 X 从 ${init.X} 变成了 ${v(out, 'X')}`;
      return null;
    },
  },
  {
    id: 'mul',
    title: '乘法',
    goal: '让 Z 等于 X × Y（X、Y 结束时是多少都行）',
    starter: '// 乘法：结束时 Z = X × Y。\n// Z 一开始可能不是 0。可以借辅助变量，例如 W。\n',
    publicCases: [{ init: { X: 2, Y: 3, Z: 4 } }, { init: { X: 3, Y: 0, Z: 1 } }],
    hiddenCases: [{ init: { X: 0, Y: 5, Z: 7 } }, { init: { X: 4, Y: 4, Z: 0 } }, { init: { X: 1, Y: 6, Z: 2 } }, { init: { X: 3, Y: 5, Z: 9 } }],
    shown: ['X', 'Y', 'Z'],
    check(init, out) {
      const want = init.X * init.Y;
      return v(out, 'Z') === want ? null : `Z 应当是 ${init.X} × ${init.Y} = ${want}，结果是 ${v(out, 'Z')}`;
    },
  },
];

export const SOURCE_MAX = 4000;
export const VIEW_LIMIT = 4000;
export const GRADE_LIMIT = 20_000;
/** Counters that can be named on the plates; the text may use any other name. */
export const LETTERS: readonly string[] = ['X', 'Y', 'Z', 'T', 'W'];
/** A counter holds this many balls. */
export const TUBE_MAX = 10;
/** Places in the rack. */
export const PLATES_MAX = 24;

export interface T02State {
  readonly task: number;
  readonly sources: readonly string[];
  readonly caseIndex: number;
  readonly step: number;
  readonly playing: boolean;
  readonly tick: number;
  /** New plates go in behind this one; −1 is the top of the rack. */
  readonly cursor: number;
  /** The counter the next plate will be about. */
  readonly letter: string;
  /** Rings the player put round the tubes: where will each counter end up? */
  readonly bets: Readonly<Record<string, number>>;
}

export type T02Action =
  | { readonly type: 'task'; readonly index: number }
  | { readonly type: 'edit'; readonly task: number; readonly source: string }
  | { readonly type: 'case'; readonly index: number }
  | { readonly type: 'step' }
  | { readonly type: 'back' }
  | { readonly type: 'reset' }
  | { readonly type: 'toEnd' }
  | { readonly type: 'play' }
  | { readonly type: 'pause' }
  | { readonly type: 'cursor'; readonly at: number }
  | { readonly type: 'letter'; readonly name: string }
  | { readonly type: 'insert'; readonly kind: BbKind }
  | { readonly type: 'remove' }
  | { readonly type: 'rename'; readonly at: number }
  | { readonly type: 'bet'; readonly name: string; readonly value: number };

function linesIn(source: string): BbLine[] | null {
  const p = parseCached(source);
  return p.ok ? linesOf(p.program.ops) : null;
}

export function createT02State(draft?: unknown): T02State {
  const base: T02State = { task: 0, sources: T02_TASKS.map((t) => t.starter), caseIndex: 0, step: 0, playing: false, tick: 0, cursor: -1, letter: 'X', bets: {} };
  if (!isRecord(draft) || !Array.isArray(draft.sources) || draft.sources.length !== T02_TASKS.length) return base;
  if (!draft.sources.every((s) => isStr(s, SOURCE_MAX)) || !isIntIn(draft.task, 0, T02_TASKS.length - 1)) return base;
  const sources = draft.sources as string[];
  return { ...base, task: draft.task, sources, cursor: (linesIn(sources[draft.task])?.length ?? 0) - 1 };
}

export function serializeT02(s: T02State): unknown {
  return { task: s.task, sources: s.sources };
}

let parseKey = '';
let parseVal: BbParse | null = null;
export function parseCached(src: string): BbParse {
  if (src !== parseKey || !parseVal) {
    parseVal = parseBareBones(src);
    parseKey = src;
  }
  return parseVal;
}

let viewKey = '';
let viewVal: BbRun | null = null;
/** The traced run the panel and scene are stepping through, or null when the code does not parse. */
export function viewRun(s: T02State): BbRun | null {
  const p = parseCached(s.sources[s.task]);
  if (!p.ok) return null;
  const key = `${s.task}\u0000${s.caseIndex}\u0000${s.sources[s.task]}`;
  if (key !== viewKey || !viewVal) {
    viewVal = runBareBones(p.program, T02_TASKS[s.task].publicCases[s.caseIndex].init, { limit: VIEW_LIMIT, trace: true });
    viewKey = key;
  }
  return viewVal;
}

export function lastStep(s: T02State): number {
  const r = viewRun(s);
  return r?.frames ? r.frames.length - 1 : 0;
}

export function reduceT02(s: T02State, a: T02Action): T02State {
  const last = lastStep(s);
  switch (a.type) {
    case 'task':
      if (!isIntIn(a.index, 0, T02_TASKS.length - 1) || a.index === s.task) return s;
      return { ...s, task: a.index, caseIndex: 0, step: 0, playing: false, bets: {}, letter: 'X', cursor: (linesIn(s.sources[a.index])?.length ?? 0) - 1 };
    case 'edit':
      if (!isIntIn(a.task, 0, T02_TASKS.length - 1) || typeof a.source !== 'string' || a.source.length > SOURCE_MAX) return s;
      if (a.source === s.sources[a.task]) return s;
      return { ...s, sources: setAt(s.sources, a.task, a.source), step: a.task === s.task ? 0 : s.step, playing: false, cursor: a.task === s.task ? (linesIn(a.source)?.length ?? 0) - 1 : s.cursor };
    case 'case':
      if (!isIntIn(a.index, 0, T02_TASKS[s.task].publicCases.length - 1)) return s;
      return { ...s, caseIndex: a.index, step: 0, playing: false, bets: {} };
    case 'step':
      if (s.step >= last) return s.playing ? { ...s, playing: false } : s;
      return { ...s, step: s.step + 1, playing: s.playing && s.step + 1 < last, tick: s.tick + 1 };
    case 'back':
      return s.step === 0 ? s : { ...s, step: s.step - 1, playing: false, tick: s.tick + 1 };
    case 'reset':
      return { ...s, step: 0, playing: false };
    case 'toEnd':
      return { ...s, step: last, playing: false, tick: s.tick + 1 };
    case 'play':
      if (last === 0) return s;
      return s.step >= last ? { ...s, step: 0, playing: true } : { ...s, playing: true };
    case 'pause':
      return s.playing ? { ...s, playing: false } : s;
    case 'letter':
      return LETTERS.includes(a.name) && a.name !== s.letter ? { ...s, letter: a.name } : s;
    case 'cursor': {
      const lines = linesIn(s.sources[s.task]);
      return lines && isIntIn(a.at, -1, lines.length - 1) && a.at !== s.cursor ? { ...s, cursor: a.at } : s;
    }
    case 'bet':
      if (!T02_TASKS[s.task].shown.includes(a.name) || !isIntIn(a.value, 0, TUBE_MAX) || s.bets[a.name] === a.value) return s;
      return { ...s, bets: { ...s.bets, [a.name]: a.value } };
    case 'insert':
    case 'remove':
    case 'rename': {
      const source = s.sources[s.task];
      const lines = linesIn(source);
      if (!lines) return s;
      let next: BbLine[];
      let cursor = Math.min(s.cursor, lines.length - 1);
      if (a.type === 'insert') {
        if (!BB_KINDS.includes(a.kind) || lines.length >= PLATES_MAX) return s;
        next = insertAfter(lines, cursor, a.kind, s.letter);
        cursor += 1;
      } else if (a.type === 'remove') {
        if (cursor < 0) return s;
        const first = Math.min(cursor, partner(lines, cursor));
        next = removeLine(lines, cursor);
        cursor = first - 1;
      } else {
        const line = lines[a.at];
        if (!line || line.kind === 'end') return s;
        cursor = a.at;
        next = setAt(lines, a.at, { ...line, name: LETTERS[(LETTERS.indexOf(line.name) + 1) % LETTERS.length] });
      }
      const text = printLines(headerOf(source), next);
      if (text.length > SOURCE_MAX) return s;
      return { ...s, sources: setAt(s.sources, s.task, text), step: 0, playing: false, cursor };
    }
    default:
      return s;
  }
}

function caseText(init: Readonly<Record<string, number>>): string {
  return Object.entries(init)
    .map(([k, val]) => `${k}=${val}`)
    .join(' ');
}

/** Runs one task's program on one case with the grading step limit. */
export function checkCase(task: BbTask, source: string, c: BbCase): GradeCheck & { readonly steps: number } {
  const label = `${task.title}：${caseText(c.init)}`;
  const p = parseCached(source);
  if (!p.ok) return { label, passed: false, detail: `第 ${p.errors[0].line} 行：${p.errors[0].message}`, steps: 0 };
  if (p.program.ops.length === 0) return { label, passed: false, detail: '程序还是空的', steps: 0 };
  const r = runBareBones(p.program, c.init, { limit: GRADE_LIMIT });
  if (r.status === 'limit') return { label, passed: false, detail: `跑了 ${GRADE_LIMIT} 步还没停，可能有循环变量从来没变成 0`, steps: r.steps };
  const err = task.check(c.init, r.vars);
  return { label, passed: err === null, detail: err ?? `${r.steps} 步完成`, steps: r.steps };
}

export function gradeT02(s: T02State): GradeResult {
  const checks: (GradeCheck & { steps: number })[] = [];
  T02_TASKS.forEach((task, i) => {
    for (const c of [...task.publicCases, ...task.hiddenCases]) checks.push(checkCase(task, s.sources[i], c));
  });
  const mulSteps = checks.filter((c) => c.label.startsWith('乘法')).reduce((n, c) => n + c.steps, 0);
  const lines = s.sources.map((src) => {
    const p = parseCached(src);
    return p.ok ? p.program.ops.length : 0;
  });
  return gradeFromChecks(
    checks.map(({ label, passed, detail }) => ({ label, passed, detail })),
    {
      metrics: [
        { label: '复制语句', value: String(lines[0]) },
        { label: '乘法语句', value: String(lines[1]) },
        { label: '乘法总步数', value: String(mulSteps) },
      ],
    }
  );
}

/** Demo programs as successive complete snapshots, so every intermediate version parses. */
const SOLUTIONS: readonly (readonly { code: string; caption: string }[])[] = [
  [
    { code: 'clear Y;\nclear T;', caption: '先把 Y 和辅助变量 T 清零。' },
    { code: 'clear Y;\nclear T;\nwhile X not 0 do;\n  incr T;\n  decr X;\nend;', caption: '把 X 一个一个搬到 T：X 每减 1，T 就加 1。X 会被搬空。' },
    {
      code: 'clear Y;\nclear T;\nwhile X not 0 do;\n  incr T;\n  decr X;\nend;\nwhile T not 0 do;\n  incr X;\n  incr Y;\n  decr T;\nend;',
      caption: '再从 T 往回搬，每搬一个同时给 X 和 Y 各加 1：X 恢复了，Y 也复制好了。',
    },
  ],
  [
    { code: 'clear Z;', caption: 'Z 先清零，它要用来累加。' },
    { code: 'clear Z;\nwhile X not 0 do;\n  clear W;\n  decr X;\nend;', caption: '外层循环跑 X 次：每转一圈 X 减 1。' },
    {
      code: 'clear Z;\nwhile X not 0 do;\n  clear W;\n  while Y not 0 do;\n    incr Z;\n    incr W;\n    decr Y;\n  end;\n  decr X;\nend;',
      caption: '每圈里把 Y 加进 Z，同时把 Y 暂存到 W（Y 被减到 0 了）。',
    },
    {
      code: 'clear Z;\nwhile X not 0 do;\n  clear W;\n  while Y not 0 do;\n    incr Z;\n    incr W;\n    decr Y;\n  end;\n  while W not 0 do;\n    incr Y;\n    decr W;\n  end;\n  decr X;\nend;',
      caption: '再用 W 把 Y 恢复，下一圈还要用。这就是教材图 12.4。',
    },
  ],
];

export function autoSolveT02(start: T02State): TimedAction<T02Action>[] {
  const b = scriptBuilder(start, reduceT02);
  T02_TASKS.forEach((task, i) => {
    b.push({ type: 'task', index: i }, i === 0 ? 500 : 1000, i === 0 ? '第一题：复制。没有 Y = X 这种写法，只能一个一个地加减。' : '第二题：乘法。乘法就是重复做加法。');
    for (const chunk of SOLUTIONS[i]) b.push({ type: 'edit', task: i, source: `${task.starter}${chunk.code}\n` }, 1700, chunk.caption);
    b.push({ type: 'case', index: 0 }, 700, `用 ${caseText(task.publicCases[0].init)} 试跑。`);
    const steps = Math.min(6, lastStep(b.state));
    for (let k = 0; k < steps; k += 1) b.push({ type: 'step' }, 550, k === 0 ? '单步走几下，看管子里的珠子怎样增减。' : '执行下一条语句。');
    b.push({ type: 'toEnd' }, 1200, i === 0 ? '跑到底：X 还是 3，Y 也变成了 3。' : '跑到底：Z = 2 × 3 = 6。两题都写好了，可以提交。');
  });
  return b.actions;
}
