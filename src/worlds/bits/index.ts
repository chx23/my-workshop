import type { LevelLoader } from '../../platform/contracts.ts';

/** Lazy level modules of this world, keyed by lesson id. Missing ids render the "under construction" stage. */
export const levels: Readonly<Record<string, LevelLoader>> = {
  D01: () => import('./levels/D01.level.tsx').then((m) => m.default),
  D02: () => import('./levels/D02.level.tsx').then((m) => m.default),
  D03: () => import('./levels/D03.level.tsx').then((m) => m.default),
  D04: () => import('./levels/D04.level.tsx').then((m) => m.default),
  D05: () => import('./levels/D05.level.tsx').then((m) => m.default),
  D06: () => import('./levels/D06.level.tsx').then((m) => m.default),
  'S-BITS': () => import('./levels/S-BITS.level.tsx').then((m) => m.default),
};
