import type { GradeResult } from '../../../platform/contracts.ts';
import { assemble, type AssembleResult } from '../engine/assembler.ts';
import { simulateCache, traceAccessesIn, traceDataAccesses, type CacheConfig, type CacheResult, type MemAccess } from '../engine/cache.ts';
import { MEM_MAP, toI16 } from '../engine/isa.ts';

/**
 * R08 直接映射缓存: two real programs sum the same 8×8 array (stored row by row at 0x600), one
 * walking it row by row, the other column by column. The player picks the walk and the shape of a
 * 16-word direct-mapped cache; grading runs the program on the machine, replays its data accesses
 * through the cache simulator and checks the hit rate.
 */

export type WalkOrder = 'row' | 'col';

export const R08_TARGET = 0.85;
export const R08_BASE = 0x600;

/** a[i][j] = (i + 1)(j + 1); the sum is 36 × 36. */
export const R08_DATA: readonly number[] = Array.from({ length: 64 }, (_, k) => (Math.floor(k / 8) + 1) * ((k % 8) + 1));
export const R08_SUM = R08_DATA.reduce((a, b) => a + b, 0);

const DATA = `.data 0x600\n${Array.from({ length: 8 }, (_, i) => `  .word ${R08_DATA.slice(i * 8, i * 8 + 8).join(', ')}`).join('\n')}`;

export const R08_SOURCES: Record<WalkOrder, string> = {
  row: `; 按行求和：外层 i，内层 j，地址每次 +1
  MOVI R0, 0          ; 总和
  MOVI R6, 0x600      ; 数组 a[8][8] 的起点
  MOVI R7, 8
  MOVI R3, 1
  MOVI R1, 0          ; i = 0
row_loop:
  MOVI R2, 0          ; j = 0
  SHL R4, R1, 3       ; R4 = i × 8
  ADD R4, R4, R6      ; R4 = &a[i][0]
col_loop:
  LDR R5, [R4 + 0]    ; 读 a[i][j]
  ADD R0, R0, R5
  ADD R4, R4, R3      ; 同一行下一个：地址 +1
  ADD R2, R2, R3
  CMP R2, R7
  JL col_loop
  ADD R1, R1, R3
  CMP R1, R7
  JL row_loop
  OUT R0
  HLT

${DATA}`,
  col: `; 按列求和：外层 j，内层 i，地址每次 +8
  MOVI R0, 0          ; 总和
  MOVI R6, 0x600      ; 数组 a[8][8] 的起点
  MOVI R7, 8
  MOVI R3, 1
  MOVI R2, 0          ; j = 0
col_loop:
  MOVI R1, 0          ; i = 0
  ADD R4, R6, R2      ; R4 = &a[0][j]
row_loop:
  LDR R5, [R4 + 0]    ; 读 a[i][j]
  ADD R0, R0, R5
  ADD R4, R4, R7      ; 同一列下一个：地址 +8
  ADD R1, R1, R3
  CMP R1, R7
  JL row_loop
  ADD R2, R2, R3
  CMP R2, R7
  JL col_loop
  OUT R0
  HLT

${DATA}`,
};

/** Four shapes of the same 16-word cache. */
export const R08_CONFIGS: readonly CacheConfig[] = [
  { lines: 16, blockWords: 1 },
  { lines: 8, blockWords: 2 },
  { lines: 4, blockWords: 4 },
  { lines: 2, blockWords: 8 },
];

export interface R08Run {
  readonly program: AssembleResult;
  readonly accesses: readonly MemAccess[];
  readonly output: readonly number[];
  readonly halted: boolean;
}

const runs = new Map<WalkOrder, R08Run>();
export function r08Run(order: WalkOrder): R08Run {
  let r = runs.get(order);
  if (!r) {
    const program = assemble(R08_SOURCES[order]);
    const t = traceDataAccesses(program);
    r = { program, accesses: t.accesses, output: t.machine.outNum.map(toI16), halted: t.machine.halted && !t.machine.fault };
    runs.set(order, r);
  }
  return r;
}

/** Sends the whole 16 × 16 screen to the display: the same 256 reads, along the rows or down the columns. */
const SCAN: Record<WalkOrder, string> = {
  row: scanSource(1, 16),
  col: scanSource(16, 1),
};
function scanSource(inner: number, outer: number): string {
  return `  MOVI R6, 0xF00
  MOVI R7, 16
  MOVI R3, 1
  MOVI R4, ${inner}
  MOVI R5, ${outer}
  MOVI R1, 0
outer:
  MOV R0, R6
  MOVI R2, 0
inner:
  LDR R0, [R6 + 0]
  ADD R6, R6, R4
  ADD R2, R2, R3
  CMP R2, R7
  JL inner
  MUL R0, R4, R7
  SUB R6, R6, R0
  ADD R6, R6, R5
  ADD R1, R1, R3
  CMP R1, R7
  JL outer
  HLT`;
}
const scans = new Map<string, readonly MemAccess[]>();
export function scanAccesses(order: WalkOrder, pixels: readonly number[]): readonly MemAccess[] {
  const key = `${order}:${pixels.join('')}`;
  let a = scans.get(key);
  if (!a) {
    const initialMemory = Object.fromEntries(pixels.map((v, i) => [MEM_MAP.FB_START + i, v]));
    a = traceAccessesIn(assemble(SCAN[order]), MEM_MAP.FB_START, MEM_MAP.FB_END, { initialMemory }).accesses;
    scans.set(key, a);
  }
  return a;
}

/** The reads being replayed now, and the cache they run through. */
export const accessesOf = (s: Pick<R08State, 'order' | 'own'>) => (s.own ? scanAccesses(s.order, s.own) : r08Run(s.order).accesses);
export const replayOf = (s: Pick<R08State, 'order' | 'own' | 'config'>, upTo?: number) => simulateCache(accessesOf(s), R08_CONFIGS[s.config], upTo);
export const baseOf = (s: Pick<R08State, 'own'>) => (s.own ? MEM_MAP.FB_START : R08_BASE);

export function r08Cache(order: WalkOrder, config: number, upTo?: number): CacheResult {
  const run = r08Run(order);
  return simulateCache(run.accesses, R08_CONFIGS[config], upTo);
}

export interface R08State {
  readonly order: WalkOrder;
  readonly config: number;
  /** Number of accesses already replayed (0 … 64). */
  readonly cursor: number;
  readonly playing: boolean;
  /** The picture of act one, while the walk goes over the screen instead of the question's array. Never graded. */
  readonly own: readonly number[] | null;
  /** 「下一次会命中吗」: the last answer, and how many were right. */
  readonly guess: { readonly said: boolean; readonly right: boolean } | null;
  readonly score: readonly [right: number, asked: number];
}

export type R08Action =
  | { readonly type: 'load'; readonly own: readonly number[] | null }
  | { readonly type: 'guess'; readonly hit: boolean }
  | { readonly type: 'order'; readonly order: WalkOrder }
  | { readonly type: 'config'; readonly index: number }
  | { readonly type: 'cursor'; readonly n: number }
  | { readonly type: 'locate'; readonly word: number }
  | { readonly type: 'line'; readonly index: number }
  | { readonly type: 'step' }
  | { readonly type: 'play'; readonly on: boolean };

export function createR08State(draft?: unknown): R08State {
  const base: R08State = { order: 'col', config: 0, cursor: 0, playing: false, own: null, guess: null, score: [0, 0] };
  if (!draft || typeof draft !== 'object') return base;
  const d = draft as { order?: unknown; config?: unknown };
  return {
    ...base,
    order: d.order === 'row' ? 'row' : 'col',
    config: typeof d.config === 'number' && Number.isInteger(d.config) && d.config >= 0 && d.config < R08_CONFIGS.length ? d.config : 0,
  };
}

export function serializeR08(s: R08State) {
  return { order: s.order, config: s.config };
}

export function reduceR08(s: R08State, a: R08Action): R08State {
  const total = accessesOf(s).length;
  switch (a.type) {
    case 'load':
      return { ...s, own: a.own && a.own.length === 256 ? a.own : null, cursor: 0, playing: false, guess: null };
    case 'guess': {
      if (s.cursor >= total) return s;
      const right = replayOf(s, s.cursor + 1).events[s.cursor].hit === a.hit;
      return { ...s, cursor: s.cursor + 1, playing: false, guess: { said: a.hit, right }, score: [s.score[0] + (right ? 1 : 0), s.score[1] + 1] };
    }
    case 'order':
      return a.order === s.order ? s : { ...s, order: a.order, cursor: 0, playing: false };
    case 'config':
      return a.index >= 0 && a.index < R08_CONFIGS.length ? { ...s, config: a.index, cursor: 0, playing: false } : s;
    case 'cursor':
      return { ...s, cursor: Math.max(0, Math.min(total, Math.floor(a.n))) };
    case 'locate': {
      const i = accessesOf(s).findIndex(access => access.addr === baseOf(s) + a.word);
      return i < 0 ? s : { ...s, cursor: i + 1, playing: false };
    }
    case 'line': {
      // Visit the next access to the selected cache line, cycling back to its first access.
      const { events } = replayOf(s);
      const next = events.findIndex((event, i) => i >= s.cursor && event.index === a.index);
      const i = next < 0 ? events.findIndex(event => event.index === a.index) : next;
      return i < 0 ? s : { ...s, cursor: i + 1, playing: false };
    }
    case 'step': {
      const cursor = s.cursor >= total ? 0 : s.cursor + 1;
      return { ...s, cursor, guess: null, playing: s.playing && cursor < total };
    }
    case 'play':
      return { ...s, playing: a.on, cursor: a.on && s.cursor >= total ? 0 : s.cursor };
    default:
      return s;
  }
}

/**
 * What the panel says about a walk: how many of the reads so far were hits, and the rate only once the
 * whole walk is done, so that nobody reads the answer off before asking the machine.
 */
export function rateText(s: Pick<R08State, 'order' | 'own' | 'config' | 'cursor'>): string {
  if (s.cursor <= 0) return '还没读';
  const seen = replayOf(s, s.cursor);
  return s.cursor >= accessesOf(s).length ? pct(seen.hitRate) : `${seen.hits} / ${s.cursor}`;
}

export const pct = (x: number) => `${(x * 100).toFixed(1).replace(/\.0$/, '')}%`;
export const configLabel = (c: CacheConfig) => `${c.lines} 个缓存行，每行 ${c.blockWords} 字`;

export function gradeR08(s: R08State): GradeResult {
  const run = r08Run(s.order);
  const cache = r08Cache(s.order, s.config);
  const sumOk = run.halted && run.output.length === 1 && run.output[0] === R08_SUM;
  const fast = cache.hitRate >= R08_TARGET;
  const cfg = R08_CONFIGS[s.config];
  return {
    passed: sumOk && fast,
    summary: sumOk && fast ? `命中率 ${pct(cache.hitRate)}，达到目标` : `命中率 ${pct(cache.hitRate)}，目标 ${pct(R08_TARGET)}`,
    checks: [
      { label: '求和结果正确', passed: sumOk, detail: sumOk ? `真机运行输出 ${R08_SUM}，读了 ${run.accesses.length} 次内存` : `输出 ${run.output.join(' ') || '无'}，应为 ${R08_SUM}` },
      {
        label: `命中率 ≥ ${pct(R08_TARGET)}`,
        passed: fast,
        detail: `${s.order === 'row' ? '按行' : '按列'}读数组，缓存分成 ${configLabel(cfg)}：命中 ${cache.hits} 次，未命中 ${cache.misses} 次${fast ? '' : '。想想每次未命中时搬进来的那一块里，接下来会不会用到'}`,
      },
    ],
    metrics: [
      { label: '命中率', value: pct(cache.hitRate) },
      { label: '未命中', value: String(cache.misses) },
    ],
  };
}
