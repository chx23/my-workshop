import type { LevelLoader } from '../../platform/contracts.ts';

/** Lazy level modules of this world, keyed by lesson id. Missing ids render the "under construction" stage. */
export const levels: Readonly<Record<string, LevelLoader>> = {
  A01: () => import('./levels/A01.level.tsx').then((m) => m.default),
  A02: () => import('./levels/A02.level.tsx').then((m) => m.default),
  A03: () => import('./levels/A03.level.tsx').then((m) => m.default),
  A04: () => import('./levels/A04.level.tsx').then((m) => m.default),
  A05: () => import('./levels/A05.level.tsx').then((m) => m.default),
  DS01: () => import('./levels/DS01.level.tsx').then((m) => m.default),
  DS02: () => import('./levels/DS02.level.tsx').then((m) => m.default),
  DS03: () => import('./levels/DS03.level.tsx').then((m) => m.default),
  DS04: () => import('./levels/DS04.level.tsx').then((m) => m.default),
  FS01: () => import('./levels/FS01.level.tsx').then((m) => m.default),
  FS02: () => import('./levels/FS02.level.tsx').then((m) => m.default),
  'S-ALGO': () => import('./levels/S-ALGO.level.tsx').then((m) => m.default),
};
