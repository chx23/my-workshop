import type { GradeResult, TimedAction } from '../../../platform/contracts.ts';
import { ADDRESS_CHOICES, buildDisk, DISK_SECTORS, KERNEL_LOAD, powerOn, REGION_NAMES, runBoot, type BootConfig, type Region } from '../engine/boot.ts';
import { gradeRounds, isIntIn, isRecord } from './common.ts';

/**
 * O01 开机引导: where the first instruction comes from, then configure the ROM bootloader so it
 * copies the kernel sectors into RAM and jumps to the kernel's entry. The jump hands control to
 * real CS-RISC code on the cpu world's machine; grading reruns the whole boot.
 */

export const O01_ROUNDS = [{ label: '上电第一步' }, { label: '配置引导程序' }] as const;
export const REGIONS: readonly Region[] = ['ram', 'rom', 'disk'];
export type BootField = keyof BootConfig;

export interface O01State {
  readonly round: number;
  readonly pick: Region | null;
  readonly cfg: BootConfig;
  /** The configuration used by the last press of 开机 (null before the first boot). */
  readonly booted: BootConfig | null;
  readonly bootTick: number;
}

export type O01Action =
  | { readonly type: 'selectRound'; readonly index: number }
  | { readonly type: 'pick'; readonly region: Region }
  | { readonly type: 'set'; readonly field: BootField; readonly value: number }
  | { readonly type: 'boot' };

const START_CFG: BootConfig = { startSector: 0, sectorCount: 1, loadAddr: 0x080, entry: 0x080 };

function fieldOk(field: BootField, v: unknown): v is number {
  if (field === 'startSector') return isIntIn(v, 0, DISK_SECTORS - 1);
  if (field === 'sectorCount') return isIntIn(v, 1, DISK_SECTORS);
  return typeof v === 'number' && ADDRESS_CHOICES.includes(v);
}

function cfgFrom(x: unknown): BootConfig | null {
  if (!isRecord(x)) return null;
  const f: BootField[] = ['startSector', 'sectorCount', 'loadAddr', 'entry'];
  return f.every((k) => fieldOk(k, x[k])) ? { startSector: x.startSector as number, sectorCount: x.sectorCount as number, loadAddr: x.loadAddr as number, entry: x.entry as number } : null;
}

export function createO01State(draft?: unknown): O01State {
  const base: O01State = { round: 0, pick: null, cfg: START_CFG, booted: null, bootTick: 0 };
  if (!isRecord(draft)) return base;
  const cfg = cfgFrom(draft.cfg);
  const pick = draft.pick === null || REGIONS.includes(draft.pick as Region) ? (draft.pick as Region | null) : undefined;
  if (!isIntIn(draft.round, 0, O01_ROUNDS.length - 1) || !cfg || pick === undefined) return base;
  return { ...base, round: draft.round, pick, cfg };
}

export function serializeO01(s: O01State): unknown {
  return { round: s.round, pick: s.pick, cfg: s.cfg };
}

export function reduceO01(s: O01State, a: O01Action): O01State {
  switch (a.type) {
    case 'selectRound':
      return isIntIn(a.index, 0, O01_ROUNDS.length - 1) ? { ...s, round: a.index } : s;
    case 'pick':
      return REGIONS.includes(a.region) ? { ...s, pick: a.region } : s;
    case 'set':
      return fieldOk(a.field, a.value) ? { ...s, cfg: { ...s.cfg, [a.field]: a.value } } : s;
    case 'boot':
      return { ...s, booted: s.cfg, bootTick: s.bootTick + 1 };
    default:
      return s;
  }
}

export function gradeO01(s: O01State): GradeResult {
  const first = powerOn().firstFetchFrom;
  const run = runBoot(s.cfg);
  return gradeRounds([
    {
      round: 0,
      label: '上电后 CPU 从哪里取第一条指令',
      passed: s.pick === first,
      detail: s.pick === null ? '还没选' : s.pick === first ? `PC 复位为 0x000，落在 ${REGION_NAMES[first]}` : `选了${REGION_NAMES[s.pick]}；刚上电时 RAM 里什么都没有，磁盘也不能直接执行`,
    },
    { round: 1, label: '引导程序把内核装进内存并跳过去', passed: run.ok, detail: run.message },
  ]);
}

const hex = (n: number) => `0x${n.toString(16).toUpperCase().padStart(3, '0')}`;

export function autoSolveO01(start: O01State): TimedAction<O01Action>[] {
  const out: TimedAction<O01Action>[] = [];
  let s = start;
  const push = (action: O01Action, delayMs: number, caption: string) => {
    out.push({ action, delayMs, caption });
    s = reduceO01(s, action);
  };
  const first = powerOn().firstFetchFrom;
  push({ type: 'selectRound', index: 0 }, 500, '刚通电：RAM 是易失的，里面什么都没有。');
  push({ type: 'pick', region: first }, 2200, `CPU 复位后 PC = 0x000，那里是 ROM：断电也不丢的引导程序就住在这里。`);
  push({ type: 'selectRound', index: 1 }, 2200, '引导程序要做三件事：读磁盘、搬进内存、跳过去。');
  const kernel = buildDisk().filter((sec) => sec.kind === 'kernel');
  const target: BootConfig = { startSector: kernel[0].index, sectorCount: kernel.length, loadAddr: KERNEL_LOAD, entry: KERNEL_LOAD };
  const why: Record<BootField, string> = {
    startSector: `磁盘上内核从第 ${target.startSector} 号扇区开始。`,
    sectorCount: `内核一共占 ${target.sectorCount} 个扇区，一个都不能少。`,
    loadAddr: `内核写好时就认定自己住在 ${hex(target.loadAddr)}，就装到 ${hex(target.loadAddr)}。`,
    entry: `入口就是内核的第一条指令，跳到 ${hex(target.entry)}。`,
  };
  (['startSector', 'sectorCount', 'loadAddr', 'entry'] as BootField[]).forEach((f) => {
    if (s.cfg[f] !== target[f]) push({ type: 'set', field: f, value: target[f] }, 2600, why[f]);
    else out.push({ action: { type: 'set', field: f, value: target[f] }, delayMs: 1600, caption: `${why[f]}（已经对了）` });
  });
  push({ type: 'boot' }, 2400, '按下开机：内核一块块从磁盘飞进内存，CPU 跳过去执行，屏幕上出现 OS OK。');
  return out;
}
