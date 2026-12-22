/**
 * Storage hierarchy (Brookshear §1.2–1.3, §2.1 cache; course slides Ch1 p26–30, Ch2 p42).
 * Figures are typical orders of magnitude for a 2020s PC, meant for comparison, not a spec sheet.
 */

export type StorageId = 'register' | 'cache' | 'ram' | 'ssd' | 'hdd';

export interface StorageLevel {
  readonly id: StorageId;
  readonly name: string;
  readonly example: string;
  /** Typical access latency in nanoseconds. */
  readonly latencyNs: number;
  /** Typical capacity in bytes. */
  readonly capacityBytes: number;
  /** Rough price per gigabyte in US dollars. */
  readonly dollarsPerGB: number;
  /** Loses its contents when power is cut. */
  readonly volatile: boolean;
}

const KB = 1024;
const MB = KB * 1024;
const GB = MB * 1024;
const TB = GB * 1024;

/** Fastest first: the order of the tower from top to bottom. */
export const STORAGE_LEVELS: readonly StorageLevel[] = [
  { id: 'register', name: '寄存器', example: 'CPU 内部的几十个格子', latencyNs: 0.3, capacityBytes: 1 * KB, dollarsPerGB: 1e6, volatile: true },
  { id: 'cache', name: '高速缓存', example: 'L1–L3 SRAM', latencyNs: 4, capacityBytes: 32 * MB, dollarsPerGB: 5000, volatile: true },
  { id: 'ram', name: '主存', example: 'DRAM 内存条', latencyNs: 80, capacityBytes: 16 * GB, dollarsPerGB: 3, volatile: true },
  { id: 'ssd', name: '固态盘', example: 'NVMe 闪存', latencyNs: 80_000, capacityBytes: 1 * TB, dollarsPerGB: 0.08, volatile: false },
  { id: 'hdd', name: '机械硬盘', example: '旋转磁盘', latencyNs: 8_000_000, capacityBytes: 8 * TB, dollarsPerGB: 0.02, volatile: false },
];

export const STORAGE_BY_ID: Readonly<Record<StorageId, StorageLevel>> = Object.fromEntries(STORAGE_LEVELS.map((l) => [l.id, l])) as Record<StorageId, StorageLevel>;

export function isStorageId(x: unknown): x is StorageId {
  return typeof x === 'string' && x in STORAGE_BY_ID;
}

export interface TowerCheck {
  readonly ok: boolean;
  /** Index of the first adjacent pair that is out of order (top-down), or −1. */
  readonly firstBad: number;
  readonly reason: string;
}

/**
 * A tower is in hierarchy order when, from top to bottom, every level is slower, larger
 * and cheaper per byte than the one above it, and every level appears exactly once.
 */
export function checkTower(order: readonly StorageId[]): TowerCheck {
  if (order.length !== STORAGE_LEVELS.length || new Set(order).size !== order.length) {
    return { ok: false, firstBad: -1, reason: `楼里要放齐 ${STORAGE_LEVELS.length} 种存储，每种一次` };
  }
  for (let i = 0; i + 1 < order.length; i += 1) {
    const up = STORAGE_BY_ID[order[i]];
    const down = STORAGE_BY_ID[order[i + 1]];
    if (!(down.latencyNs > up.latencyNs)) return { ok: false, firstBad: i, reason: `${down.name}比${up.name}还快，应该在它上面` };
    if (!(down.capacityBytes > up.capacityBytes)) return { ok: false, firstBad: i, reason: `${down.name}容量不比${up.name}大` };
    if (!(down.dollarsPerGB < up.dollarsPerGB)) return { ok: false, firstBad: i, reason: `${down.name}每 GB 不比${up.name}便宜` };
  }
  return { ok: true, firstBad: -1, reason: '自上而下越来越慢、越来越大、越来越便宜' };
}

/**
 * Average access time of a two-level system (simple model used in the course):
 *   T = h × T_hit + (1 − h) × T_miss
 * where T_miss is the full time of an access served by the lower level.
 */
export function averageAccessTime(hitRate: number, hitNs: number, missNs: number): number {
  if (!(hitRate >= 0 && hitRate <= 1)) throw new RangeError(`命中率必须在 0–1 之间，收到 ${hitRate}`);
  return hitRate * hitNs + (1 - hitRate) * missNs;
}

/** Smallest hit rate (0–1) that keeps the average at or below `targetNs`; null if impossible. */
export function requiredHitRate(targetNs: number, hitNs: number, missNs: number): number | null {
  if (targetNs < hitNs) return null;
  if (targetNs >= missNs) return 0;
  return (missNs - targetNs) / (missNs - hitNs);
}

export interface Access {
  readonly hit: boolean;
  /** When this request leaves the CPU: the next one waits until the previous one is back. */
  readonly startNs: number;
  readonly ns: number;
}

export interface AccessRun {
  readonly accesses: readonly Access[];
  readonly hits: number;
  readonly totalNs: number;
  /** Measured: total time over the number of requests. */
  readonly averageNs: number;
}

export const RUN_LENGTH = 100;

/**
 * Sends 100 requests one after another and adds up what each one costs. Which of them hit is
 * scattered by a fixed shuffle (37 has no common factor with 100), so the same rate replays the
 * same run, and raising the rate only turns misses into hits.
 */
export function runAccesses(hitPercent: number, hitNs: number, missNs: number): AccessRun {
  if (!(Number.isInteger(hitPercent) && hitPercent >= 0 && hitPercent <= 100)) throw new RangeError(`命中率必须是 0–100 的整数，收到 ${hitPercent}`);
  let clock = 0;
  let hits = 0;
  const accesses = Array.from({ length: RUN_LENGTH }, (_, i) => {
    const hit = (i * 37 + 11) % RUN_LENGTH < hitPercent;
    const access = { hit, startNs: clock, ns: hit ? hitNs : missNs };
    clock += access.ns;
    if (hit) hits += 1;
    return access;
  });
  return { accesses, hits, totalNs: clock, averageNs: clock / RUN_LENGTH };
}

/** The same latency on a human scale, where one register access takes one second. */
export function humanScale(ns: number): string {
  const s = Math.round(ns / STORAGE_LEVELS[0].latencyNs);
  if (s < 60) return `${s} 秒`;
  if (s < 3600) return `${Math.floor(s / 60)} 分 ${s % 60} 秒`;
  if (s < 86_400) return `${Math.round(s / 3600)} 小时`;
  return `${Math.round(s / 86_400)} 天`;
}

/** Human-readable size: 1024 → "1 KB". */
export function formatBytes(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let v = bytes;
  let u = 0;
  while (v >= 1024 && u < units.length - 1) {
    v /= 1024;
    u += 1;
  }
  return `${Number.isInteger(v) ? v : v.toFixed(1)} ${units[u]}`;
}

/** Human-readable latency: 80000 → "80 µs". */
export function formatLatency(ns: number): string {
  if (ns < 1000) return `${ns} ns`;
  if (ns < 1e6) return `${ns / 1000} µs`;
  if (ns < 1e9) return `${ns / 1e6} ms`;
  return `${ns / 1e9} s`;
}
