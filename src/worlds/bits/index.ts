import type { LevelLoader } from '../../platform/contracts.ts';

/** Lazy level modules of this world, keyed by lesson id. Missing ids render the "under construction" stage. */
export const levels: Readonly<Record<string, LevelLoader>> = {
  D01: () => import('./levels/D01.level.tsx').then((m) => m.default),
};
