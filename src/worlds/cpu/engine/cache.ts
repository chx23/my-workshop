/**
 * Direct-mapped data cache simulator over the real memory accesses of a CS-RISC-16 run.
 * Addresses are word addresses. block = ⌊addr / blockWords⌋, index = block mod lines,
 * tag = ⌊block / lines⌋. Only data accesses (LD/ST/LDR/STR/PUSH/POP/CALL/RET) are cached;
 * instruction fetches are assumed to go through a separate instruction cache. MMIO (≥ 0xE00) bypasses the cache.
 */

import type { AssembleResult } from './assembler.ts';
import { MEM_MAP } from './isa.ts';
import { createMachine, stepPhase, type CreateMachineOptions, type MachineState } from './machine.ts';

export interface CacheConfig {
  /** Number of cache lines (power of two). */
  readonly lines: number;
  /** Words per block (power of two). */
  readonly blockWords: number;
}

export interface MemAccess {
  readonly addr: number;
  readonly kind: 'read' | 'write';
  /** Address of the instruction that made the access. */
  readonly pc: number;
}

export interface CacheEvent {
  readonly access: MemAccess;
  readonly block: number;
  readonly index: number;
  readonly tag: number;
  readonly hit: boolean;
  /** Tag that was thrown out of the line on a miss (null if the line was empty). */
  readonly evictedTag: number | null;
}

export interface CacheResult {
  readonly config: CacheConfig;
  readonly events: readonly CacheEvent[];
  readonly hits: number;
  readonly misses: number;
  /** hits / accesses, 0 when there are no accesses. */
  readonly hitRate: number;
  /** Tag held by each line after the last access (null = empty). */
  readonly finalTags: readonly (number | null)[];
}

const isPow2 = (n: number) => Number.isInteger(n) && n > 0 && (n & (n - 1)) === 0;

export function validateCacheConfig(c: CacheConfig): string | null {
  if (!isPow2(c.lines) || c.lines > 256) return `行数 ${c.lines} 必须是 1–256 之间的 2 的幂`;
  if (!isPow2(c.blockWords) || c.blockWords > 64) return `块大小 ${c.blockWords} 必须是 1–64 之间的 2 的幂`;
  return null;
}

export function mapAddress(addr: number, c: CacheConfig): { block: number; index: number; tag: number; offset: number } {
  const block = Math.floor(addr / c.blockWords);
  return { block, index: block % c.lines, tag: Math.floor(block / c.lines), offset: addr % c.blockWords };
}

/** Replays an access sequence through an initially empty direct-mapped cache. */
export function simulateCache(accesses: readonly MemAccess[], config: CacheConfig, upTo = accesses.length): CacheResult {
  const err = validateCacheConfig(config);
  if (err) throw new Error(err);
  const tags: (number | null)[] = new Array(config.lines).fill(null);
  const events: CacheEvent[] = [];
  let hits = 0;
  for (let i = 0; i < Math.min(upTo, accesses.length); i += 1) {
    const a = accesses[i];
    const { block, index, tag } = mapAddress(a.addr, config);
    const hit = tags[index] === tag;
    const evictedTag = hit ? null : tags[index];
    if (hit) hits += 1;
    else tags[index] = tag;
    events.push({ access: a, block, index, tag, hit, evictedTag });
  }
  const n = events.length;
  return { config, events, hits, misses: n - hits, hitRate: n === 0 ? 0 : hits / n, finalTags: tags };
}

export interface AccessTraceResult {
  readonly accesses: readonly MemAccess[];
  readonly machine: MachineState;
}

/** Runs a program on the real machine, collecting every data access (from `trace.lastAccessAddr` of EXECUTE phases). */
export function traceDataAccesses(program: AssembleResult, opts: CreateMachineOptions = {}, maxInstructions = 20000): AccessTraceResult {
  const machine = createMachine(program, opts);
  const accesses: MemAccess[] = [];
  let executed = 0;
  while (!machine.halted && executed < maxInstructions) {
    const wasExecute = machine.phase === 'EXECUTE';
    const pc = machine.fetchedPc ?? machine.pc;
    stepPhase(machine);
    if (!wasExecute || machine.fault) continue;
    executed += 1;
    const t = machine.trace;
    if (t.lastAccessKind && t.lastAccessAddr !== null && t.lastAccessAddr < MEM_MAP.MMIO_START) {
      accesses.push({ addr: t.lastAccessAddr, kind: t.lastAccessKind, pc });
    }
  }
  return { accesses, machine };
}

/** Like `traceDataAccesses`, but for one stretch of memory of the caller's choice, the framebuffer included. */
export function traceAccessesIn(program: AssembleResult, from: number, to: number, opts: CreateMachineOptions = {}, maxInstructions = 20000): AccessTraceResult {
  const machine = createMachine(program, opts);
  const accesses: MemAccess[] = [];
  while (!machine.halted && machine.instructionCount < maxInstructions) {
    const executing = machine.phase === 'EXECUTE';
    const pc = machine.fetchedPc ?? machine.pc;
    stepPhase(machine);
    if (!executing || machine.fault) continue;
    const { lastAccessKind: kind, lastAccessAddr: addr } = machine.trace;
    if (kind && addr !== null && addr >= from && addr <= to) accesses.push({ addr, kind, pc });
  }
  return { accesses, machine };
}
