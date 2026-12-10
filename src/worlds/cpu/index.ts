import type { LevelLoader } from '../../platform/contracts.ts';

/** Lazy level modules of this world, keyed by lesson id. Missing ids render the "under construction" stage. */
export const levels: Readonly<Record<string, LevelLoader>> = {
  R04: () => import('./levels/R04.level.tsx').then((m) => m.default),
};
