import type { LevelLoader } from '../../platform/contracts.ts';

/** Lazy level modules of this world, keyed by lesson id. Missing ids render the "under construction" stage. */
export const levels: Readonly<Record<string, LevelLoader>> = {
  O01: () => import('./levels/O01.level.tsx').then((m) => m.default),
  O02: () => import('./levels/O02.level.tsx').then((m) => m.default),
};
