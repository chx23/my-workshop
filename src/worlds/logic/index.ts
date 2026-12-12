import type { LevelLoader } from '../../platform/contracts.ts';

/** Lazy level modules of this world, keyed by lesson id. */
export const levels: Readonly<Record<string, LevelLoader>> = {
  L01: () => import('./levels/L01.level.tsx').then((m) => m.default),
  L02: () => import('./levels/L02.level.tsx').then((m) => m.default),
  L03: () => import('./levels/L03.level.tsx').then((m) => m.default),
  L04: () => import('./levels/L04.level.tsx').then((m) => m.default),
  L05: () => import('./levels/L05.level.tsx').then((m) => m.default),
  L06: () => import('./levels/L06.level.tsx').then((m) => m.default),
  L07: () => import('./levels/L07.level.tsx').then((m) => m.default),
  L08: () => import('./levels/L08.level.tsx').then((m) => m.default),
  L09: () => import('./levels/L09.level.tsx').then((m) => m.default),
  L10: () => import('./levels/L10.level.tsx').then((m) => m.default),
  L11: () => import('./levels/L11.level.tsx').then((m) => m.default),
  L12: () => import('./levels/L12.level.tsx').then((m) => m.default),
  L13: () => import('./levels/L13.level.tsx').then((m) => m.default),
  L14: () => import('./levels/L14.level.tsx').then((m) => m.default),
  'S-LOGIC': () => import('./levels/S-LOGIC.level.tsx').then((m) => m.default),
};

export const loadAdder = () => import('./levels/pixelProbe.ts');
