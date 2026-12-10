import type { LevelLoader } from '../../platform/contracts.ts';

/** Lazy level modules of this world, keyed by lesson id. Missing ids render the "under construction" stage. */
export const levels: Readonly<Record<string, LevelLoader>> = {
  O01: () => import('./levels/O01.level.tsx').then((m) => m.default),
  O02: () => import('./levels/O02.level.tsx').then((m) => m.default),
  O03: () => import('./levels/O03.level.tsx').then((m) => m.default),
  O04: () => import('./levels/O04.level.tsx').then((m) => m.default),
  O05: () => import('./levels/O05.level.tsx').then((m) => m.default),
  O06: () => import('./levels/O06.level.tsx').then((m) => m.default),
  O07: () => import('./levels/O07.level.tsx').then((m) => m.default),
  'S-OS': () => import('./levels/S-OS.level.tsx').then((m) => m.default),
};
