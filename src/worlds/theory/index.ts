import type { LevelLoader } from '../../platform/contracts.ts';

/** Lazy level modules of this world, keyed by lesson id. Missing ids render the "under construction" stage. */
export const levels: Readonly<Record<string, LevelLoader>> = {
  T01: () => import('./levels/T01.level.tsx').then((m) => m.default),
  T02: () => import('./levels/T02.level.tsx').then((m) => m.default),
  T03: () => import('./levels/T03.level.tsx').then((m) => m.default),
  T04: () => import('./levels/T04.level.tsx').then((m) => m.default),
  T05: () => import('./levels/T05.level.tsx').then((m) => m.default),
  'S-THEORY': () => import('./levels/S-THEORY.level.tsx').then((m) => m.default),
};
