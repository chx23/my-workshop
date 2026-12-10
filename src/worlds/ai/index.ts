import type { LevelLoader } from '../../platform/contracts.ts';

/** Lazy level modules of this world, keyed by lesson id. Missing ids render the "under construction" stage. */
export const levels: Readonly<Record<string, LevelLoader>> = {
  I01: () => import('./levels/I01.level.tsx').then((m) => m.default),
  I02: () => import('./levels/I02.level.tsx').then((m) => m.default),
  I03: () => import('./levels/I03.level.tsx').then((m) => m.default),
  N01: () => import('./levels/N01.level.tsx').then((m) => m.default),
  N02: () => import('./levels/N02.level.tsx').then((m) => m.default),
  N03: () => import('./levels/N03.level.tsx').then((m) => m.default),
  N04: () => import('./levels/N04.level.tsx').then((m) => m.default),
  N05: () => import('./levels/N05.level.tsx').then((m) => m.default),
  N06: () => import('./levels/N06.level.tsx').then((m) => m.default),
  N07: () => import('./levels/N07.level.tsx').then((m) => m.default),
  N08: () => import('./levels/N08.level.tsx').then((m) => m.default),
  'S-NEURAL': () => import('./levels/S-NEURAL.level.tsx').then((m) => m.default),
};
