import type { LevelLoader } from '../../platform/contracts.ts';

/** Lazy level modules of this world, keyed by lesson id. Missing ids render the "under construction" stage. */
export const levels: Readonly<Record<string, LevelLoader>> = {
  A01: () => import('./levels/A01.level.tsx').then((m) => m.default),
  A02: () => import('./levels/A02.level.tsx').then((m) => m.default),
  A03: () => import('./levels/A03.level.tsx').then((m) => m.default),
  A04: () => import('./levels/A04.level.tsx').then((m) => m.default),
  A05: () => import('./levels/A05.level.tsx').then((m) => m.default),
};
