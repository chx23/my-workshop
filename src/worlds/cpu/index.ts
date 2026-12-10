import type { LevelLoader } from '../../platform/contracts.ts';

/** Lazy level modules of this world, keyed by lesson id. Missing ids render the "under construction" stage. */
export const levels: Readonly<Record<string, LevelLoader>> = {
  V01: () => import('./levels/V01.level.tsx').then((m) => m.default),
  V02: () => import('./levels/V02.level.tsx').then((m) => m.default),
  V03: () => import('./levels/V03.level.tsx').then((m) => m.default),
  V04: () => import('./levels/V04.level.tsx').then((m) => m.default),
  R01: () => import('./levels/R01.level.tsx').then((m) => m.default),
  R02: () => import('./levels/R02.level.tsx').then((m) => m.default),
  R03: () => import('./levels/R03.level.tsx').then((m) => m.default),
  R04: () => import('./levels/R04.level.tsx').then((m) => m.default),
  R05: () => import('./levels/R05.level.tsx').then((m) => m.default),
  R06: () => import('./levels/R06.level.tsx').then((m) => m.default),
  R07: () => import('./levels/R07.level.tsx').then((m) => m.default),
  R08: () => import('./levels/R08.level.tsx').then((m) => m.default),
  'S-RISC': () => import('./levels/S-RISC.level.tsx').then((m) => m.default),
};
