import type { CacheConfig, CacheEvent } from '../engine/cache.ts';

/** Pure reading of a cache replay for the scene. */

export interface Held {
  /** Which access brought this block in; one tray in the scene for its whole stay. */
  readonly serial: number;
  readonly line: number;
  /** Address of its first word. */
  readonly start: number;
  readonly leaving: boolean;
}

/** The blocks in the cache after `events`, and the one that the last access threw out. */
export function heldBlocks(events: readonly CacheEvent[], c: CacheConfig): Held[] {
  const now = new Map<number, Held>();
  let out: Held | null = null;
  events.forEach((e, serial) => {
    if (e.hit) return void (out = null);
    const old = now.get(e.index);
    out = old ? { ...old, leaving: true } : null;
    now.set(e.index, { serial, line: e.index, start: e.block * c.blockWords, leaving: false });
  });
  return out ? [...now.values(), out] : [...now.values()];
}

/** The sixteen words always lie in two rows of eight; only the walls between the lines move. */
export const PLATE_COLS = 8;
export function lineCell(line: number, c: CacheConfig): { col: number; row: number } {
  const perRow = PLATE_COLS / c.blockWords;
  return { col: (line % perRow) * c.blockWords, row: Math.floor(line / perRow) };
}
